import { ProAccount, NativeAccountVault } from "../accounts/native-account-vault";
import { AccountQuotaSnapshot } from "../quota/quota-types";
import { QuotaHistoryStore } from "../quota/quota-history-store";

export interface ScanRow {
  account: ProAccount;
  credentialValid: boolean;
  quotaSnapshot?: AccountQuotaSnapshot;
  quotaStale: boolean;
}

/** Sequential local scan only: never swaps accounts or sends quota requests for inactive identities. */
export class SequentialAccountScanner {
  constructor(private readonly vault: NativeAccountVault, private readonly history: QuotaHistoryStore) {}

  async scan(onProgress?: (completed: number, total: number) => void): Promise<ScanRow[]> {
    const accounts = await this.vault.list();
    const snapshots = this.history.latestByAccount();
    const rows: ScanRow[] = [];
    for (let i = 0; i < accounts.length; i++) {
      const account = accounts[i];
      const raw = await this.vault.getCredential(account.id);
      const snapshot = snapshots.get(account.id);
      rows.push({
        account,
        credentialValid: Boolean(raw),
        ...(snapshot ? { quotaSnapshot: snapshot } : {}),
        quotaStale: !snapshot || Date.now() - Date.parse(snapshot.checkedAt) > 24 * 60 * 60 * 1000
      });
      onProgress?.(i + 1, accounts.length);
      if (i < accounts.length - 1) await new Promise(resolve => setTimeout(resolve, 3000 + Math.floor(Math.random() * 5001)));
    }
    return rows;
  }
}
