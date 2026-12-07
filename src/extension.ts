import * as vscode from "vscode";
import { createCheckpoint } from "./continuity/checkpoint";
import { CheckpointStore } from "./storage/checkpoint-store";
import { SecureAccountStore } from "./accounts/secure-account-store";
import {
  diagnoseAntigravityAccountAccess,
  importActiveAntigravityAccount,
  saveAuthorizedGoogleAccount
} from "./accounts/antigravity-session";
import { authorizeGoogleAccount, loadAntigravityOAuthConfig } from "./accounts/google-oauth";
import { DashboardProvider, showCheckpointReport } from "./ui/dashboard";

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("CONTINUITY");
  const store = new CheckpointStore(context);
  const accountStore = new SecureAccountStore(context.globalState, context.secrets);
  const dashboardProvider = new DashboardProvider(store, context.extensionUri, output);

  context.subscriptions.push(
    output,
    vscode.window.registerWebviewViewProvider(
      DashboardProvider.viewType,
      dashboardProvider,
      { webviewOptions: { retainContextWhenHidden: true } }
    ),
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
          `CONTINUITY checkpoint saved: ${checkpoint.context.objective}`
        );
      } catch (error) {
        output.appendLine(`Checkpoint failed: ${String(error)}`);
        void vscode.window.showErrorMessage(
          "Could not save the CONTINUITY checkpoint. See Output for details."
        );
      }
    }),
    vscode.commands.registerCommand("continuity.listCheckpoints", async () => {
      const checkpoints = await store.list();
      if (!checkpoints.length) {
        void vscode.window.showInformationMessage("No CONTINUITY checkpoints found.");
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
    vscode.commands.registerCommand("continuity.diagnoseAccountAccess", async () => {
      const result = await diagnoseAntigravityAccountAccess();
      output.appendLine("Google account access diagnostics:");
      output.appendLine(`  Antigravity bridge: ${result.bridgeAvailable ? "available" : "not exposed"}`);
      output.appendLine(`  OAuth preferences: ${result.oauthPreferencesAvailable ? "available" : "unavailable"}`);
      output.appendLine(`  Token reader: ${result.tokenReaderAvailable ? "available" : "unavailable"}`);
      output.appendLine(`  User status reader: ${result.userStatusReaderAvailable ? "available" : "unavailable"}`);
      output.appendLine(`  Active token: ${result.tokenAvailable ? "present" : "not present"}`);
      output.appendLine(`  Token expired: ${result.tokenExpired ? "yes" : "no/unknown"}`);
      void vscode.window.showInformationMessage(result.message, "Open CONTINUITY Output").then(action => {
        if (action === "Open CONTINUITY Output") output.show(true);
      });
    }),
    vscode.commands.registerCommand("continuity.importCurrentAccount", async () => {
      try {
        const result = await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Notification, title: "Verifying active Antigravity Google account…" },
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
    vscode.commands.registerCommand("continuity.connectGoogleAccount", async () => {
      try {
        const config = loadAntigravityOAuthConfig(vscode.env.appRoot);
        const credential = await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Notification, title: "Connect another Google account…", cancellable: true },
          (_, cancellation) => authorizeGoogleAccount(
            config,
            url => vscode.env.openExternal(vscode.Uri.parse(url)),
            cancellation
          )
        );
        const result = await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Notification, title: "Verifying Google account…" },
          () => saveAuthorizedGoogleAccount(accountStore, credential)
        );
        const message = result.alreadyConnected
          ? `${result.account.email} is already connected; its authorization was refreshed.`
          : `${result.account.email} connected successfully.`;
        output.appendLine(message);
        void vscode.window.showInformationMessage(message);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Google account connection failed.";
        output.appendLine(`Google account connection failed: ${message}`);
        void vscode.window.showErrorMessage(message);
      }
    }),
    vscode.commands.registerCommand("continuity.manageAccounts", async () => {
      const accounts = await accountStore.list();
      const actions = [
        "Connect another Google account",
        "Import/refresh active Antigravity account",
        "Diagnose Antigravity account access"
      ];
      const selected = await vscode.window.showQuickPick(
        [
          ...accounts.map(account => ({
            label: account.email,
            description: account.status,
            detail: account.displayName || "Connected Google account",
            account
          })),
          { label: "$(add) Connect another Google account", description: "Authorize a separate Google identity", action: actions[0] },
          { label: "$(refresh) Import/refresh active Antigravity account", description: "Read the account currently signed in to Antigravity", action: actions[1] },
          { label: "$(pulse) Diagnose Antigravity account access", description: "Check whether this IDE exposes its active account", action: actions[2] }
        ],
        { placeHolder: accounts.length ? "Connected accounts and account actions" : "No saved accounts yet — connect a Google account" }
      );
      if (!selected) return;
      if ("action" in selected && selected.action) {
        if (selected.action === actions[0]) await vscode.commands.executeCommand("continuity.connectGoogleAccount");
        else if (selected.action === actions[1]) await vscode.commands.executeCommand("continuity.importCurrentAccount");
        else await vscode.commands.executeCommand("continuity.diagnoseAccountAccess");
        return;
      }
      if (!("account" in selected)) return;
      const action = await vscode.window.showQuickPick(
        ["Refresh from active Antigravity session", "Remove from CONTINUITY"],
        { placeHolder: selected.account.email }
      );
      if (action === "Refresh from active Antigravity session") {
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

  output.appendLine(
    "CONTINUITY activated. Google account connection and active-session discovery are available where the installed Antigravity build exposes the required interfaces. Account switching remains disabled until the adapter is verified."
  );
}

export function deactivate(): void {
  // No background process is started.
}
