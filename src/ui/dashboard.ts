import * as vscode from "vscode";
import { Checkpoint } from "../continuity/types";
import { CheckpointStore } from "../storage/checkpoint-store";

export class DashboardProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "continuity.dashboard";
  private _view?: vscode.WebviewView;

  constructor(
    private readonly store: CheckpointStore,
    private readonly extensionUri: vscode.Uri,
    private readonly output?: vscode.OutputChannel
  ) {}

  public resolveWebviewView(
    view: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this._view = view;

    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri]
    };

    view.onDidDispose(() => {
      this._view = undefined;
    });

    view.onDidChangeVisibility(() => {
      if (this._view?.visible) {
        void this.refresh();
      }
    });

    view.webview.onDidReceiveMessage(async (message: { command: string; id?: string }) => {
      try {
        switch (message.command) {
          case "createCheckpoint":
            await vscode.commands.executeCommand("continuity.createCheckpoint");
            break;
          case "listCheckpoints":
            await vscode.commands.executeCommand("continuity.listCheckpoints");
            break;
          case "refresh":
            await this.refresh();
            break;
          case "openCheckpoint":
            if (message.id) {
              const checkpoint = await this.store.get(message.id);
              if (checkpoint) {
                await showCheckpointReport(checkpoint);
              } else {
                void vscode.window.showWarningMessage(`Checkpoint ${message.id} not found.`);
              }
            }
            break;
        }
      } catch (err) {
        this.output?.appendLine(`Dashboard message error [${message.command}]: ${String(err)}`);
      }
    });

    void this.render();
  }

  public async refresh(): Promise<void> {
    if (!this._view) {
      return;
    }
    await this.render();
  }

  private async render(): Promise<void> {
    if (!this._view) {
      return;
    }
    try {
      const checkpoints = await this.store.list();
      this._view.webview.html = this.getHtmlForWebview(checkpoints);
    } catch (error) {
      this.output?.appendLine(`Dashboard render failed: ${String(error)}`);
      this._view.webview.html = this.getErrorHtml(String(error));
    }
  }

  private getHtmlForWebview(checkpoints: Checkpoint[]): string {
    const checkpointCards = checkpoints.map(item => {
      const dateStr = new Date(item.createdAt).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
      const completedCount = item.progress.completed.length;
      const pendingCount = item.progress.pending.length;

      return `
        <article class="checkpoint-card" data-action="openCheckpoint" data-id="${escapeHtml(item.id)}">
          <div class="card-header">
            <span class="card-title">${escapeHtml(item.context.objective)}</span>
            <span class="card-date">${escapeHtml(dateStr)}</span>
          </div>
          <div class="card-workspace">
            <span class="badge workspace-badge">${escapeHtml(item.workspace.name)}</span>
            ${item.workspace.activeFile ? `<span class="badge file-badge" title="${escapeHtml(item.workspace.activeFile)}">${escapeHtml(truncate(item.workspace.activeFile, 24))}</span>` : ""}
          </div>
          <div class="card-next">
            <span class="next-label">Next:</span>
            <span class="next-value">${escapeHtml(item.progress.nextAction)}</span>
          </div>
          <div class="card-footer">
            <div class="status-counts">
              <span class="count-pill done">✓ ${completedCount} done</span>
              <span class="count-pill pending">⏳ ${pendingCount} pending</span>
            </div>
            <button class="btn-inspect" data-action="openCheckpoint" data-id="${escapeHtml(item.id)}" title="Inspect checkpoint details">
              Inspect →
            </button>
          </div>
        </article>
      `;
    }).join("");

    const emptyState = `
      <div class="empty-state">
        <div class="empty-icon">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
            <polyline points="17 21 17 13 7 13 7 21"/>
            <polyline points="7 3 7 8 15 8"/>
          </svg>
        </div>
        <h3>No Checkpoints Yet</h3>
        <p>Save your current task context, progress, and next steps to resume work seamlessly across AI sessions.</p>
        <button class="btn-primary" data-action="createCheckpoint">
          + Create Checkpoint
        </button>
      </div>
    `;

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>ACCOUNT MANAGER PRO Dashboard</title>
  <style>
    :root {
      --brand-blue: #4f8cff;
      --brand-gradient: linear-gradient(135deg, #4f8cff 0%, #38ef7d 100%);
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
      font-size: var(--vscode-font-size, 13px);
      color: var(--vscode-foreground);
      background-color: var(--vscode-sideBar-background, var(--vscode-editor-background));
      padding: 12px;
      line-height: 1.4;
      overflow-x: hidden;
    }

    /* Branded Header */
    .header {
      display: flex;
      align-items: center;
      gap: 10px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--vscode-panel-border, rgba(255, 255, 255, 0.1));
      margin-bottom: 12px;
    }

    .brand-logo {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 6px;
      background: rgba(79, 140, 255, 0.12);
      border: 1px solid rgba(79, 140, 255, 0.35);
      color: var(--brand-blue);
      flex-shrink: 0;
    }

    .brand-info {
      flex: 1;
      min-width: 0;
    }

    .brand-title {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: var(--vscode-foreground);
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .version-tag {
      font-size: 9px;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 4px;
      background: var(--vscode-badge-background, rgba(255, 255, 255, 0.1));
      color: var(--vscode-badge-foreground, var(--vscode-foreground));
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .brand-subtitle {
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Action bar */
    .toolbar {
      display: flex;
      gap: 6px;
      margin-bottom: 14px;
    }

    .toolbar button {
      flex: 1;
    }

    button {
      font-family: inherit;
      font-size: 11px;
      font-weight: 500;
      padding: 6px 10px;
      border-radius: 4px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      transition: background 0.15s ease, border-color 0.15s ease;
      white-space: nowrap;
    }

    .btn-primary {
      background: var(--vscode-button-background, #4f8cff);
      color: var(--vscode-button-foreground, #ffffff);
      border: 1px solid transparent;
    }

    .btn-primary:hover {
      background: var(--vscode-button-hoverBackground, #3a75e0);
    }

    .btn-secondary {
      background: var(--vscode-button-secondaryBackground, rgba(255, 255, 255, 0.06));
      color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
      border: 1px solid var(--vscode-panel-border, rgba(255, 255, 255, 0.15));
    }

    .btn-secondary:hover {
      background: var(--vscode-button-secondaryHoverBackground, rgba(255, 255, 255, 0.12));
    }

    .btn-icon {
      padding: 6px 8px;
      flex: 0 0 auto !important;
    }

    /* Section heading */
    .section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }

    .section-title {
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--vscode-descriptionForeground);
    }

    .count-badge {
      font-size: 10px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 10px;
      background: var(--vscode-badge-background, rgba(255, 255, 255, 0.1));
      color: var(--vscode-badge-foreground, var(--vscode-foreground));
    }

    /* Checkpoint Card */
    .checkpoint-card {
      background: var(--vscode-editorWidget-background, rgba(255, 255, 255, 0.02));
      border: 1px solid var(--vscode-panel-border, rgba(255, 255, 255, 0.1));
      border-radius: 6px;
      padding: 10px;
      margin-bottom: 8px;
      cursor: pointer;
      transition: border-color 0.15s ease, background-color 0.15s ease, transform 0.1s ease;
    }

    .checkpoint-card:hover {
      border-color: var(--vscode-focusBorder, #4f8cff);
      background: var(--vscode-list-hoverBackground, rgba(255, 255, 255, 0.05));
    }

    .card-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      margin-bottom: 6px;
    }

    .card-title {
      font-weight: 600;
      font-size: 12px;
      color: var(--vscode-foreground);
      word-break: break-word;
      line-height: 1.3;
    }

    .card-date {
      font-size: 10px;
      color: var(--vscode-descriptionForeground);
      white-space: nowrap;
      flex-shrink: 0;
    }

    .card-workspace {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
      margin-bottom: 6px;
    }

    .badge {
      font-size: 10px;
      padding: 2px 5px;
      border-radius: 3px;
      border: 1px solid var(--vscode-panel-border, rgba(255, 255, 255, 0.1));
      background: var(--vscode-badge-background, rgba(255, 255, 255, 0.05));
      color: var(--vscode-badge-foreground, var(--vscode-descriptionForeground));
    }

    .card-next {
      font-size: 11px;
      margin-bottom: 8px;
      padding: 5px 7px;
      border-radius: 4px;
      background: rgba(79, 140, 255, 0.06);
      border-left: 2px solid var(--brand-blue);
      line-height: 1.3;
    }

    .next-label {
      font-weight: 600;
      color: var(--brand-blue);
      margin-right: 4px;
    }

    .next-value {
      color: var(--vscode-foreground);
      word-break: break-word;
    }

    .card-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-top: 4px;
    }

    .status-counts {
      display: flex;
      gap: 6px;
    }

    .count-pill {
      font-size: 10px;
      color: var(--vscode-descriptionForeground);
    }

    .btn-inspect {
      font-size: 10px;
      padding: 3px 7px;
      background: transparent;
      border: 1px solid var(--vscode-panel-border, rgba(255, 255, 255, 0.15));
      color: var(--vscode-foreground);
      border-radius: 3px;
    }

    .btn-inspect:hover {
      background: var(--vscode-button-secondaryHoverBackground, rgba(255, 255, 255, 0.1));
      border-color: var(--vscode-focusBorder, #4f8cff);
    }

    /* Empty state */
    .empty-state {
      padding: 24px 14px;
      text-align: center;
      border: 1px dashed var(--vscode-panel-border, rgba(255, 255, 255, 0.15));
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.015);
      margin-top: 8px;
    }

    .empty-icon {
      color: var(--vscode-descriptionForeground);
      margin-bottom: 10px;
      opacity: 0.6;
    }

    .empty-state h3 {
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 6px;
      color: var(--vscode-foreground);
    }

    .empty-state p {
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
      line-height: 1.45;
      margin-bottom: 14px;
    }

    /* Footer info */
    .footer-note {
      margin-top: 16px;
      padding-top: 10px;
      border-top: 1px solid var(--vscode-panel-border, rgba(255, 255, 255, 0.08));
      font-size: 10px;
      color: var(--vscode-descriptionForeground);
      text-align: center;
      line-height: 1.4;
      opacity: 0.8;
    }
  </style>
</head>
<body>
  <header class="header">
    <div class="brand-logo" title="ACCOUNT MANAGER PRO">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M7.5 7.5a6.5 6.5 0 0 1 11 4.6"/>
        <path d="M16.5 16.5a6.5 6.5 0 0 1-11-4.6"/>
        <path d="M18.5 7.5v4.6h-4.6"/>
        <path d="M5.5 16.5v-4.6h4.6"/>
      </svg>
    </div>
    <div class="brand-info">
      <div class="brand-title">
        ACCOUNT MANAGER PRO
        <span class="version-tag">v0.1</span>
      </div>
      <div class="brand-subtitle">Session Account Manager Pro & Context</div>
    </div>
  </header>

  <nav class="toolbar">
    <button class="btn-primary" data-action="createCheckpoint" title="Create a new context checkpoint">
      + New Checkpoint
    </button>
    <button class="btn-secondary" data-action="listCheckpoints" title="Browse checkpoints in command palette">
      Browse
    </button>
    <button class="btn-secondary btn-icon" data-action="refresh" title="Refresh dashboard">
      ↻
    </button>
  </nav>

  <main>
    <div class="section-header">
      <span class="section-title">Saved Checkpoints</span>
      <span class="count-badge">${checkpoints.length}</span>
    </div>

    ${checkpoints.length > 0 ? checkpointCards : emptyState}
  </main>

  <footer class="footer-note">
    Local checkpoint foundation active.<br>
    Account switching is not active yet. Secure account storage and guarded switch orchestration are under development.
  </footer>

  <script>
    const vscode = acquireVsCodeApi();

    document.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action]');
      if (!target) return;
      const action = target.getAttribute('data-action');
      const id = target.getAttribute('data-id');
      vscode.postMessage({ command: action, id: id });
    });
  </script>
</body>
</html>`;
  }

  private getErrorHtml(errorMessage: string): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    body {
      font-family: var(--vscode-font-family);
      color: var(--vscode-errorForeground, #f48771);
      padding: 16px;
      line-height: 1.4;
    }
    h3 { margin-bottom: 8px; }
    p { margin-bottom: 12px; font-size: 12px; color: var(--vscode-foreground); }
    button {
      padding: 6px 12px;
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      border-radius: 4px;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <h3>Dashboard Error</h3>
  <p>${escapeHtml(errorMessage)}</p>
  <button onclick="vscode.postMessage({ command: 'refresh' })">Retry</button>
  <script>
    const vscode = acquireVsCodeApi();
  </script>
</body>
</html>`;
  }
}

