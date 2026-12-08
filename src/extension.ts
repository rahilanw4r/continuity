import * as vscode from "vscode";
import { createCheckpoint } from "./continuity/checkpoint";
import { CheckpointStore } from "./storage/checkpoint-store";
import { SecureAccountStore } from "./accounts/secure-account-store";
import {
  diagnoseAntigravityAccountAccess,
  importActiveAntigravityAccount
} from "./accounts/antigravity-session";
import { DashboardProvider, showCheckpointReport } from "./ui/dashboard";
import { detectEditorAdapters } from "./adapters/editor-detection";
import { CredentialVault } from "./vault/credential-vault";
import { registerVaultCommands } from "./commands/vault-commands";
import { NativeAccountVault } from "./accounts/native-account-vault";
import { NativeKeyring } from "./adapters/native-keyring";
import { QuotaHistoryStore } from "./quota/quota-history-store";
import { ProDashboardProvider } from "./ui/pro-dashboard";
import { registerProCommands } from "./commands/pro-commands";

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("Account Manager Pro");
  const store = new CheckpointStore(context);
  const accountStore = new SecureAccountStore(context.globalState, context.secrets);
  const vault = new CredentialVault(context);
  registerVaultCommands(context, vault);
  const dashboardProvider = new DashboardProvider(store, context.extensionUri, output);
  const nativeVault = new NativeAccountVault(context.globalState, context.secrets);
  const nativeKeyring = new NativeKeyring(context);
  const quotaHistory = new QuotaHistoryStore(context.globalState);
  const proDashboard = new ProDashboardProvider(nativeVault, quotaHistory, context.extensionUri);
  const proCommands = registerProCommands(context, nativeVault, nativeKeyring, quotaHistory, proDashboard, output);

  context.subscriptions.push(
    output,
    vscode.window.registerWebviewViewProvider(
      DashboardProvider.viewType,
      dashboardProvider,
      { webviewOptions: { retainContextWhenHidden: true } }
    ),
    vscode.window.registerWebviewViewProvider(
      ProDashboardProvider.viewType,
      proDashboard,
      { webviewOptions: { retainContextWhenHidden: true } }
    ),
    { dispose: () => proCommands.dispose() },
    vscode.commands.registerCommand("continuity.diagnoseEditorAdapters", async () => {
      const report = detectEditorAdapters();
      output.appendLine("Editor adapter capability report (no credentials accessed):");
      for (const adapter of report) {
        output.appendLine(
          adapter.editor + ": detected=" + adapter.detected +
          ", secrets=" + adapter.canStoreExtensionSecrets +
          ", identity=" + adapter.canReadActiveIdentity +
          ", enumerate=" + adapter.canEnumerateAccounts +
          ", switch=" + adapter.canSwitchSession +
          " — " + adapter.reason
        );
      }
      output.show(true);
    }),
    vscode.commands.registerCommand("continuity.quickSwitch", async () => {
      await vscode.commands.executeCommand("continuity.switchNativeAccount");
    }),
    vscode.commands.registerCommand("continuity.manageAccounts", async () => {
      await vscode.commands.executeCommand("continuity.manageNativeAccounts");
    }),
    vscode.commands.registerCommand("continuity.refreshDashboard", async () => {
      await dashboardProvider.refresh();
    }),
    vscode.commands.registerCommand("continuity.createCheckpoint", async () => {
      try {
        const checkpoint = await createCheckpoint();
        if (!checkpoint) return;
        await store.save(checkpoint);
        output.appendLine(`Checkpoint saved: ${checkpoint.id}`);
        await dashboardProvider.refresh();
        void vscode.window.showInformationMessage(
          `Account Manager Pro checkpoint saved: ${checkpoint.context.objective}`
        );
      } catch (error) {
        output.appendLine(`Checkpoint failed: ${String(error)}`);
        void vscode.window.showErrorMessage(
          "Could not save the Account Manager Pro checkpoint. See Output for details."
        );
      }
    }),
    vscode.commands.registerCommand("continuity.listCheckpoints", async () => {
      const checkpoints = await store.list();
      if (!checkpoints.length) {
        void vscode.window.showInformationMessage("No Account Manager Pro checkpoints found.");
        return;
      }
      const selected = await vscode.window.showQuickPick(
        checkpoints.map(item => ({
          label: item.context.objective,
          description: new Date(item.createdAt).toLocaleString(),
          detail: item.progress.nextAction,
          checkpoint: item
        })),
        { placeHolder: "Select a checkpoint to inspect" }
      );
      if (selected) await showCheckpointReport(selected.checkpoint);
    }),
    vscode.commands.registerCommand("continuity.importCurrentAccount", async () => {
      try {
        const result = await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Notification, title: "Importing Antigravity account…" },
          () => importActiveAntigravityAccount(accountStore)
        );
        const message = result.alreadyConnected
          ? `${result.account.email} credentials refreshed in secure storage.`
          : `${result.account.email} added to CONTINUITY.`;
        output.appendLine(message);
        void vscode.window.showInformationMessage(message);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Account import failed.";
        output.appendLine(`Account import failed: ${message}`);
        void vscode.window.showErrorMessage(message);
      }
    }),
    vscode.commands.registerCommand("continuity.diagnoseAccountAccess", async () => {
      const report = diagnoseAntigravityAccountAccess();
      const lines = [
        "CONTINUITY account-access diagnostics",
        `Host: ${report.appName}`,
        `VS Code API version: ${report.appVersion}`,
        `Antigravity API object: ${report.apiAvailable ? "present" : "not exposed"}`,
        `OAuth preferences object: ${report.preferencesAvailable ? "present" : "not exposed"}`,
        `Legacy account method: ${report.tokenInfoMethodAvailable ? "present" : "not exposed"}`,
        "",
        report.guidance
      ];
      output.appendLine(lines.join("\n"));
      const action = await vscode.window.showInformationMessage(
        report.tokenInfoMethodAvailable
          ? "The legacy account interface is present. See Output → CONTINUITY for diagnostics."
          : "CONTINUITY cannot access an account interface in this Antigravity build. See Output → CONTINUITY.",
        "Open Output"
      );
      if (action === "Open Output") output.show(true);
    }),
    vscode.commands.registerCommand("continuity.manageAccounts", async () => {
      const accounts = await accountStore.list();
      if (!accounts.length) {
        const action = await vscode.window.showInformationMessage(
          "No accounts saved. Import the account currently signed in to Antigravity.",
          "Import current account"
        );
        if (action === "Import current account") {
          await vscode.commands.executeCommand("continuity.importCurrentAccount");
        }
        return;
      }
      const selected = await vscode.window.showQuickPick(
        accounts.map(account => ({
          label: account.email,
          description: account.status,
          detail: account.displayName || "Google account",
          account
        })),
        { placeHolder: "Connected accounts — switching is not enabled yet" }
      );
      if (!selected) return;
      const action = await vscode.window.showQuickPick(
        ["Import/refresh active Antigravity account", "Remove from CONTINUITY"],
        { placeHolder: selected.account.email }
      );
      if (action === "Import/refresh active Antigravity account") {
        await vscode.commands.executeCommand("continuity.importCurrentAccount");
      } else if (action === "Remove from CONTINUITY") {
        const confirm = await vscode.window.showWarningMessage(
          `Remove ${selected.account.email} and its locally stored credential?`,
          { modal: true },
          "Remove account"
        );
        if (confirm === "Remove account") {
          await accountStore.remove(selected.account.id);
          void vscode.window.showInformationMessage("Account removed from CONTINUITY.");
        }
      }
    })
  );

  output.appendLine("Account Manager Pro activated. Native credential-store integration and quota intelligence are loaded.");
  void proCommands.refreshActiveQuota(true);
}

export function deactivate(): void {
  // No background process is started.
}
