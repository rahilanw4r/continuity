import * as vscode from "vscode";
import { CheckpointStore } from "../storage/checkpoint-store";

export class DashboardProvider implements vscode.WebviewViewProvider {
  constructor(private readonly store: CheckpointStore) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    view.webview.options = { enableScripts: false };
    void this.render(view);
  }

  private async render(view: vscode.WebviewView): Promise<void> {
    const checkpoints = await this.store.list();
    const rows = checkpoints.map(item => `<article><strong>${escapeHtml(item.context.objective)}</strong><small>${new Date(item.createdAt).toLocaleString()}</small><p>${escapeHtml(item.progress.nextAction)}</p></article>`).join("");
    view.webview.html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);padding:12px}h2{font-size:15px;font-weight:600}p,small{color:var(--vscode-descriptionForeground);line-height:1.5}article{border:1px solid var(--vscode-panel-border);border-radius:6px;padding:10px;margin:10px 0}strong{font-size:12px}small{display:block;margin-top:6px;font-size:11px}.empty{padding:12px;border:1px dashed var(--vscode-panel-border);border-radius:6px}
</style></head><body><h2>CONTINUITY</h2><p>Local checkpoints for recovering work when an AI session ends.</p>${rows || '<div class="empty">No checkpoints yet. Run “CONTINUITY: Create Context Checkpoint” to save your first one.</div>'}</body></html>`;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}
