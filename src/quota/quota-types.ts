export type QuotaWindow = "five-hour" | "weekly" | "unknown";
export interface QuotaBucket {
  id: string;
  label: string;
  family: string;
  window: QuotaWindow;
  remainingPercent?: number;
  resetAt?: string;
  checkedAt: string;
  source: "agy-local-usage";
  confidence: "reported" | "unknown";
}
export interface AccountQuotaSnapshot {
  accountId: string;
  email: string;
  checkedAt: string;
  buckets: QuotaBucket[];
  source: "agy-local-usage";
}
