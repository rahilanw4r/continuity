import { ManagedAccount } from "./types";

export interface AntigravityAccountAdapter {
  /** False unless this IDE build has been explicitly detected as supported. */
  isCompatible(): Promise<boolean>;
  getActiveAccountId(): Promise<string | undefined>;
  switchTo(account: ManagedAccount): Promise<void>;
  /** Must verify the identity reported by the running Antigravity host. */
  verifyActiveAccount(expectedAccountId: string): Promise<boolean>;
}

export interface SwitchRequest {
  target: ManagedAccount;
  userApproved: boolean;
  createCheckpoint: () => Promise<void>;
}

export type SwitchResult =
  | { status: "switched"; previousAccountId?: string; activeAccountId: string }
  | { status: "cancelled" }
  | { status: "unsupported"; reason: string }
  | { status: "failed"; reason: string; rollbackSucceeded: boolean };

/**
 * Fail-closed switch orchestration. This does not implement Antigravity's
 * private auth/profile mutation; a separately tested adapter must do that.
 */
export class AccountSwitchCoordinator {
  constructor(private readonly adapter: AntigravityAccountAdapter) {}

  async switchAccount(request: SwitchRequest): Promise<SwitchResult> {
    if (!request.userApproved) return { status: "cancelled" };

    if (!(await this.adapter.isCompatible())) {
      return {
        status: "unsupported",
        reason: "This Antigravity build has no verified account-switch adapter."
      };
    }

    const previousAccountId = await this.adapter.getActiveAccountId();
    if (previousAccountId === request.target.id) {
      return { status: "switched", previousAccountId, activeAccountId: request.target.id };
    }

    // Preserve recoverable task context before touching authentication state.
    await request.createCheckpoint();

    try {
      await this.adapter.switchTo(request.target);
      const verified = await this.adapter.verifyActiveAccount(request.target.id);
      if (!verified) {
        throw new Error("Antigravity did not confirm the requested account identity.");
      }
      return {
        status: "switched",
        ...(previousAccountId ? { previousAccountId } : {}),
        activeAccountId: request.target.id
      };
    } catch (error) {
      let rollbackSucceeded = false;
      if (previousAccountId) {
        try {
          // Rollback is deliberately delegated to the adapter; it must resolve
          // the prior authorized account and verify restoration itself.
          const rollback = this.adapter as AntigravityAccountAdapter & {
            restoreAccount?: (accountId: string) => Promise<void>;
          };
          if (rollback.restoreAccount) {
            await rollback.restoreAccount(previousAccountId);
            rollbackSucceeded = await this.adapter.verifyActiveAccount(previousAccountId);
          }
        } catch {
          rollbackSucceeded = false;
        }
      }
      return {
        status: "failed",
        reason: error instanceof Error ? error.message : "Unknown account-switch failure.",
        rollbackSucceeded
      };
    }
  }
}
