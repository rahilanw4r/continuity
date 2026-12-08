import * as vscode from "vscode";
import { NativeAccountVault, extractCredentialEmail } from "../accounts/native-account-vault";
import { NativeKeyring } from "../adapters/native-keyring";
import { AntigravitySessionSwitcher } from "../adapters/session-switcher";
import { UsageProvider } from "../quota/usage-provider";
import { QuotaHistoryStore } from "../quota/quota-history-store";
import { recommendNextAccount } from "../rotation/rotation-engine";
import { SequentialAccountScanner } from "../rotation/sequential-scanner";
import { EncryptedBackup } from "../security/encrypted-backup";
import { ProDashboardProvider } from "../ui/pro-dashboard";

export function registerProCommands(
  context: vscode.ExtensionContext,
  vault: NativeAccountVault,
  keyring: NativeKeyring,
  history: QuotaHistoryStore,
  dashboard: ProDashboardProvider,
  output: vscode.OutputChannel
): { statusBar: vscode.StatusBarItem; refreshActiveQuota: (quiet?: boolean) => Promise<void>; dispose: () => void } {
  const switcher = new AntigravitySessionSwitcher(context, keyring, vault);
  const usage = new UsageProvider();
  const backup = new EncryptedBackup();
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 90);
  statusBar.command = "continuity.showQuotaMatrix";
  statusBar.text = "$(account) Account Manager";
  statusBar.tooltip = "Open Account Manager Pro quota matrix";
  statusBar.show();
  context.subscriptions.push(statusBar);

  const refreshActiveQuota = async (quiet = false): Promise<void> => {
    try {
      const raw = await keyring.read();
      const email = extractCredentialEmail(raw);
      if (!email) throw new Error("Active native credential has no verifiable Google identity.");
      const account = (await vault.list()).find(item => item.email === email) ?? await vault.capture(raw);
      const proxySettings = vscode.workspace.getConfiguration("continuity.proxy");
      const proxyMode = proxySettings.get<string>("mode", "system");
      const proxyUrl = proxySettings.get<string>("url", "").trim();
      if (proxyMode === "custom" && (!proxyUrl || !/^https?:\/\//i.test(proxyUrl))) {
        throw new Error("Custom proxy mode requires a valid HTTP(S) proxy URL in Account Manager Pro settings.");
      }
      const snapshot = await usage.readActiveAccountUsage(account.id, email, { mode: proxyMode, url: proxyUrl || undefined });
      await history.save(snapshot);
      const values = snapshot.buckets.filter(bucket => bucket.remainingPercent !== undefined).map(bucket => bucket.remainingPercent!);
      const lowest = values.length ? Math.min(...values) : undefined;
      statusBar.text = lowest === undefined ? "$(account) Usage unknown" : "$(account) " + lowest.toFixed(0) + "%";
      statusBar.tooltip = "Active: " + email + "\nQuota source: local agy usage command\nLast checked: " + snapshot.checkedAt;
      await dashboard.refresh();
      if (!quiet) void vscode.window.showInformationMessage("Quota snapshot refreshed for " + email + ".");
    } catch (error) {
      statusBar.text = "$(account) Usage unavailable";
      statusBar.tooltip = error instanceof Error ? error.message : "Usage unavailable";
      if (!quiet) void vscode.window.showWarningMessage(statusBar.tooltip);
      output.appendLine("Quota refresh unavailable: " + statusBar.tooltip);
    }
  };

  const commands: vscode.Disposable[] = [];
  commands.push(vscode.commands.registerCommand("continuity.addGoogleAccount", async () => {
    try {
      const raw = await keyring.read();
      const email = extractCredentialEmail(raw);
      if (!email) throw new Error("No verifiable Google identity is signed in. Sign in through Antigravity's official sign-in screen first.");
      const existing = (await vault.list()).find(item => item.email === email);
      if (existing) {
        void vscode.window.showInformationMessage(email + " is already saved. To add another account, keep this one saved, switch/sign out through Antigravity's official account UI, sign in with the other Google account, then select Add Google Account again.");
        return;
      }
      const account = await vault.capture(raw, email.split("@")[0], "Personal");
      await dashboard.refresh();
      void vscode.window.showInformationMessage("Google account added: " + account.email);
    } catch (error) { void vscode.window.showErrorMessage(error instanceof Error ? error.message : "Could not add Google account."); }
  }));

  commands.push(vscode.commands.registerCommand("continuity.captureNativeAccount", async () => {
    try {
      const raw = await keyring.read();
      const email = extractCredentialEmail(raw);
      if (!email) throw new Error("The current native credential does not expose a verifiable email.");
      const label = await vscode.window.showInputBox({ prompt: "Account label", value: email.split("@")[0], ignoreFocusOut: true });
      if (label === undefined) return;
      const group = await vscode.window.showInputBox({ prompt: "Group (e.g. Work, Personal)", value: "Personal", ignoreFocusOut: true });
      if (group === undefined) return;
      const account = await vault.capture(raw, label, group);
      await dashboard.refresh();
      void vscode.window.showInformationMessage("Saved native Antigravity credential for " + account.email + ".");
    } catch (error) { void vscode.window.showErrorMessage(error instanceof Error ? error.message : "Capture failed."); }
  }));

  commands.push(vscode.commands.registerCommand("continuity.switchNativeAccount", async (id?: string) => {
    const accounts = await vault.list();
    if (!accounts.length) { void vscode.window.showInformationMessage("Capture an account before switching."); return; }
    let target = accounts.find(item => item.id === id);
    if (!target) {
      const snapshots = history.latestByAccount();
      const boundFolder = vscode.workspace.workspaceFolders?.[0];
      const boundId = boundFolder ? context.workspaceState.get<string>("agam.workspace.binding." + boundFolder.uri.toString()) : undefined;
      const score = (id: string) => {
        const snapshot = snapshots.get(id);
        const values = snapshot?.buckets.filter(bucket => bucket.remainingPercent !== undefined).map(bucket => bucket.remainingPercent!) ?? [];
        return values.length ? Math.min(...values) : -1;
      };
      const sorted = [...accounts].sort((a,b) =>
        Number(b.id === boundId) - Number(a.id === boundId) ||
        Number(b.pinned) - Number(a.pinned) ||
        score(b.id) - score(a.id) ||
        a.email.localeCompare(b.email)
      );
      const selected = await vscode.window.showQuickPick(sorted.map(item => ({
        label: (item.pinned ? "$(pin) " : "") + item.label,
        description: item.email + " · " + item.group + (item.id === boundId ? " · Workspace default" : ""),
        detail: score(item.id) >= 0 ? "Cached quota: " + score(item.id).toFixed(1) + "%" : "Quota unknown",
        account: item
      })), { placeHolder: "Choose the account to activate (workspace binding and quota first)" });
      target = selected?.account;
    }
    if (!target) return;
    try { await switcher.switchTo(target, true); }
    catch (error) { void vscode.window.showErrorMessage(error instanceof Error ? error.message : "Switch failed."); }
  }));

  commands.push(vscode.commands.registerCommand("continuity.restorePreviousNativeAccount", async () => {
    const email = context.globalState.get<string>("agam.previousAccountEmail");
    if (!email) { void vscode.window.showInformationMessage("No previous account has been recorded yet."); return; }
    const previous = (await vault.list()).find(item => item.email === email);
    if (!previous) { void vscode.window.showWarningMessage("The previous account is no longer in the vault: " + email); return; }
    await switcher.switchTo(previous, true);
  }));

  commands.push(vscode.commands.registerCommand("continuity.manageNativeAccounts", async (id?: string) => {
    const accounts = await vault.list();
    if (!accounts.length) { await vscode.commands.executeCommand("continuity.captureNativeAccount"); return; }
    let account = accounts.find(item => item.id === id);
    if (!account) {
      const selected = await vscode.window.showQuickPick(accounts.map(item => ({
        label: (item.pinned ? "$(pin) " : "") + item.label,
        description: item.email + " · " + item.group,
        account: item
      })), { placeHolder: "Select account to manage" });
      account = selected?.account;
    }
    if (!account) return;
    const action = await vscode.window.showQuickPick([
      "Switch account", "Rename label", "Change group", account.pinned ? "Unpin account" : "Pin account", "Remove account"
    ], { placeHolder: account.email });
    if (!action) return;
    if (action === "Switch account") await vscode.commands.executeCommand("continuity.switchNativeAccount", account.id);
    if (action === "Rename label") {
      const label = await vscode.window.showInputBox({ prompt: "New account label", value: account.label });
      if (label?.trim()) await vault.update(account.id, { label: label.trim() });
    }
    if (action === "Change group") {
      const group = await vscode.window.showInputBox({ prompt: "New group", value: account.group });
      if (group?.trim()) await vault.update(account.id, { group: group.trim() });
    }
    if (action === "Pin account" || action === "Unpin account") await vault.update(account.id, { pinned: !account.pinned });
    if (action === "Remove account") {
      const active = extractCredentialEmail(await keyring.read().catch(() => ""));
      if (active === account.email) { void vscode.window.showWarningMessage("Switch to another account before removing the active credential."); return; }
      const confirm = await vscode.window.showWarningMessage("Remove " + account.email + " and its saved native credential?", { modal: true }, "Remove");
      if (confirm === "Remove") await vault.remove(account.id);
    }
    await dashboard.refresh();
  }));

  commands.push(vscode.commands.registerCommand("continuity.refreshQuota", () => refreshActiveQuota(false)));
  commands.push(vscode.commands.registerCommand("continuity.showQuotaMatrix", async () => {
    const accounts = await vault.list();
    const snapshots = history.latestByAccount();
    const lines = ["# Account Manager Pro — Quota Matrix", "", "| Account | Model family | Window | Remaining | Reset | Checked |", "|---|---|---|---:|---|---|"];
    for (const account of accounts) {
      const snapshot = snapshots.get(account.id);
      if (!snapshot?.buckets.length) {
        lines.push("| " + account.email + " | — | — | Unknown | — | Never |");
        continue;
      }
      for (const bucket of snapshot.buckets) {
        lines.push("| " + account.email + " | " + bucket.family + " | " + bucket.window + " | " +
          (bucket.remainingPercent === undefined ? "Unknown" : bucket.remainingPercent + "%") + " | " +
          (bucket.resetAt ?? "Unknown") + " | " + snapshot.checkedAt + " |");
      }
    }
    const doc = await vscode.workspace.openTextDocument({ content: lines.join("\n"), language: "markdown" });
    await vscode.window.showTextDocument(doc, { preview: true });
  }));

  commands.push(vscode.commands.registerCommand("continuity.scanAccounts", async () => {
    const scanner = new SequentialAccountScanner(vault, history);
    const rows = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Scanning saved accounts", cancellable: false }, async progress =>
      scanner.scan((done, total) => progress.report({ message: done + "/" + total, increment: total ? 100 / total : 100 }))
    );
    const lines = ["# Local Account Scan", "", "| Account | Credential | Quota snapshot |", "|---|---|---|"];
    for (const row of rows) lines.push("| " + row.account.email + " | " + (row.credentialValid ? "Stored" : "Missing") + " | " +
      (row.quotaSnapshot ? (row.quotaStale ? "Stale" : "Cached") + " (" + row.quotaSnapshot.checkedAt + ")" : "Unknown") + " |");
    const doc = await vscode.workspace.openTextDocument({ content: lines.join("\n"), language: "markdown" });
    await vscode.window.showTextDocument(doc, { preview: true });
  }));

  commands.push(vscode.commands.registerCommand("continuity.exportQuotaCsv", async () => {
    const uri = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file("account-manager-quota-history.csv"), filters: { CSV: ["csv"] } });
    if (!uri) return;
    await vscode.workspace.fs.writeFile(uri, Buffer.from(history.toCsv(), "utf8"));
    void vscode.window.showInformationMessage("Seven-day quota history exported.");
  }));

  commands.push(vscode.commands.registerCommand("continuity.exportFullBackup", async () => {
    const password = await vscode.window.showInputBox({ prompt: "Backup password (minimum 12 characters)", password: true, ignoreFocusOut: true });
    if (!password) return;
    const uri = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file("account-manager-pro.agam"), filters: { "Encrypted backup": ["agam"] } });
    if (!uri) return;
    const accounts = await vault.list();
    const payload = {
      schema: "agam-pro-native-vault", version: 1, createdAt: new Date().toISOString(),
      accounts: await Promise.all(accounts.map(async account => ({ metadata: account, credential: await vault.getCredential(account.id) }))),
      quotaHistory: history.list()
    };
    const serialized = await backup.encrypt(payload, password);
    await vscode.workspace.fs.writeFile(uri, Buffer.from(serialized, "utf8"));
    void vscode.window.showInformationMessage("Encrypted account and quota backup saved locally.");
  }));

  commands.push(vscode.commands.registerCommand("continuity.importFullBackup", async () => {
    const uris = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { "Encrypted backup": ["agam"] } });
    if (!uris?.[0]) return;
    const password = await vscode.window.showInputBox({ prompt: "Backup password", password: true, ignoreFocusOut: true });
    if (!password) return;
    try {
      const bytes = await vscode.workspace.fs.readFile(uris[0]);
      const payload = await backup.decrypt(Buffer.from(bytes).toString("utf8"), password) as {
        schema?: string; version?: number; accounts?: Array<{ metadata?: { label?: string; group?: string }; credential?: string }>;
        quotaHistory?: import("../quota/quota-types").AccountQuotaSnapshot[];
      };
      if (payload.schema !== "agam-pro-native-vault" || payload.version !== 1 || !Array.isArray(payload.accounts) || payload.accounts.length > 100) {
        throw new Error("Unsupported or invalid backup schema.");
      }
      for (const row of payload.accounts) {
        if (!row.credential || !extractCredentialEmail(row.credential)) throw new Error("Backup contains an invalid native credential.");
      }
      const confirm = await vscode.window.showWarningMessage("Import " + payload.accounts.length + " encrypted account(s)? Existing accounts will be updated by matching email.", { modal: true }, "Import");
      if (confirm !== "Import") return;
      for (const row of payload.accounts) await vault.capture(row.credential!, row.metadata?.label, row.metadata?.group ?? "Imported");
      if (Array.isArray(payload.quotaHistory)) await history.importSnapshots(payload.quotaHistory);
      await dashboard.refresh();
      void vscode.window.showInformationMessage("Encrypted backup imported.");
    } catch (error) { void vscode.window.showErrorMessage(error instanceof Error ? error.message : "Import failed."); }
  }));

  commands.push(vscode.commands.registerCommand("continuity.bindWorkspaceAccount", async () => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) { void vscode.window.showWarningMessage("Open a workspace before binding an account."); return; }
    const accounts = await vault.list();
    const selected = await vscode.window.showQuickPick(accounts.map(item => ({ label: item.label, description: item.email, account: item })), { placeHolder: "Bind this workspace to an account" });
    if (!selected) return;
    await context.workspaceState.update("agam.workspace.binding." + folder.uri.toString(), selected.account.id);
    void vscode.window.showInformationMessage("Workspace bound to " + selected.account.email + ".");
  }));

  const rotationTick = async (): Promise<void> => {
    const config = vscode.workspace.getConfiguration("continuity");
    if (!config.get<boolean>("rotation.enabled", false)) return;
    await refreshActiveQuota(true);
    const raw = await keyring.read().catch(() => "");
    const email = extractCredentialEmail(raw);
    if (!email) return;
    const accounts = await vault.list();
    const active = accounts.find(item => item.email === email);
    if (!active) return;
    const snapshots = history.latestByAccount();
    const activeSnapshot = snapshots.get(active.id);
    const activeSnapshotFresh = Boolean(activeSnapshot && Date.now() - Date.parse(activeSnapshot.checkedAt) <= 10 * 60 * 1000);
    const activeExhausted = activeSnapshotFresh && activeSnapshot?.buckets.some(bucket =>
      bucket.remainingPercent === 0 && bucket.confidence === "reported" &&
      (!bucket.resetAt || Date.parse(bucket.resetAt) > Date.now())
    );
    if (!activeExhausted) return;
    const last = context.globalState.get<number>("agam.rotation.lastSwitchAt", 0);
    const cooldown = config.get<number>("rotation.cooldownMinutes", 30) * 60000;
    if (Date.now() - last < cooldown) return;
    const recommendation = recommendNextAccount(accounts, snapshots, active.id);
    if (!recommendation) return;
    const snoozeUntil = context.globalState.get<number>("agam.rotation.snoozeUntil", 0);
    if (Date.now() < snoozeUntil) return;
    const requireApproval = config.get<boolean>("rotation.requireApproval", true);
    const message = "Quota exhausted for " + email + ". Next available snapshot: " + recommendation.account.email + " (" + recommendation.remainingPercent + "%).";
    if (requireApproval) {
      const action = await vscode.window.showInformationMessage(message, "Switch account", "Later");
      if (action !== "Switch account") {
        if (action === "Later") await context.globalState.update("agam.rotation.snoozeUntil", Date.now() + 10 * 60 * 1000);
        return;
      }
    } else {
      output.appendLine("Auto-rotation explicitly enabled without per-switch approval; switching to " + recommendation.account.email);
    }
    await switcher.switchTo(recommendation.account, false);
    await context.globalState.update("agam.rotation.lastSwitchAt", Date.now());
  };

  const intervalSeconds = Math.max(60, vscode.workspace.getConfiguration("continuity").get<number>("quota.refreshIntervalSeconds", 300));
  const timer = setInterval(() => { void rotationTick().catch(error => output.appendLine("Rotation check failed: " + String(error))); }, intervalSeconds * 1000);
  commands.push({ dispose: () => clearInterval(timer) });
  context.subscriptions.push(...commands);

  return { statusBar, refreshActiveQuota, dispose: () => { for (const command of commands) command.dispose(); statusBar.dispose(); } };
}
