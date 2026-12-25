import { generateKeyPairSync, sign } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatGptSession, PLAN_SCOPE, verifyIdToken } from "./chatgpt";
import { SecretStore } from "./secrets";

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0))
    fs.rmSync(dir, { recursive: true, force: true });
});

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1" };
const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
function idToken(claims: Record<string, unknown>, header = {}) {
  const head = `${encode({ alg: "RS256", kid: "k1", ...header })}.${encode(claims)}`;
  return `${head}.${sign("RSA-SHA256", Buffer.from(head), privateKey).toString("base64url")}`;
}
const claims = (over = {}) => ({
  iss: "https://auth.openai.com",
  sub: "user-1",
  aud: "oaiapp_1",
  exp: Date.now() / 1000 + 600,
  nonce: "n",
  email: "me@example.com",
  ...over,
});

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-chatgpt-"));
  temps.push(dir);
  const secrets = new SecretStore(dir, {
    available: () => true,
    encrypt: (text) => Buffer.from(text).reverse(),
    decrypt: (data) => Buffer.from(data).reverse().toString(),
  });
  const server = {
    nonce: "",
    subject: "user-1",
    scope: `openid ${PLAN_SCOPE}`,
    tokenStatus: 200,
    tokenBody: undefined as unknown,
    refreshes: 0,
    revokeFails: false,
    authorize: [] as URLSearchParams[],
    token: [] as URLSearchParams[],
    callback: (params: URLSearchParams): Record<string, string> => ({
      code: "code-1",
      state: params.get("state") ?? "",
      ...(params.get("client_id") === "dynamic_agent_client"
        ? { client_id: "oaiapp_1" }
        : {}),
    }),
  };
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/jwks.json")) return Response.json({ keys: [jwk] });
    if (url.endsWith("/revoke")) {
      if (server.revokeFails) throw new Error("offline");
      return new Response("");
    }
    const form = new URLSearchParams(String(init?.body));
    server.token.push(form);
    if (server.tokenStatus !== 200)
      return Response.json(server.tokenBody, { status: server.tokenStatus });
    if (form.get("grant_type") === "refresh_token") {
      server.refreshes += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    return Response.json({
      access_token: `access-${server.refreshes}`,
      refresh_token: `refresh-${server.refreshes}`,
      id_token: idToken(claims({ nonce: server.nonce, sub: server.subject })),
      expires_in: 3600,
      scope: server.scope,
    });
  });
  const session = new ChatGptSession(
    secrets,
    fetchMock as unknown as typeof fetch,
    async (url) => {
      const params = new URL(url).searchParams;
      server.authorize.push(params);
      server.nonce = params.get("nonce") ?? "";
      const back = new URL(params.get("redirect_uri") ?? "");
      // A stray request without this attempt's state is ignored.
      expect((await fetch(`${back.href}?code=x&state=wrong`)).status).toBe(404);
      back.search = new URLSearchParams(server.callback(params)).toString();
      await fetch(back);
    },
  );
  const expire = () =>
    secrets.update(({ chatgpt }) => {
      for (const account of chatgpt.accounts) account.expiresAt = 0;
    });
  return { session, secrets, server, expire };
}

