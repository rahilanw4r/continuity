import * as vscode from "vscode";
import { NativeAccountVault } from "../accounts/native-account-vault";
import { QuotaHistoryStore } from "../quota/quota-history-store";

export class ProDashboardProvider implements vscode.WebviewViewProvider {
  static readonly viewType = "continuity.accounts";
  private view?: vscode.WebviewView;

  constructor(
    private readonly vault: NativeAccountVault,
    private readonly history: QuotaHistoryStore,
    private readonly extensionUri: vscode.Uri
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [this.extensionUri] };
    view.onDidDispose(() => { this.view = undefined; });
    view.onDidChangeVisibility(() => { if (view.visible) void this.refresh(); });
    view.webview.onDidReceiveMessage(async (message: { command?: string; id?: string }) => {
      const commands: Record<string, string> = {
        capture: "continuity.captureNativeAccount",
        switch: "continuity.switchNativeAccount",
        scan: "continuity.scanAccounts",
        refreshQuota: "continuity.refreshQuota",
        matrix: "continuity.showQuotaMatrix",
        backup: "continuity.exportFullBackup",
        manage: "continuity.manageNativeAccounts"
      };
      if (message.command === "refresh") { await this.refresh(); return; }
      const command = message.command ? commands[message.command] : undefined;
      if (command) await vscode.commands.executeCommand(command, message.id);
    });
    void this.refresh();
  }

  async refresh(): Promise<void> {
    if (!this.view) return;
    const accounts = await this.vault.list();
    const snapshots = this.history.latestByAccount();
    const cards = accounts.map(account => {
      const snapshot = snapshots.get(account.id);
      const buckets = snapshot?.buckets ?? [];
      const percent = buckets.filter(b => b.remainingPercent !== undefined).map(b => b.remainingPercent!);
      const lowest = percent.length ? Math.min(...percent) : undefined;
      const age = snapshot ? Math.max(0, Math.round((Date.now() - Date.parse(snapshot.checkedAt)) / 60000)) : undefined;
      const bar = lowest === undefined ? "" : `<div class="meter"><span style="width:${Math.max(0,Math.min(100,lowest))}%"></span></div>`;
      const usage = lowest === undefined
        ? '<div class="muted">Quota not yet recorded</div>'
        : `<div class="quota-line"><strong>${lowest.toFixed(1)}%</strong><span>lowest remaining · ${age}m ago</span></div>${bar}`;
      return `<article class="account">
        <div class="account-top"><div><div class="email">${escapeHtml(account.label || account.email)}</div><div class="muted">${escapeHtml(account.email)}</div></div><span class="state ${account.credentialStored ? "ready" : "missing"}">${account.credentialStored ? "READY" : "MISSING"}</span></div>
        <div class="meta"><span>${escapeHtml(account.group)}</span><span>${account.pinned ? "Pinned" : ""}</span></div>
        ${usage}
        <div class="actions"><button data-action="switch" data-id="${escapeHtml(account.id)}">Switch</button><button class="quiet" data-action="manage" data-id="${escapeHtml(account.id)}">Manage</button></div>
      </article>`;
    }).join("");
    const last = [...snapshots.values()].sort((a,b) => Date.parse(b.checkedAt)-Date.parse(a.checkedAt))[0];
    this.view.webview.html = this.html(cards, accounts.length, last?.checkedAt);
  }

  private html(cards: string, count: number, lastRefresh?: string): string {
    const nonce = getNonce();
    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
:root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;padding:14px;font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);color:var(--vscode-foreground);background:var(--vscode-sideBar-background)}
.header{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.brand{font-size:13px;font-weight:700;letter-spacing:.02em}.sub{font-size:11px;color:var(--vscode-descriptionForeground);margin-top:3px}
.toolbar{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:12px 0}button{border:1px solid var(--vscode-button-border,var(--vscode-panel-border));border-radius:5px;padding:7px 9px;background:var(--vscode-button-background);color:var(--vscode-button-foreground);font:inherit;font-size:11px;cursor:pointer}button:hover{filter:brightness(1.08)}button.quiet{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}
.section{font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--vscode-descriptionForeground);margin:16px 0 8px;display:flex;justify-content:space-between}
.account{border:1px solid var(--vscode-panel-border);border-radius:7px;padding:10px;margin:7px 0;background:var(--vscode-editorWidget-background)}.account-top{display:flex;justify-content:space-between;gap:8px}.email{font-size:12px;font-weight:650;overflow-wrap:anywhere}.muted{font-size:10px;color:var(--vscode-descriptionForeground);margin-top:3px}.state{font-size:9px;font-weight:700;letter-spacing:.06em}.ready{color:var(--vscode-testing-iconPassed)}.missing{color:var(--vscode-errorForeground)}
.meta{display:flex;gap:8px;font-size:10px;color:var(--vscode-descriptionForeground);margin:9px 0}.quota-line{display:flex;justify-content:space-between;align-items:center;font-size:10px;margin-top:8px}.quota-line span{color:var(--vscode-descriptionForeground)}.meter{height:5px;border-radius:8px;background:var(--vscode-progressBar-background);overflow:hidden;margin-top:5px}.meter span{display:block;height:100%;background:var(--vscode-testing-iconPassed);border-radius:8px}.actions{display:flex;gap:6px;margin-top:10px}.actions button{flex:1}.empty{border:1px dashed var(--vscode-panel-border);padding:18px 12px;border-radius:7px;text-align:center;color:var(--vscode-descriptionForeground);font-size:11px}.footer{margin-top:16px;border-top:1px solid var(--vscode-panel-border);padding-top:9px;font-size:10px;color:var(--vscode-descriptionForeground);line-height:1.5}
</style></head><body>
<div class="header"><div><div class="brand">ACCOUNT MANAGER PRO</div><div class="sub">Local account vault · ${count} saved</div></div><button class="quiet" data-action="refresh" title="Refresh">↻</button></div>
<div class="toolbar"><button data-action="capture">＋ Capture current</button><button class="quiet" data-action="refreshQuota">Refresh quota</button><button class="quiet" data-action="scan">Scan accounts</button><button class="quiet" data-action="matrix">Quota matrix</button><button class="quiet" data-action="backup">Encrypted backup</button><button class="quiet" data-action="manage">Manage accounts</button></div>
<div class="section"><span>Saved accounts</span><span>${count}</span></div>
${cards || '<div class="empty">No native credentials saved yet.<br><br>Sign in through the official Antigravity sign-in flow, then capture the active account.</div>'}
<div class="footer">Quota is read from the active local Antigravity usage command. Other accounts show their last saved snapshot; missing or stale data is never treated as zero. Switching reloads the editor and does not migrate server-side conversations.<br>Last quota refresh: ${lastRefresh ? new Date(lastRefresh).toLocaleString() : "Never"}</div>
<script nonce="${nonce}">const vscode=acquireVsCodeApi();document.addEventListener("click",e=>{const el=e.target.closest("[data-action]");if(el)vscode.postMessage({command:el.dataset.action,id:el.dataset.id})});</script>
</body></html>`;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}
function getNonce(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let value = "";
  for (let i = 0; i < 32; i++) value += chars.charAt(Math.floor(Math.random() * chars.length));
  return value;
}
