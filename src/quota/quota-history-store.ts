import * as vscode from "vscode";
import { AccountQuotaSnapshot } from "./quota-types";

const HISTORY_KEY = "agam.quota.history.v1";
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export class QuotaHistoryStore {
  constructor(private readonly state: vscode.Memento) {}

  async save(snapshot: AccountQuotaSnapshot): Promise<void> {
    const history = this.state.get<AccountQuotaSnapshot[]>(HISTORY_KEY, []);
    const cutoff = Date.now() - RETENTION_MS;
    const next = [...history.filter(item => Date.parse(item.checkedAt) >= cutoff), snapshot];
    await this.state.update(HISTORY_KEY, next.slice(-5000));
  }

  async importSnapshots(items: AccountQuotaSnapshot[]): Promise<void> {
    const valid = items.filter(item =>
      item && typeof item.accountId === "string" &&
      typeof item.email === "string" && Number.isFinite(Date.parse(item.checkedAt)) &&
      Array.isArray(item.buckets) && item.buckets.length <= 100
    );
    const current = this.list();
    const known = new Set(current.map(item => item.accountId + "|" + item.checkedAt));
    const merged = [...current, ...valid.filter(item => !known.has(item.accountId + "|" + item.checkedAt))];
    const cutoff = Date.now() - RETENTION_MS;
    await this.state.update(HISTORY_KEY, merged.filter(item => Date.parse(item.checkedAt) >= cutoff).slice(-5000));
  }

  list(): AccountQuotaSnapshot[] {
    const cutoff = Date.now() - RETENTION_MS;
    return this.state.get<AccountQuotaSnapshot[]>(HISTORY_KEY, []).filter(item => Date.parse(item.checkedAt) >= cutoff);
  }

  latestByAccount(): Map<string, AccountQuotaSnapshot> {
    const result = new Map<string, AccountQuotaSnapshot>();
    for (const item of this.list()) {
      const current = result.get(item.accountId);
      if (!current || Date.parse(item.checkedAt) > Date.parse(current.checkedAt)) result.set(item.accountId, item);
    }
    return result;
  }

  toCsv(): string {
    const rows = ["account_id,email,checked_at,family,window,remaining_percent,reset_at,source"];
    for (const snapshot of this.list()) for (const bucket of snapshot.buckets) {
      rows.push([
        snapshot.accountId, snapshot.email, snapshot.checkedAt, bucket.family, bucket.window,
        bucket.remainingPercent ?? "", bucket.resetAt ?? "", bucket.source
      ].map(value => '"' + String(value).replace(/"/g, '""') + '"').join(","));
    }
    return rows.join("\r\n");
  }
}
