import * as vscode from "vscode";
import { createCheckpoint } from "./continuity/checkpoint";
import { CheckpointStore } from "./storage/checkpoint-store";
import { DashboardProvider } from "./ui/dashboard";

export function activate(context: vscode.ExtensionContext): void {
  const store = new CheckpointStore(context);
  const output = vscode.window.createOutputChannel("CONTINUITY");
  context.subscriptions.push(
    output,
    vscode.window.registerWebviewViewProvider("continuity.dashboard", new DashboardProvider(store)),
    vscode.commands.registerCommand("continuity.createCheckpoint", async () => {
      try {
        const checkpoint = await createCheckpoint();
        if (!checkpoint) return;
        await store.save(checkpoint);
        output.appendLine(`Checkpoint saved: ${checkpoint.id}`);
        void vscode.window.showInformationMessage("CONTINUITY checkpoint saved locally.");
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
      const selected = await vscode.window.showQuickPick(checkpoints.map(item => ({
        label: item.context.objective,
        description: new Date(item.createdAt).toLocaleString(),
        detail: item.progress.nextAction,
        checkpoint: item
      })), { placeHolder: "Select a checkpoint to inspect" });
      if (!selected) return;
      const item = selected.checkpoint;
      const report = [
        `Objective: ${item.context.objective}`, `Created: ${item.createdAt}`,
        `Workspace: ${item.workspace.name}`, "", `Summary: ${item.context.summary}`, "",
        `Completed: ${item.progress.completed.join("; ") || "None recorded"}`,
        `Pending: ${item.progress.pending.join("; ") || "None recorded"}`,
        `Next action: ${item.progress.nextAction}`, "",
        "This checkpoint does not transfer Antigravity's private server-side conversation state."
      ].join("\n");
      const document = await vscode.workspace.openTextDocument({ content: report, language: "markdown" });
      await vscode.window.showTextDocument(document, { preview: true });
    })
  );
  output.appendLine("CONTINUITY activated. Local checkpoint foundation is available; account switching is not enabled yet.");
}

export function deactivate(): void {
  // No background process is started by the initial checkpoint foundation.
}
