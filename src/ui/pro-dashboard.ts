import * as vscode from "vscode";
import { NativeAccountVault } from "../accounts/native-account-vault";
import { QuotaHistoryStore } from "../quota/quota-history-store";
import { translate } from "../localization";
import { randomBytes } from "node:crypto";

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
        capture: "continuity.addGoogleAccount",
        add: "continuity.addGoogleAccount",
        switch: "continuity.switchNativeAccount",
        scan: "continuity.scanAccounts",
        refreshQuota: "continuity.refreshQuota",
        matrix: "continuity.showQuotaMatrix",
        backup: "continuity.exportFullBackup",
        manage: "continuity.manageNativeAccounts",
        restorePrevious: "continuity.restorePreviousNativeAccount"
      };
      if (message.command === "refresh") { await this.refresh(); return; }
      const command = message.command ? commands[message.command] : undefined;
      if (command) await vscode.commands.executeCommand(command, message.id);
    });
    void this.refresh();
  }

  async refresh(): Promise<void> {
    if (!this.view) return;
    const accounts = (await this.vault.list()).sort((a,b) => Number(b.pinned)-Number(a.pinned) || a.label.localeCompare(b.label));
    const snapshots = this.history.latestByAccount();
    const locale = vscode.workspace.getConfiguration("continuity").get<string>("locale", "en");
    const theme = vscode.workspace.getConfiguration("continuity").get<string>("activeTheme", "system");
    const cards = accounts.map(account => {
      const snapshot = snapshots.get(account.id);
      const buckets = snapshot?.buckets ?? [];
      const percent = buckets.filter(b => b.remainingPercent !== undefined).map(b => b.remainingPercent!);
      const lowest = percent.length ? Math.min(...percent) : undefined;
      const age = snapshot ? Math.max(0, Math.round((Date.now() - Date.parse(snapshot.checkedAt)) / 60000)) : undefined;
      const bar = lowest === undefined ? "" : `<div class="meter"><span style="width:${Math.max(0,Math.min(100,lowest))}%"></span></div>`;
      const usage = lowest === undefined
        ? `<div class="muted">${escapeHtml(translate(locale, "noQuota"))}</div>`
        : `<div class="quota-line"><strong>${lowest.toFixed(1)}%</strong><span>lowest remaining · ${age}m ago</span></div>${bar}`;
      return `<article class="account">
        <div class="account-top"><div><div class="email">${escapeHtml(account.label || account.email)}</div><div class="muted">${escapeHtml(account.email)}</div></div><span class="state ${account.credentialStored ? "ready" : "missing"}">${escapeHtml(translate(locale, account.credentialStored ? "ready" : "missing"))}</span></div>
        <div class="meta"><span>${escapeHtml(account.group)}</span><span>${account.pinned ? "Pinned" : ""}</span></div>
        ${usage}
        <div class="actions"><button data-action="switch" data-id="${escapeHtml(account.id)}">Switch</button><button class="quiet" data-action="manage" data-id="${escapeHtml(account.id)}">Manage</button></div>
      </article>`;
    }).join("");
    const last = [...snapshots.values()].sort((a,b) => Date.parse(b.checkedAt)-Date.parse(a.checkedAt))[0];
    this.view.webview.html = this.html(cards, accounts.length, last?.checkedAt, locale, theme);
  }

  private html(cards: string, count: number, lastRefresh: string | undefined, locale: string, theme: string): string {
    const nonce = getNonce();
    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
:root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;padding:14px;font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);color:var(--vscode-foreground);background:var(--vscode-sideBar-background)}
.header{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.brand{font-size:13px;font-weight:700;letter-spacing:.02em}.sub{font-size:11px;color:var(--vscode-descriptionForeground);margin-top:3px}
.toolbar{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:12px 0}button{border:1px solid var(--vscode-button-border,var(--vscode-panel-border));border-radius:5px;padding:7px 9px;background:var(--vscode-button-background);color:var(--vscode-button-foreground);font:inherit;font-size:11px;cursor:pointer}button:hover{filter:brightness(1.08)}button.quiet{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}
.section{font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--vscode-descriptionForeground);margin:16px 0 8px;display:flex;justify-content:space-between}
.account{border:1px solid var(--vscode-panel-border);border-radius:7px;padding:10px;margin:7px 0;background:var(--vscode-editorWidget-background)}.account-top{display:flex;justify-content:space-between;gap:8px}.email{font-size:12px;font-weight:650;overflow-wrap:anywhere}.muted{font-size:10px;color:var(--vscode-descriptionForeground);margin-top:3px}.state{font-size:9px;font-weight:700;letter-spacing:.06em}.ready{color:var(--vscode-testing-iconPassed)}.missing{color:var(--vscode-errorForeground)}
.meta{display:flex;gap:8px;font-size:10px;color:var(--vscode-descriptionForeground);margin:9px 0}.quota-line{display:flex;justify-content:space-between;align-items:center;font-size:10px;margin-top:8px}.quota-line span{color:var(--vscode-descriptionForeground)}.meter{height:5px;border-radius:8px;background:var(--vscode-progressBar-background);overflow:hidden;margin-top:5px}.meter span{display:block;height:100%;background:var(--accent);border-radius:8px}body[data-theme="midnight"]{--accent:#8b9cff}body[data-theme="ocean"]{--accent:#2db8ad}body[data-theme="system"]{--accent:var(--vscode-focusBorder)}.actions{display:flex;gap:6px;margin-top:10px}.actions button{flex:1}.empty{border:1px dashed var(--vscode-panel-border);padding:18px 12px;border-radius:7px;text-align:center;color:var(--vscode-descriptionForeground);font-size:11px}.footer{margin-top:16px;border-top:1px solid var(--vscode-panel-border);padding-top:9px;font-size:10px;color:var(--vscode-descriptionForeground);line-height:1.5}
</style></head><body data-theme="${escapeHtml(theme)}">
<div class="header"><div><div class="brand">ACCOUNT MANAGER PRO</div><div class="sub">${escapeHtml(translate(locale, "subtitle", { count: String(count) }))}</div></div><button class="quiet" data-action="refresh" title="Refresh">↻</button></div>
<div class="toolbar"><button data-action="add">${escapeHtml(translate(locale, "capture"))}</button><button class="quiet" data-action="refreshQuota">${escapeHtml(translate(locale, "refreshQuota"))}</button><button class="quiet" data-action="scan">${escapeHtml(translate(locale, "scan"))}</button><button class="quiet" data-action="matrix">${escapeHtml(translate(locale, "matrix"))}</button><button class="quiet" data-action="backup">${escapeHtml(translate(locale, "backup"))}</button><button class="quiet" data-action="manage">${escapeHtml(translate(locale, "manage"))}</button><button class="quiet" data-action="restorePrevious">Restore previous</button></div>
<div class="section"><span>${escapeHtml(translate(locale, "saved"))}</span><span>${count}</span></div>
${cards || `<div class="empty">${escapeHtml(translate(locale, "empty"))}</div>`}
<div class="footer">${escapeHtml(translate(locale, "footer"))}<br>Last quota refresh: ${lastRefresh ? new Date(lastRefresh).toLocaleString() : escapeHtml(translate(locale, "never"))}</div>
<script nonce="${nonce}">const vscode=acquireVsCodeApi();document.addEventListener("click",e=>{const el=e.target.closest("[data-action]");if(el)vscode.postMessage({command:el.dataset.action,id:el.dataset.id})});</script>
</body></html>`;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}
function getNonce(): string {
  return randomBytes(24).toString("base64url");
}
