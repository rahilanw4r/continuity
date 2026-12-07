# CONTINUITY

**Your AI session should never be your single point of failure.**

CONTINUITY is an Antigravity-focused account and session continuity manager. It is designed to preserve recoverable project context when an AI account reaches a quota limit and, once a verified integration exists, hand work to another authorized account.

> **Development status: experimental.** CONTINUITY supports manual context checkpoints, secure local account storage, Google account authorization using the OAuth configuration bundled with the installed Antigravity build, and read-only import of the active Antigravity account when its internal account bridge is exposed. Active-account switching and quota monitoring are not enabled yet.

## Account management

- **Connect another Google account:** opens Google's account chooser using Antigravity's bundled OAuth client and scopes, with authorization code + PKCE, state validation, a loopback callback, and refresh-token validation.
- **Import current Antigravity account:** reads the active IDE token through Antigravity's internal account bridge and verifies the identity with Google's user-info endpoint.
- **Manage connected accounts:** lists saved identities, refreshes the active identity, and removes locally stored credentials.
- **Diagnose account access:** reports whether the running Antigravity build exposes the token and user-status interfaces. Diagnostics never display or log token contents.
- Credentials are stored only through the host SecretStorage API. Account metadata is stored separately.

Available commands:
- **CONTINUITY: Connect Another Google Account**
- **CONTINUITY: Import Current Antigravity Account**
- **CONTINUITY: Diagnose Google Account Access**
- **CONTINUITY: Manage Connected Accounts**
- **CONTINUITY: Create Context Checkpoint**
- **CONTINUITY: Browse Checkpoints**

## Compatibility and limitations

The account bridge and OAuth configuration used by Antigravity are not documented public extension APIs. CONTINUITY reads only the installed build's OAuth configuration constants and never evaluates or modifies the bundled application code. If the installed build's structure or scopes are not recognized, account connection fails closed and asks for a compatible update.

Google OAuth authorization by itself does **not** switch the account used by Antigravity. A separately authorized account is stored securely, but it is not made active in the IDE. The active-session import also depends on the host exposing its internal token interface. Use **Diagnose Google Account Access** to identify which capability is missing.

**Account switching is intentionally disabled.** It will only be enabled after the Antigravity token/profile mutation path is version-checked, identity-verified, rollback-tested, and validated against supported IDE builds. Never assume a saved Google credential is already an Antigravity session.

Changing accounts does **not** guarantee transfer of Antigravity's private conversation ID, hidden agent state, tool execution state, or server-side context. CONTINUITY preserves recoverable task context and will reconstruct a new session where supported; it will not claim native session migration unless Antigravity exposes a supported mechanism.

## Development

Requirements: Node.js 20 or newer and npm.

```bash
npm install
npm run check
npm run compile
```

Open this repository in Antigravity, press `F5`, and launch the Extension Development Host. Use the Command Palette to run the account commands. For an account import failure, run **CONTINUITY: Diagnose Google Account Access** and inspect the **CONTINUITY** Output channel.

## Security principles

- Local-first storage; no cloud sync in the initial design.
- OAuth tokens are stored only through host SecretStorage.
- Never log credentials or send them to a remote service other than Google's authorization/token and identity endpoints.
- OAuth uses PKCE, a random state value, a loopback callback, and a bounded timeout.
- Exclude sensitive files such as `.env`, private keys, and credential stores from context capture.
- Require explicit user approval before any future account switching.
- Never kill running processes or silently interrupt agent work.
- Keep the original session and checkpoint recoverable if handoff fails.

## License

Apache License 2.0. See [LICENSE](LICENSE).
