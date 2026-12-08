import { AccountQuotaSnapshot } from "../quota/quota-types";
import { ProAccount } from "../accounts/native-account-vault";

export interface RotationRecommendation {
  account: ProAccount;
  remainingPercent: number;
  bucketLabel: string;
  resetAt?: string;
  reason: string;
}

export function recommendNextAccount(
  accounts: ProAccount[],
  snapshots: Map<string, AccountQuotaSnapshot>,
  activeAccountId: string,
  familyFilter?: string
): RotationRecommendation | undefined {
  const now = Date.now();
  const candidates = accounts.flatMap(account => {
    if (account.id === activeAccountId || !account.credentialStored || account.status !== "ready") return [];
    const snapshot = snapshots.get(account.id);
    if (!snapshot || now - Date.parse(snapshot.checkedAt) > 24 * 60 * 60 * 1000) return [];
    const buckets = snapshot.buckets.filter(bucket =>
      bucket.remainingPercent !== undefined &&
      (bucket.window === "five-hour" || bucket.window === "weekly") && (!bucket.resetAt || Date.parse(bucket.resetAt) > now || bucket.remainingPercent === 100) &&
      (!familyFilter || bucket.family.toLowerCase().includes(familyFilter.toLowerCase()))
    );
    if (!buckets.length) return [];
    const available = Math.min(...buckets.map(bucket => bucket.remainingPercent!));
    if (available <= 0) return [];
    const limiting = buckets.sort((a, b) => a.remainingPercent! - b.remainingPercent!)[0];
    return [{ account, remainingPercent: available, bucketLabel: limiting.label, resetAt: limiting.resetAt }];
  });
  candidates.sort((a, b) => Number(b.account.pinned) - Number(a.account.pinned) || b.remainingPercent - a.remainingPercent || a.account.email.localeCompare(b.account.email));
  const best = candidates[0];
  return best ? { ...best, reason: "Best fresh, locally recorded quota snapshot among saved accounts." } : undefined;
}
