import * as vscode from "vscode";
import { randomUUID } from "crypto";
import { ManagedAccount, StoredGoogleCredential } from "./types";

const ACCOUNT_INDEX_KEY = "continuity.accounts.v1";
const SECRET_PREFIX = "continuity.google.";

export class SecureAccountStore {
  constructor(
    private readonly state: vscode.Memento,
    private readonly secrets: vscode.SecretStorage
  ) {}

  async list(): Promise<ManagedAccount[]> {
    const accounts = this.state.get<ManagedAccount[]>(ACCOUNT_INDEX_KEY, []);
    return [...accounts].sort((a, b) => a.email.localeCompare(b.email));
  }

  async add(
    details: Pick<ManagedAccount, "email" | "displayName">,
    credential: StoredGoogleCredential
  ): Promise<ManagedAccount> {
    const email = details.email.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new Error("A valid Google account email is required.");
    }
    if (!credential.accessToken || !Number.isFinite(credential.expiresAt)) {
      throw new Error("A valid OAuth credential is required.");
    }

    const accounts = await this.list();
    if (accounts.some(account => account.email === email)) {
      throw new Error("This Google account is already connected.");
    }

    const account: ManagedAccount = {
      id: randomUUID(),
      provider: "google",
      email,
      ...(details.displayName ? { displayName: details.displayName } : {}),
      addedAt: new Date().toISOString(),
      status: "authorized"
    };

    // Tokens are written only to SecretStorage, never to Memento or workspace files.
    await this.secrets.store(this.secretKey(account.id), JSON.stringify(credential));
    try {
      await this.state.update(ACCOUNT_INDEX_KEY, [...accounts, account]);
    } catch (error) {
      await this.secrets.delete(this.secretKey(account.id));
      throw error;
    }
    return account;
  }

  async getCredential(accountId: string): Promise<StoredGoogleCredential | undefined> {
    const raw = await this.secrets.get(this.secretKey(accountId));
    if (!raw) return undefined;
    try {
      const parsed = JSON.parse(raw) as StoredGoogleCredential;
      if (typeof parsed.accessToken !== "string" || !Number.isFinite(parsed.expiresAt)) {
        return undefined;
      }
      return parsed;
    } catch {
      return undefined;
    }
  }

  async updateCredential(accountId: string, credential: StoredGoogleCredential): Promise<void> {
    const account = (await this.list()).find(item => item.id === accountId);
    if (!account) throw new Error("Account not found.");
    await this.secrets.store(this.secretKey(accountId), JSON.stringify(credential));
    await this.updateMetadata(accountId, { status: "authorized" });
  }

  async updateMetadata(accountId: string, patch: Partial<Pick<ManagedAccount, "status" | "lastUsedAt" | "displayName">>): Promise<void> {
    const accounts = await this.list();
    const index = accounts.findIndex(item => item.id === accountId);
    if (index < 0) throw new Error("Account not found.");
    const updated = accounts.map((item, i) => i === index ? { ...item, ...patch } : item);
    await this.state.update(ACCOUNT_INDEX_KEY, updated);
  }

  async remove(accountId: string): Promise<void> {
    const accounts = await this.list();
    if (!accounts.some(item => item.id === accountId)) return;
    await this.secrets.delete(this.secretKey(accountId));
    await this.state.update(ACCOUNT_INDEX_KEY, accounts.filter(item => item.id !== accountId));
  }

  private secretKey(accountId: string): string {
    return `${SECRET_PREFIX}${accountId}`;
  }
}
