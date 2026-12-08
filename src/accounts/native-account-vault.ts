import * as vscode from "vscode";
import { randomUUID } from "node:crypto";

export interface ProAccount {
  id: string;
  email: string;
  label: string;
  group: string;
  pinned: boolean;
  createdAt: string;
  lastUsedAt?: string;
  status: "ready" | "expired" | "unknown";
  credentialStored: boolean;
}

const INDEX_KEY = "agam.pro.accounts.v1";
const SECRET_PREFIX = "agam.pro.native-credential.";

export function extractCredentialEmail(raw: string): string | undefined {
  if (!raw || Buffer.byteLength(raw, "utf8") > 65536) return undefined;
  let parsed: Record<string, unknown> | undefined;
  try { parsed = JSON.parse(raw) as Record<string, unknown>; }
  catch {
    try { parsed = JSON.parse(Buffer.from(raw, "base64").toString("utf8")) as Record<string, unknown>; }
    catch { return undefined; }
  }
  const nested = parsed.token && typeof parsed.token === "object" ? parsed.token as Record<string, unknown> : undefined;
  const hasOAuthToken = Boolean(
    (typeof parsed.access_token === "string" && parsed.access_token.length > 0) ||
    (typeof parsed.refresh_token === "string" && parsed.refresh_token.length > 0) ||
    (typeof nested?.access_token === "string" && nested.access_token.length > 0) ||
    (typeof nested?.refresh_token === "string" && nested.refresh_token.length > 0)
  );
  if (!hasOAuthToken) return undefined;
  const token = (typeof parsed.id_token === "string" ? parsed.id_token : undefined)
    ?? (typeof parsed.idToken === "string" ? parsed.idToken : undefined)
    ?? (typeof nested?.id_token === "string" ? nested.id_token : undefined);
  if (token) {
    try {
      const payload = JSON.parse(Buffer.from(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as Record<string, unknown>;
      if (typeof payload.email === "string" && payload.email.includes("@")) return payload.email.trim().toLowerCase();
    } catch { /* Continue to explicit email fields. */ }
  }
  const email = parsed.id_token_email ?? parsed.email ?? parsed.account_email ?? nested?.email;
  return typeof email === "string" && email.includes("@") ? email.trim().toLowerCase() : undefined;
}

export class NativeAccountVault {
  constructor(private readonly state: vscode.Memento, private readonly secrets: vscode.SecretStorage) {}

  async list(): Promise<ProAccount[]> {
    const rows = this.state.get<ProAccount[]>(INDEX_KEY, []);
    return Promise.all(rows.map(async row => ({
      ...row,
      credentialStored: Boolean(await this.secrets.get(this.key(row.id)))
    })));
  }

  async capture(rawCredential: string, label?: string, group = "Personal"): Promise<ProAccount> {
    const email = extractCredentialEmail(rawCredential);
    if (!email) throw new Error("The native Antigravity credential does not contain a verifiable Google email.");
    const rows = this.state.get<ProAccount[]>(INDEX_KEY, []);
    const existing = rows.find(row => row.email === email);
    if (existing) {
      await this.secrets.store(this.key(existing.id), rawCredential);
      const updated = { ...existing, status: "ready" as const, credentialStored: true };
      await this.state.update(INDEX_KEY, rows.map(row => row.id === existing.id ? updated : row));
      return updated;
    }
    const account: ProAccount = {
      id: randomUUID(), email, label: label?.trim() || email.split("@")[0], group,
      pinned: false, createdAt: new Date().toISOString(), status: "ready", credentialStored: true
    };
    await this.secrets.store(this.key(account.id), rawCredential);
    try { await this.state.update(INDEX_KEY, [...rows, account]); }
    catch (error) { await this.secrets.delete(this.key(account.id)); throw error; }
    return account;
  }

  async getCredential(id: string): Promise<string | undefined> {
    return this.secrets.get(this.key(id));
  }

  async update(id: string, patch: Partial<Pick<ProAccount, "label" | "group" | "pinned" | "lastUsedAt" | "status">>): Promise<void> {
    const rows = this.state.get<ProAccount[]>(INDEX_KEY, []);
    if (!rows.some(row => row.id === id)) throw new Error("Account not found.");
    await this.state.update(INDEX_KEY, rows.map(row => row.id === id ? { ...row, ...patch } : row));
  }

  async remove(id: string): Promise<void> {
    const rows = this.state.get<ProAccount[]>(INDEX_KEY, []);
    await this.secrets.delete(this.key(id));
    await this.state.update(INDEX_KEY, rows.filter(row => row.id !== id));
  }

  private key(id: string): string { return SECRET_PREFIX + id; }
}