export async function showCheckpointReport(item: Checkpoint): Promise<void> {
  const report = [
    `# ACCOUNT MANAGER PRO Checkpoint: ${item.context.objective}`,
    "",
    `**ID:** \`${item.id}\`  `,
    `**Created:** ${new Date(item.createdAt).toLocaleString()} (${item.createdAt})  `,
    `**Workspace:** ${item.workspace.name}${item.workspace.uri ? ` (${item.workspace.uri})` : ""}  `,
    item.workspace.activeFile ? `**Active File:** \`${item.workspace.activeFile}\`  ` : "",
    "",
    "## Context & Summary",
    item.context.summary,
    "",
    "## Progress",
    `- **Completed:** ${item.progress.completed.join("; ") || "None recorded"}`,
    `- **Pending:** ${item.progress.pending.join("; ") || "None recorded"}`,
    `- **Next Action:** ${item.progress.nextAction}`,
    "",
    "---",
    "_Note: This checkpoint preserves local task and context state. It does not transfer Antigravity's private server-side conversation state._"
  ].filter(line => line !== undefined).join("\n");
  const document = await vscode.workspace.openTextDocument({ content: report, language: "markdown" });
  await vscode.window.showTextDocument(document, { preview: true });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return "…" + text.slice(-(maxLength - 1));
}
