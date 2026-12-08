import * as vscode from "vscode";
import { NativeKeyring } from "./native-keyring";
import { NativeAccountVault, extractCredentialEmail } from "../accounts/native-account-vault";
import { ProAccount } from "../accounts/native-account-vault";

export class AntigravitySessionSwitcher {
  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly keyring: NativeKeyring,
    private readonly vault: NativeAccountVault
  ) {}

  async switchTo(account: ProAccount, requireApproval = true): Promise<void> {
    const host = vscode.env.appName.toLowerCase();
    if (!/antigravity|visual studio code|cursor/.test(host)) {
      throw new Error("Unsupported editor host. Use Antigravity, VS Code, or Cursor.");
    }
    const extensionPresent = vscode.extensions.all.some(extension =>
      /antigravity/i.test(extension.id + " " + String(extension.packageJSON?.displayName ?? ""))
    );
    if (!extensionPresent) {
      throw new Error("The official Antigravity extension was not detected in this editor. Install and sign in through the official extension first.");
    }

    const targetRaw = await this.vault.getCredential(account.id);
    if (!targetRaw || extractCredentialEmail(targetRaw) !== account.email) {
      throw new Error("The saved credential is missing or its embedded identity does not match this account.");
    }
    const previousRaw = await this.keyring.read();
    const previousEmail = extractCredentialEmail(previousRaw);
    if (!previousEmail) {
      throw new Error("The current native credential cannot be verified. No changes were made.");
    }
    if (previousEmail === account.email) {
      void vscode.window.showInformationMessage(account.email + " is already the active credential.");
      return;
    }

    // Capture the currently active credential before changing the native keyring.
    await this.vault.capture(previousRaw, "Previous active session", "Auto-captured");
    await vscode.commands.executeCommand("continuity.createCheckpoint");

    if (requireApproval) {
      const answer = await vscode.window.showWarningMessage(
        "Switch Antigravity to " + account.email + "? The editor window will reload. Stop active agent generations first; server-side conversations may need context reconstruction.",
        { modal: true },
        "Save checkpoint & switch"
      );
      if (answer !== "Save checkpoint & switch") return;
    }

    try {
      await this.keyring.write(targetRaw);
      const readBack = await this.keyring.read();
      if (extractCredentialEmail(readBack) !== account.email) {
        throw new Error("Credential-store read-back verification did not match the requested account.");
      }
    } catch (error) {
      try {
        await this.keyring.write(previousRaw);
        const restored = extractCredentialEmail(await this.keyring.read()) === previousEmail;
        if (!restored) throw new Error("Rollback verification failed.");
      } catch {
        throw new Error("Session update failed and automatic rollback could not be verified. Do not start new agent tasks; restore the previous account from the saved vault and inspect the native credential store.");
      }
      throw error instanceof Error ? error : new Error("Session update failed; the previous credential was restored.");
    }

    await this.vault.update(account.id, { lastUsedAt: new Date().toISOString() });
    await this.context.globalState.update("agam.previousAccountEmail", previousEmail);
    await this.context.globalState.update("agam.pending-session-reload.v1", {
      targetEmail: account.email,
      previousEmail,
      createdAt: new Date().toISOString()
    });
    void vscode.window.showInformationMessage(
      "Native credential store updated and verified for " + account.email + ". Reloading the editor to apply it."
    );
    try {
      await vscode.commands.executeCommand("workbench.action.reloadWindow");
    } catch {
      try {
        await this.keyring.write(previousRaw);
        if (extractCredentialEmail(await this.keyring.read()) !== previousEmail) throw new Error("Rollback verification failed.");
      } catch {
        throw new Error("The editor could not reload and the previous credential could not be restored. Inspect the native credential store before continuing.");
      }
      throw new Error("The editor reload command failed. The previous credential was restored.");
    }
  }
}
