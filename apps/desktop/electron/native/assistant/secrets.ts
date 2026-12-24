import fs from "node:fs";
import path from "node:path";
import type { AssistantProviderId } from "../../../shared/assistant";
import { atomicWrite } from "../atomic-write";
import { CopperError } from "../errors";

/** The operating system's secure storage, or a stand-in for tests. */
export interface Cipher {
  available: () => boolean;
  encrypt: (text: string) => Buffer;
  decrypt: (data: Buffer) => string;
}

export interface ChatGptCredential {
  clientId: string;
  subject: string;
  email: string;
  scopes: string[];
  idToken?: string;
  accessToken?: string;
  refreshToken?: string;
  /** Milliseconds since the epoch. */
  expiresAt?: number;
}

export interface Secrets {
  keys: Partial<Record<AssistantProviderId, string>>;
  chatgpt: {
    hostId?: string;
    active?: string;
    accounts: ChatGptCredential[];
  };
}

const empty = (): Secrets => ({ keys: {}, chatgpt: { accounts: [] } });

/** Keys and sign-in tokens, encrypted as one file outside every Vault. */
export class SecretStore {
  private readonly file: string;

  constructor(
    dir: string,
    private readonly cipher: Cipher,
  ) {
    this.file = path.join(dir, "assistant-credentials.json");
  }

  available(): boolean {
    return this.cipher.available();
  }

  read(): Secrets {
    if (!fs.existsSync(this.file) || !this.cipher.available()) return empty();
    try {
      const { data } = JSON.parse(fs.readFileSync(this.file, "utf8")) as {
        data: string;
      };
      const raw = JSON.parse(
        this.cipher.decrypt(Buffer.from(data, "base64")),
      ) as Partial<Secrets>;
      return {
        keys: raw.keys ?? {},
        chatgpt: { ...raw.chatgpt, accounts: raw.chatgpt?.accounts ?? [] },
      };
    } catch {
      // Another account or a reset keychain cannot read it; sign in again.
      return empty();
    }
  }

  update(change: (secrets: Secrets) => void): void {
    if (!this.cipher.available())
      throw CopperError.invalid(
        "This computer has no secure storage available, so Copper won’t save keys or sign-ins. On Linux, install and unlock a keyring such as GNOME Keyring or KWallet. Ollama and Claude Code work without it.",
      );
    const secrets = this.read();
    change(secrets);
    const data = this.cipher.encrypt(JSON.stringify(secrets));
    atomicWrite(
      this.file,
      `${JSON.stringify({ version: 1, data: data.toString("base64") })}\n`,
    );
  }
}