describe("ChatGPT sign-in", () => {
  it("registers Copper, stores the account and renews it later", async () => {
    const { session, secrets, server } = setup();
    await expect(session.signIn()).resolves.toEqual({ first: true });
    const first = server.authorize[0];
    expect(first?.get("client_id")).toBe("dynamic_agent_client");
    expect(first?.get("agent_name_hint")).toBe("Copper");
    expect(first?.get("redirect_uri")).toMatch(
      /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/,
    );
    expect(server.token[0]?.get("client_id")).toBe("oaiapp_1");
    expect(session.accounts()).toEqual([
      {
        clientId: "oaiapp_1",
        email: "me@example.com",
        active: true,
        signedIn: true,
        planUse: true,
      },
    ]);
    await expect(session.accessToken()).resolves.toBe("access-0");

    await expect(session.signIn("oaiapp_1")).resolves.toEqual({ first: false });
    const again = server.authorize[1];
    expect(again?.get("client_id")).toBe("oaiapp_1");
    expect(again?.has("agent_name_hint")).toBe(false);
    expect(again?.get("id_token_hint")).toBeTruthy();
    expect(again?.get("ext_agent_host_id")).toBe(
      first?.get("ext_agent_host_id"),
    );
    expect(secrets.read().chatgpt.accounts).toHaveLength(1);
  });

  it("keeps an account when another person signs in to renew it", async () => {
    const { session, secrets, server } = setup();
    await session.signIn();
    server.subject = "user-2";
    await expect(session.signIn("oaiapp_1")).rejects.toMatchObject({
      code: "assistant_auth",
    });
    expect(secrets.read().chatgpt.accounts[0]?.subject).toBe("user-1");
  });

  it("stops when access is denied, and when plan use is not allowed", async () => {
    const { session, server } = setup();
    server.callback = (params) => ({
      error: "access_denied",
      state: params.get("state") ?? "",
    });
    await expect(session.signIn()).rejects.toThrow("not allowed");
    expect(server.token).toHaveLength(0);

    const other = setup();
    other.server.scope = "openid";
    await expect(other.session.signIn()).rejects.toMatchObject({
      code: "assistant_plan",
    });
    await expect(other.session.accessToken()).rejects.toMatchObject({
      code: "assistant_plan",
    });
  });

  it("refreshes once for parallel requests and saves the new tokens", async () => {
    const { session, secrets, server, expire } = setup();
    await session.signIn();
    expire();
    await expect(
      Promise.all([session.accessToken(), session.accessToken()]),
    ).resolves.toEqual(["access-1", "access-1"]);
    expect(server.refreshes).toBe(1);
    expect(secrets.read().chatgpt.accounts[0]?.refreshToken).toBe("refresh-1");
  });

  it("uses the chosen account while another one is renewed", async () => {
    const { session, secrets, server, expire } = setup();
    await session.signIn();
    expire();
    secrets.update(({ chatgpt }) => {
      const [first] = chatgpt.accounts;
      if (first)
        chatgpt.accounts.push({
          ...first,
          clientId: "oaiapp_2",
          accessToken: "other",
          expiresAt: Date.now() + 3_600_000,
        });
    });
    const renewal = session.accessToken();
    session.use("oaiapp_2");
    await expect(session.accessToken()).resolves.toBe("other");
    session.use("oaiapp_1");
    await expect(session.accessToken()).resolves.toBe("access-1");
    await expect(renewal).resolves.toBe("access-1");
    expect(server.refreshes).toBe(1);
  });

  it("keeps the sign-in through an outage and ends it when revoked", async () => {
    const { session, server, expire } = setup();
    await session.signIn();
    expire();
    server.tokenStatus = 503;
    server.tokenBody = {};
    await expect(session.accessToken()).rejects.toMatchObject({
      code: "assistant_network",
    });
    expect(session.accounts()[0]?.signedIn).toBe(true);
    server.tokenStatus = 400;
    server.tokenBody = { error: "invalid_grant" };
    await expect(session.accessToken()).rejects.toMatchObject({
      code: "assistant_signed_out",
    });
    expect(session.accounts()[0]?.signedIn).toBe(false);
  });

  it("clears tokens on sign-out even when OpenAI can't confirm", async () => {
    const { session, secrets, server } = setup();
    await session.signIn();
    server.revokeFails = true;
    await expect(session.signOut("oaiapp_1")).resolves.toBe(false);
    expect(secrets.read().chatgpt.accounts[0]).toMatchObject({
      clientId: "oaiapp_1",
      email: "me@example.com",
    });
    expect(JSON.stringify(secrets.read())).not.toMatch(/access-|refresh-/);
  });
});

describe("verifyIdToken", () => {
  const expected = { clientId: "oaiapp_1", nonce: "n" };
  it("accepts a valid token and rejects every altered one", () => {
    expect(verifyIdToken(idToken(claims()), [jwk], expected).sub).toBe(
      "user-1",
    );
    const good = idToken(claims());
    const [head, , signature] = good.split(".");
    for (const token of [
      idToken(claims({ aud: "someone-else" })),
      idToken(claims({ nonce: "old" })),
      idToken(claims({ iss: "https://evil.test" })),
      idToken(claims({ exp: 1 })),
      idToken(claims(), { alg: "none" }),
      idToken(claims(), { kid: "unknown" }),
      `${head}.${encode(claims({ sub: "user-2" }))}.${signature}`,
      "",
    ])
      expect(() => verifyIdToken(token, [jwk], expected)).toThrow(
        "could not be verified",
      );
  });
});
