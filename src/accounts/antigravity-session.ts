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
    getOAuthTokenInfo?: () => Promise<AntigravityTokenInfo | undefined> | AntigravityTokenInfo | undefined;
  };
  UserStatus?: {
    getUserStatus?: () => Promise<string | undefined> | string | undefined;
  };
}

interface GoogleProfile {
  id?: string;
  email?: string;
  name?: string;
}

export interface AntigravityAuthDiagnostics {
  bridgeAvailable: boolean;
  oauthPreferencesAvailable: boolean;
  tokenReaderAvailable: boolean;
  userStatusReaderAvailable: boolean;
  tokenAvailable: boolean;
  tokenExpired: boolean;
  message: string;
}

function getAntigravityApi(): AntigravityUnifiedStateSync | undefined {
  return (vscode as unknown as { antigravityUnifiedStateSync?: AntigravityUnifiedStateSync })
    .antigravityUnifiedStateSync;
}

async function readActiveToken(): Promise<AntigravityTokenInfo | undefined> {
  const api = getAntigravityApi();
  const preferences = api?.OAuthPreferences;
  const getToken = preferences?.getOAuthTokenInfo;
  if (typeof getToken !== "function") return undefined;
  return await getToken.call(preferences);
}

/** Credential-free capability check. Never returns or logs token contents. */
export async function diagnoseAntigravityAccountAccess(): Promise<AntigravityAuthDiagnostics> {
  const api = getAntigravityApi();
  const preferences = api?.OAuthPreferences;
  const tokenReaderAvailable = typeof preferences?.getOAuthTokenInfo === "function";
  const userStatusReaderAvailable = typeof api?.UserStatus?.getUserStatus === "function";
  let token: AntigravityTokenInfo | undefined;
  if (tokenReaderAvailable) {
    try {
      token = await readActiveToken();
    } catch {
      return {
        bridgeAvailable: true,
        oauthPreferencesAvailable: true,
        tokenReaderAvailable,
        userStatusReaderAvailable,
        tokenAvailable: false,
        tokenExpired: false,
        message: "Antigravity exposes its account bridge, but reading the active session failed. Reload Antigravity and try again."
      };
    }
  }
  const tokenAvailable = typeof token?.accessToken === "string" && token.accessToken.length > 0;
  const tokenExpired = Number.isFinite(token?.expiryDateSeconds)
    ? token!.expiryDateSeconds! * 1000 <= Date.now()
    : false;

  let message: string;
  if (!api) message = "The Antigravity account bridge is not exposed to this extension host. Account import from the active IDE session is unavailable on this build.";
  else if (!tokenReaderAvailable) message = "Antigravity's account bridge exists, but its OAuth token reader is unavailable. This build is not compatible with active-session import.";
  else if (!tokenAvailable) message = "No active Google OAuth token was returned. Sign in to Antigravity first, then retry.";
  else if (tokenExpired) message = "The active Antigravity token is expired. Sign in again inside Antigravity.";
  else message = "Antigravity's active account token is available. CONTINUITY can attempt verified Google identity lookup.";

  return {
    bridgeAvailable: !!api,
    oauthPreferencesAvailable: !!preferences,
    tokenReaderAvailable,
    userStatusReaderAvailable,
    tokenAvailable,
    tokenExpired,
    message
  };
}

async function fetchGoogleProfile(accessToken: string): Promise<GoogleProfile> {
  let response: Response;
  try {
    response = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw new Error("Could not reach Google's identity service. Check your internet connection and retry.");
  }
  if (!response.ok) {
    if (response.status === 401) throw new Error("Antigravity's Google session has expired. Sign in again inside Antigravity.");
    if (response.status === 403) throw new Error("Google denied identity lookup. The Antigravity session may not include the required identity scope.");
    throw new Error(`Google identity lookup failed (HTTP ${response.status}).`);
  }
  const profile = await response.json() as GoogleProfile;
  if (!profile.id || !profile.email) throw new Error("Google did not return a verifiable account identity.");
  return profile;
}

function toStoredCredential(token: AntigravityTokenInfo): StoredGoogleCredential {
  const expiryDateSeconds = Number.isFinite(token.expiryDateSeconds)
    ? token.expiryDateSeconds!
    : Math.floor(Date.now() / 1000) + 300;
  return {
    accessToken: token.accessToken!,
    ...(token.refreshToken ? { refreshToken: token.refreshToken } : {}),
    expiresAt: expiryDateSeconds * 1000,
    scopes: [],
    ...(Number.isFinite(token.expiryDateSeconds) ? { expiryDateSeconds } : {}),
    ...(token.tokenType ? { tokenType: token.tokenType } : {}),
    ...(token.isGcpTos !== undefined ? { isGcpTos: token.isGcpTos } : {})
  };
}

async function saveVerifiedGoogleAccount(
  store: SecureAccountStore,
  profile: GoogleProfile,
  credential: StoredGoogleCredential
): Promise<ImportedAccountResult> {
  const email = profile.email!.trim().toLowerCase();
  const existing = (await store.list()).find(item => item.email.toLowerCase() === email);
  if (existing) {
    await store.updateCredential(existing.id, credential);
    await store.updateMetadata(existing.id, {
      displayName: profile.name || email,
      status: "authorized"
    });
    const updated = (await store.list()).find(item => item.id === existing.id)!;
    return { account: updated, alreadyConnected: true };
  }
  const account = await store.add(
    { email, displayName: profile.name || email },
    credential
  );
  return { account, alreadyConnected: false };
}

export interface ImportedAccountResult {
  account: ManagedAccount;
  alreadyConnected: boolean;
}

/** Imports the account currently authenticated in Antigravity, without mutating it. */
export async function importActiveAntigravityAccount(
  store: SecureAccountStore
): Promise<ImportedAccountResult> {
  const diagnostics = await diagnoseAntigravityAccountAccess();
  if (!diagnostics.tokenAvailable) throw new Error(diagnostics.message);
  if (diagnostics.tokenExpired) throw new Error(diagnostics.message);

  const token = await readActiveToken();
  if (!token?.accessToken) throw new Error("Antigravity returned an empty account token. Sign in again and retry.");
  if (token.isGcpTos) throw new Error("Managed Google Cloud/Terms-of-Service accounts are not supported by this personal-account integration.");

  const profile = await fetchGoogleProfile(token.accessToken);
  return saveVerifiedGoogleAccount(store, profile, toStoredCredential(token));
}

/** Saves a separately authorized Google account after verifying its identity. */
export async function saveAuthorizedGoogleAccount(
  store: SecureAccountStore,
  credential: StoredGoogleCredential
): Promise<ImportedAccountResult> {
  const profile = await fetchGoogleProfile(credential.accessToken);
  return saveVerifiedGoogleAccount(store, profile, credential);
}
