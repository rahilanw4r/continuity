export type AccountProvider = "google";

export interface ManagedAccount {
  id: string;
  provider: AccountProvider;
  email: string;
  displayName?: string;
  addedAt: string;
  lastUsedAt?: string;
  status: "authorized" | "reauthorization-required" | "disabled";
}

export interface StoredGoogleCredential {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scopes: string[];
  /** Original Antigravity token metadata, kept only in SecretStorage. */
  expiryDateSeconds?: number;
  tokenType?: string;
  isGcpTos?: boolean;
}

export type QuotaState =
  | { status: "unknown"; checkedAt?: string }
  | { status: "available"; checkedAt: string; remaining?: number; resetsAt?: string }
  | { status: "exhausted"; checkedAt: string; resetsAt?: string }
  | { status: "unavailable"; checkedAt: string; reason: string };
