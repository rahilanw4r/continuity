import * as vscode from "vscode";
import { CredentialVault } from "./credential-vault";
import { EncryptedBackup } from "../security/encrypted-backup";

interface BackupPayload {
  schema: "agam-pro-vault";
  version: 1;
  createdAt: string;
  accounts: Array<{
    metadata: { id: string; provider: string; email: string; displayName?: string; addedAt: string; lastUsedAt?: string; status: string };
    credential: Awaited<ReturnType<CredentialVault["getCredential"]>>;
  }>;
}

/** Explicit file-based backup; nothing is uploaded or synced. */
export class VaultBackupService {
  private readonly crypto = new EncryptedBackup();

  constructor(private readonly vault: CredentialVault) {}

  async exportEncrypted(uri: vscode.Uri, password: string): Promise<void> {
    const accounts = await this.vault.listAccounts();
    const payload: BackupPayload = {
      schema: "agam-pro-vault",
      version: 1,
      createdAt: new Date().toISOString(),
      accounts: await Promise.all(accounts.map(async metadata => ({
        metadata,
        credential: await this.vault.getCredential(metadata.id)
      })))
    };
    const encrypted = await this.crypto.encrypt(payload, password);
    await vscode.workspace.fs.writeFile(uri, Buffer.from(encrypted, "utf8"));
  }

  /** Decrypt and validate fully before exposing data to the caller for confirmation/import. */
  async previewImport(uri: vscode.Uri, password: string): Promise<BackupPayload> {
    const bytes = await vscode.workspace.fs.readFile(uri);
    if (bytes.byteLength > 40 * 1024 * 1024) throw new Error("Backup file exceeds the supported size.");
    const decoded = await this.crypto.decrypt(Buffer.from(bytes).toString("utf8"), password);
    if (!decoded || typeof decoded !== "object") throw new Error("Backup payload is invalid.");
    const payload = decoded as Partial<BackupPayload>;
    if (
      payload.schema !== "agam-pro-vault" ||
      payload.version !== 1 ||
      !Array.isArray(payload.accounts) ||
      payload.accounts.length > 100
    ) throw new Error("Backup schema is invalid or unsupported.");
    for (const entry of payload.accounts) {
      if (
        !entry?.metadata ||
        typeof entry.metadata.email !== "string" ||
        typeof entry.metadata.id !== "string" ||
        !entry.credential ||
        typeof entry.credential.accessToken !== "string" ||
        !Number.isFinite(entry.credential.expiresAt)
      ) throw new Error("Backup contains an invalid account record.");
    }
    return payload as BackupPayload;
  }
}
