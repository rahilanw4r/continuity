import * as vscode from "vscode";
import { createCheckpoint } from "./continuity/checkpoint";
import { CheckpointStore } from "./storage/checkpoint-store";
import { DashboardProvider, showCheckpointReport } from "./ui/dashboard";

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("CONTINUITY");
  const store = new CheckpointStore(context);
  const dashboardProvider = new DashboardProvider(store, context.extensionUri, output);

  context.subscriptions.push(
    output,
    vscode.window.registerWebviewViewProvider(
      DashboardProvider.viewType,
      dashboardProvider,
      {
        webviewOptions: {
          retainContextWhenHidden: true
        }
      }
    ),
    vscode.commands.registerCommand("continuity.refreshDashboard", async () => {
      output.appendLine("Refreshing dashboard...");
      await dashboardProvider.refresh();
    }),
    vscode.commands.registerCommand("continuity.createCheckpoint", async () => {
      try {
        const checkpoint = await createCheckpoint();
        if (!checkpoint) return;
        await store.save(checkpoint);
        output.appendLine(`Checkpoint saved: ${checkpoint.id}`);
        await dashboardProvider.refresh();
        void vscode.window.showInformationMessage(`CONTINUITY checkpoint saved: ${checkpoint.context.objective}`);
      } catch (error) {
        output.appendLine(`Checkpoint failed: ${String(error)}`);
        void vscode.window.showErrorMessage("Could not save the CONTINUITY checkpoint. See Output for details.");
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
      if (!selected) return;
      await showCheckpointReport(selected.checkpoint);
    })
  );

  output.appendLine("CONTINUITY activated. Local checkpoint foundation is available; account switching is not enabled yet.");
}

export function deactivate(): void {
  // No background process is started by the initial checkpoint foundation.
}
