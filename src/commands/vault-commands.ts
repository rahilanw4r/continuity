import * as vscode from "vscode";
import { CredentialVault } from "../vault/credential-vault";
import { VaultBackupService } from "../vault/backup-service";
import { StoredGoogleCredential } from "../accounts/types";

export function registerVaultCommands(
  context: vscode.ExtensionContext,
  vault: CredentialVault
): void {
  const backups = new VaultBackupService(vault);
  context.subscriptions.push(
    vscode.commands.registerCommand("continuity.exportEncryptedVault", async () => {
      const password = await vscode.window.showInputBox({
        prompt: "Set a backup password (minimum 12 characters)",
        password: true,
        ignoreFocusOut: true
      });
      if (!password) return;
      const uri = await vscode.window.showSaveDialog({
        saveLabel: "Export encrypted vault",
        filters: { "Encrypted account backup": ["agam"] },
        defaultUri: vscode.Uri.file("antigravity-account-manager.agam")
      });
      if (!uri) return;
      try {
        await backups.exportEncrypted(uri, password);
        void vscode.window.showInformationMessage("Encrypted account backup saved locally.");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Backup export failed.";
        void vscode.window.showErrorMessage(message);
      }
    }),
    vscode.commands.registerCommand("continuity.importEncryptedVault", async () => {
      const uri = await vscode.window.showOpenDialog({
        canSelectMany: false,
        openLabel: "Select encrypted vault backup",
        filters: { "Encrypted account backup": ["agam"] }
      });
      if (!uri?.[0]) return;
      const password = await vscode.window.showInputBox({
        prompt: "Enter the backup password",
        password: true,
        ignoreFocusOut: true
      });
      if (!password) return;
      try {
        const payload = await backups.previewImport(uri[0], password);
        const action = await vscode.window.showWarningMessage(
          "Backup contains " + payload.accounts.length + " account(s). Existing accounts will not be overwritten. Import new entries?",
          { modal: true },
          "Import new accounts"
        );
        if (action !== "Import new accounts") return;
        const existing = new Set((await vault.listAccounts()).map(item => item.email.toLowerCase()));
        let imported = 0;
        let skipped = 0;
        for (const entry of payload.accounts) {
          if (existing.has(entry.metadata.email.toLowerCase())) {
            skipped++;
            continue;
          }
          await vault.saveCredential(
            { email: entry.metadata.email, displayName: entry.metadata.displayName },
            entry.credential as StoredGoogleCredential
          );
          existing.add(entry.metadata.email.toLowerCase());
          imported++;
        }
        void vscode.window.showInformationMessage(
          "Vault import complete: " + imported + " added, " + skipped + " already existed."
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : "Backup import failed.";
        void vscode.window.showErrorMessage(message);
      }
    })
  );
}
