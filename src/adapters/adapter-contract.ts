export type EditorId = "antigravity" | "vscode" | "cursor" | "unknown";

export interface AdapterCapabilities {
  editor: EditorId;
  detected: boolean;
  canStoreExtensionSecrets: boolean;
  canReadActiveIdentity: boolean;
  canEnumerateAccounts: boolean;
  canSwitchSession: boolean;
  reason: string;
}

/**
 * A capability declaration, not proof of private API access.
 * Adapters must remain read-only until a documented or explicitly verified
 * integration exists for the exact editor build.
 */
export interface EditorAdapter {
  readonly id: EditorId;
  detect(): AdapterCapabilities;
}

export interface VerifiedSessionAdapter extends EditorAdapter {
  readActiveIdentity(): Promise<{ subject: string; email?: string } | undefined>;
  switchSession(accountId: string): Promise<void>;
  verifySession(accountId: string): Promise<boolean>;
}
