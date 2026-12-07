import * as vscode from "vscode";
import { SecureAccountStore } from "./secure-account-store";
import { ManagedAccount, StoredGoogleCredential } from "./types";

interface AntigravityTokenInfo {
  accessToken?: string;
  refreshToken?: string;
  expiryDateSeconds?: number;
  tokenType?: string;
  isGcpTos?: boolean;
}

interface AntigravityUnifiedStateSync {
  OAuthPreferences?: {
    getOAuthTokenInfo?: () => Promise<AntigravityTokenInfo | undefined>;
  };
}

interface GoogleProfile {
  id?: string;
  email?: string;
  name?: string;
}

function getAntigravityApi(): AntigravityUnifiedStateSync | undefined {
  return (vscode as unknown as { antigravityUnifiedStateSync?: AntigravityUnifiedStateSync })
    .antigravityUnifiedStateSync;
}

export interface ImportedAccountResult {
  account: ManagedAccount;
  alreadyConnected: boolean;
}

/**
 * Imports the account already authenticated in Antigravity.
 * This is deliberately read-only: it does not mutate Antigravity's session.
 */
export async function importActiveAntigravityAccount(
  store: SecureAccountStore
): Promise<ImportedAccountResult> {
  const api = getAntigravityApi();
  const getToken = api?.OAuthPreferences?.getOAuthTokenInfo;
  if (typeof getToken !== "function") {
    throw new Error(
      "This Antigravity build does not expose the account-token interface required by CONTINUITY."
    );
  }

  const token = await getToken.call(api?.OAuthPreferences);
  if (!token?.accessToken) {
    throw new Error("Sign in to your Google account inside Antigravity first.");
  }
  if (token.isGcpTos) {
    throw new Error("Managed Google Cloud/Terms-of-Service accounts are not supported by this integration.");
  }

  const response = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${token.accessToken}` },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) {
    throw new Error(response.status === 401
      ? "Antigravity's Google session has expired. Sign in again inside Antigravity."
      : `Google identity lookup failed (HTTP ${response.status}).`);
  }

  const profile = await response.json() as GoogleProfile;
  if (!profile.id || !profile.email) {
    throw new Error("Google did not return a verifiable account identity.");
  }

  const existing = (await store.list()).find(
    item => item.email.toLowerCase() === profile.email!.toLowerCase()
  );

  const credential: StoredGoogleCredential = {
    accessToken: token.accessToken,
    ...(token.refreshToken ? { refreshToken: token.refreshToken } : {}),
    expiresAt: Number.isFinite(token.expiryDateSeconds)
      ? token.expiryDateSeconds! * 1000
      : Date.now() + 5 * 60 * 1000,
    scopes: [],
    ...(Number.isFinite(token.expiryDateSeconds)
      ? { expiryDateSeconds: token.expiryDateSeconds }
      : {}),
    ...(token.tokenType ? { tokenType: token.tokenType } : {}),
    ...(token.isGcpTos !== undefined ? { isGcpTos: token.isGcpTos } : {})
  };

  if (existing) {
    await store.updateCredential(existing.id, credential);
    await store.updateMetadata(existing.id, {
      displayName: profile.name || profile.email,
      status: "authorized"
    });
    const updated = (await store.list()).find(item => item.id === existing.id)!;
    return { account: updated, alreadyConnected: true };
  }

  const account = await store.add(
    { email: profile.email, displayName: profile.name || profile.email },
    credential
  );
  return { account, alreadyConnected: false };
}
