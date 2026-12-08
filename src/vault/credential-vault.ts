import * as vscode from "vscode";
import { ManagedAccount, StoredGoogleCredential } from "../accounts/types";
import { SecureAccountStore } from "../accounts/secure-account-store";

/** Extension-owned vault facade. Secrets stay in this extension's SecretStorage. */
export class CredentialVault {
  private readonly store: SecureAccountStore;

  constructor(context: vscode.ExtensionContext) {
    this.store = new SecureAccountStore(context.globalState, context.secrets);
  }

  listAccounts(): Promise<ManagedAccount[]> {
    return this.store.list();
  }

  getCredential(accountId: string): Promise<StoredGoogleCredential | undefined> {
    return this.store.getCredential(accountId);
  }

  removeAccount(accountId: string): Promise<void> {
    return this.store.remove(accountId);
  }

  /** Used by authenticated, explicit import flows only. */
  saveCredential(
    details: Pick<ManagedAccount, "email" | "displayName">,
    credential: StoredGoogleCredential
  ): Promise<ManagedAccount> {
    return this.store.add(details, credential);
  }
}
