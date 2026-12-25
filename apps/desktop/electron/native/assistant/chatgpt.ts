import {
  createHash,
  createPublicKey,
  type JsonWebKey,
  randomBytes,
  randomUUID,
  verify,
} from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { ChatGptAccount } from "../../../shared/assistant";
import { assistantError, errorMessage } from "./providers";
import type { ChatGptCredential, SecretStore } from "./secrets";

/**
 * OpenAI's sign-in for open-source, locally run apps:
 * https://developers.openai.com/siwc/token-sharing-open-source
 */
const ISSUER = "https://auth.openai.com";
const AUTHORIZE_URL = `${ISSUER}/api/accounts/authorize`;
const TOKEN_URL = `${ISSUER}/api/accounts/oauth/token`;
const REVOKE_URL = `${ISSUER}/api/accounts/oauth/revoke`;
const JWKS_URL = `${ISSUER}/.well-known/jwks.json`;
const RESOURCE = "https://api.openai.com/v1";
const NEW_CLIENT = "dynamic_agent_client";
const CALLBACK_PATH = "/auth/callback";
export const PLAN_SCOPE = "chatgpt.tokens.use.direct";
const SCOPES = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`;
const SIGN_IN_TIMEOUT_MS = 10 * 60_000;
const DEAD_TOKEN =
  /invalid_grant|invalid_refresh_token|token_expired|refresh_token_(expired|invalidated|reused)/;

interface Claims {
  iss?: string;
  sub?: string;
  aud?: string | string[];
  exp?: number;
  nonce?: string;
  email?: string;
}

const random = () => randomBytes(32).toString("base64url");
const part = (value: string) =>
  JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >;

/** Checks an ID token's signature and claims and returns them. */
export function verifyIdToken(
  token: string,
  keys: (JsonWebKey & { kid?: string })[],
  expected: { clientId: string; nonce: string; now?: number },
): Claims & { sub: string } {
  const invalid = () =>
    assistantError("auth", "The sign-in answer could not be verified.");
  const [head, body, signature] = token.split(".");
  if (!head || !body || !signature) throw invalid();
  const { alg, kid } = part(head);
  const key = keys.find((item) => item.kid === kid);
  if (alg !== "RS256" || !key) throw invalid();
  const valid = verify(
    "RSA-SHA256",
    Buffer.from(`${head}.${body}`),
    createPublicKey({ key, format: "jwk" }),
    Buffer.from(signature, "base64url"),
  );
  const claims = part(body) as Claims;
  const audience = [claims.aud ?? []].flat();
  if (
    !valid ||
    claims.iss !== ISSUER ||
    !audience.includes(expected.clientId) ||
    claims.nonce !== expected.nonce ||
    !claims.sub ||
    (claims.exp ?? 0) * 1000 < (expected.now ?? Date.now()) - 60_000
  )
    throw invalid();
  return { ...claims, sub: claims.sub };
}

function page(message: string): string {
  return `<!doctype html><meta charset="utf-8"><title>Copper</title><body style="font:16px system-ui;display:grid;place-items:center;height:90vh"><p>${message}</p>`;
}

export class ChatGptSession {
  /** Renewals in progress, by account. */
  private readonly refreshing = new Map<string, Promise<string>>();
  private stop: (() => void) | null = null;

  constructor(
    private readonly secrets: SecretStore,
    private readonly fetch: typeof globalThis.fetch,
    private readonly openBrowser: (url: string) => Promise<void>,
  ) {}

  accounts(): ChatGptAccount[] {
    const { accounts, active } = this.secrets.read().chatgpt;
    return accounts.map((account) => ({
      clientId: account.clientId,
      email: account.email,
      active: account.clientId === active,
      signedIn: Boolean(account.refreshToken),
      planUse: account.scopes.includes(PLAN_SCOPE),
    }));
  }

  use(clientId: string): void {
    this.secrets.update(({ chatgpt }) => {
      if (chatgpt.accounts.some((item) => item.clientId === clientId))
        chatgpt.active = clientId;
    });
  }

  cancelSignIn(): void {
    this.stop?.();
  }

  private async token(fields: Record<string, string>) {
    let response: Response;
    try {
      response = await this.fetch(TOKEN_URL, {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(fields).toString(),
      });
    } catch {
      throw assistantError("network", "Couldn’t reach OpenAI. Try again.");
    }
    const body = await response.text();
    if (!response.ok) {
      const dead = DEAD_TOKEN.test(body);
      throw assistantError(
        dead ? "signed_out" : response.status >= 500 ? "network" : "auth",
        dead
          ? "The ChatGPT sign-in has ended. Sign in again in Settings."
          : `OpenAI refused the sign-in${errorMessage(body) ? `: ${errorMessage(body)}` : "."}`,
      );
    }
    return JSON.parse(body) as {
      access_token: string;
      refresh_token?: string;
      id_token?: string;
      expires_in?: number;
      scope?: string;
    };
  }

  /**
   * Signs in through the system browser. Without `clientId` it registers a
   * new account; with one it renews that account. Returns whether this is the
   * first sign-in on this computer.
   */
  async signIn(clientId?: string): Promise<{ first: boolean }> {
    this.cancelSignIn();
    // Fails early when nothing can be stored, and fixes this host's id.
    this.secrets.update(({ chatgpt }) => {
      chatgpt.hostId ??= `urn:uuid:${randomUUID()}`;
    });
    const { chatgpt } = this.secrets.read();
    const known = chatgpt.accounts.find((item) => item.clientId === clientId);
    const first = chatgpt.accounts.length === 0;
    const state = random();
    const nonce = random();
    const verifier = random();
    const callback = await this.listen(state);
    let answer: URLSearchParams;
    try {
      const url = new URL(AUTHORIZE_URL);
      const fields: Record<string, string | undefined> = {
        client_id: known?.clientId ?? NEW_CLIENT,
        agent_name_hint: known ? undefined : "Copper",
        ext_agent_host_id: chatgpt.hostId,
        id_token_hint: known?.idToken,
        login_hint: known?.email || undefined,
        response_type: "code",
        redirect_uri: callback.uri,
        scope: SCOPES,
        resource: RESOURCE,
        state,
        nonce,
        code_challenge_method: "S256",
        code_challenge: createHash("sha256")
          .update(verifier)
          .digest("base64url"),
      };
      for (const [name, value] of Object.entries(fields))
        if (value) url.searchParams.set(name, value);
      await this.openBrowser(url.href);
      answer = await callback.answer;
    } finally {
      callback.close();
    }
    if (answer.get("error"))
      throw assistantError(
        "auth",
        answer.get("error") === "access_denied"
          ? "ChatGPT access was not allowed, so nothing changed."
          : `ChatGPT sign-in failed: ${answer.get("error_description") ?? answer.get("error")}`,
      );
    const issued = answer.get("client_id");
    const id = known?.clientId ?? issued;
    const code = answer.get("code");
    if (!id || id === NEW_CLIENT || !code || (known && issued && issued !== id))
      throw assistantError("auth", "The ChatGPT sign-in was incomplete.");
    const tokens = await this.token({
      grant_type: "authorization_code",
      client_id: id,
      code,
      code_verifier: verifier,
      redirect_uri: callback.uri,
      resource: RESOURCE,
    });
    const jwks = (await (
      await this.fetch(JWKS_URL, { redirect: "error", credentials: "omit" })
    ).json()) as { keys: (JsonWebKey & { kid?: string })[] };
    const claims = verifyIdToken(tokens.id_token ?? "", jwks.keys, {
      clientId: id,
      nonce,
    });
    if (known && known.subject !== claims.sub)
      throw assistantError(
        "auth",
        "You signed in to a different ChatGPT account. Use “Add account” for it.",
      );
    const credential: ChatGptCredential = {
      clientId: id,
      subject: claims.sub,
      email: claims.email ?? known?.email ?? "",
      scopes: (tokens.scope ?? "").split(" ").filter(Boolean),
      idToken: tokens.id_token,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
    };
    this.secrets.update((secrets) => {
      secrets.chatgpt.accounts = [
        ...secrets.chatgpt.accounts.filter((item) => item.clientId !== id),
        credential,
      ];
      secrets.chatgpt.active = id;
    });
    if (!credential.scopes.includes(PLAN_SCOPE))
      throw assistantError(
        "plan",
        "You’re signed in, but ChatGPT plan use wasn’t allowed. Sign in again and allow it, or use an API key.",
      );
    return { first };
  }

  /** Waits for the browser on a loopback port that only this attempt uses. */
  private async listen(state: string) {
    let settle: (answer: URLSearchParams) => void = () => undefined;
    let fail: (error: Error) => void = () => undefined;
    const answer = new Promise<URLSearchParams>((resolve, reject) => {
      settle = resolve;
      fail = reject;
    });
    // The attempt can fail before anyone waits for the answer.
    answer.catch(() => undefined);
    const server = http.createServer((request, response) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      // Ignore requests that don't carry this attempt's secret.
      if (
        url.pathname !== CALLBACK_PATH ||
        url.searchParams.get("state") !== state
      ) {
        response.writeHead(404).end();
        return;
      }
      response
        .writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "referrer-policy": "no-referrer",
          connection: "close",
        })
        .end(page("You can close this tab and return to Copper."));
      settle(url.searchParams);
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const cancel = () =>
      fail(assistantError("canceled", "ChatGPT sign-in was canceled."));
    const timer = setTimeout(cancel, SIGN_IN_TIMEOUT_MS);
    this.stop = cancel;
    return {
      uri: `http://127.0.0.1:${(server.address() as AddressInfo).port}${CALLBACK_PATH}`,
      answer,
      close: () => {
        clearTimeout(timer);
        if (this.stop === cancel) this.stop = null;
        server.close();
      },
    };
  }

  /** A valid access token for the active account, renewed when needed. */
  async accessToken(): Promise<string> {
    const { accounts, active } = this.secrets.read().chatgpt;
    const account = accounts.find((item) => item.clientId === active);
    if (!account?.refreshToken || !account.accessToken)
      throw assistantError(
        "signed_out",
        "Sign in to ChatGPT in Settings first.",
      );
    if (!account.scopes.includes(PLAN_SCOPE))
      throw assistantError(
        "plan",
        "ChatGPT plan use isn’t allowed for this account. Sign in again and allow it.",
      );
    if ((account.expiresAt ?? 0) > Date.now() + 120_000)
      return account.accessToken;
    // One at a time for each account: a renewal replaces the refresh token.
    const running = this.refreshing.get(account.clientId);
    if (running) return running;
    const renewal = this.refresh(account, account.refreshToken).finally(() =>
      this.refreshing.delete(account.clientId),
    );
    this.refreshing.set(account.clientId, renewal);
    return renewal;
  }

  private change(
    clientId: string,
    change: (account: ChatGptCredential) => void,
  ): void {
    this.secrets.update(({ chatgpt }) => {
      const account = chatgpt.accounts.find(
        (item) => item.clientId === clientId,
      );
      if (account) change(account);
    });
  }

  private async refresh(
    account: ChatGptCredential,
    refreshToken: string,
  ): Promise<string> {
    try {
      const tokens = await this.token({
        grant_type: "refresh_token",
        client_id: account.clientId,
        refresh_token: refreshToken,
        resource: RESOURCE,
      });
      this.change(account.clientId, (item) => {
        // Signed out or signed in again while this was running.
        if (item.refreshToken !== refreshToken) return;
        item.accessToken = tokens.access_token;
        item.refreshToken = tokens.refresh_token ?? refreshToken;
        item.expiresAt = Date.now() + (tokens.expires_in ?? 3600) * 1000;
        if (tokens.scope) item.scopes = tokens.scope.split(" ").filter(Boolean);
      });
      return tokens.access_token;
    } catch (error) {
      // Only OpenAI's own answer ends a sign-in, never a network failure.
      if ((error as { code?: string }).code === "assistant_signed_out")
        this.change(account.clientId, (item) => {
          if (item.refreshToken !== refreshToken) return;
          item.accessToken = undefined;
          item.refreshToken = undefined;
        });
      throw error;
    }
  }

  /** Signs out here and at OpenAI. Returns false if OpenAI didn't confirm. */
  async signOut(clientId: string): Promise<boolean> {
    const token = this.secrets
      .read()
      .chatgpt.accounts.find(
        (item) => item.clientId === clientId,
      )?.refreshToken;
    let confirmed = !token;
    for (let attempt = 0; token && !confirmed && attempt < 3; attempt += 1) {
      if (attempt)
        await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
      confirmed = await this.fetch(REVOKE_URL, {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          token,
          token_type_hint: "refresh_token",
          client_id: clientId,
        }).toString(),
      }).then(
        (response) => response.ok,
        () => false,
      );
    }
    this.change(clientId, (account) => {
      account.accessToken = undefined;
      account.refreshToken = undefined;
      account.idToken = undefined;
    });
    return confirmed;
  }
}
