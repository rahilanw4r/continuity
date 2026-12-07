# CONTINUITY

**Your AI session should never be your single point of failure.**

CONTINUITY is an Antigravity-focused account and session continuity manager. It is being built to preserve recoverable project context when an AI account reaches a quota limit and, once a verified integration exists, hand work to another authorized account.

> **Development status: early experimental foundation (0.1.0).** The extension supports manual context checkpoints and can import the Google identity/token of the account currently signed in to Antigravity into local secure storage. It does not yet add a second account, switch the active Antigravity session, monitor quotas, or restore conversations. Do not treat it as a functioning account switcher.

## Current capabilities

- Manual project/task checkpoints stored in extension global storage.
- Account metadata stored separately from credentials.
- Credentials stored through the host SecretStorage API, not workspace files.
- Import/refresh the identity and token for the account currently authenticated in Antigravity, where the host exposes its internal account-token interface.
- List and remove locally stored account entries through the Command Palette.

Available commands:
- **CONTINUITY: Import Current Antigravity Account**
- **CONTINUITY: Manage Connected Accounts**
- **CONTINUITY: Diagnose Google Account Detection** — reports host/API availability without exposing credentials.
- **CONTINUITY: Create Context Checkpoint**
- **CONTINUITY: Browse Checkpoints**

The experimental account import attempts to read the currently authenticated Antigravity identity through a private, undocumented host interface and verifies the identity with Google's user-info endpoint. It is read-only and does not modify Antigravity authentication state. This interface is not guaranteed to exist or remain stable. The diagnostic command reports whether the expected host objects and method are present; it never prints tokens. It cannot enumerate Google accounts that are not already signed in to Antigravity.

## What is not implemented

- Browser-based authorization to add a different Google account.
- Verified Antigravity auth/profile mutation and active-account switching.
- Quota discovery/monitoring.
- Automatic conversation capture and session reconstruction.
- End-to-end tests against supported Antigravity versions.

## Important technical boundary

Antigravity's account/session interfaces used by third-party extensions are not documented public APIs. They may change between IDE releases. CONTINUITY must detect compatibility, fail closed on unknown builds, verify identity after any future switch, and retain rollback/recovery paths. Generic Google OAuth alone does not switch the account used by Antigravity.

Changing accounts does **not** guarantee transfer of Antigravity's private conversation ID, hidden agent state, tool execution state, or server-side context. CONTINUITY will preserve recoverable context and reconstruct a new session where supported; it will not claim native session migration unless Antigravity exposes a supported mechanism.

## Development

Requirements: Node.js 20 or newer and npm.

```bash
npm install
npm run check
npm run compile
```

Open this repository in Antigravity, press `F5`, and launch the Extension Development Host. Use the Command Palette to run the commands above.

## Security principles

- Local-first storage; no cloud sync in the initial design.
- OAuth tokens are stored only through host SecretStorage.
- Never log credentials or send them to a remote service other than the intended Google identity endpoint.
- Exclude sensitive files such as `.env`, private keys, and credential stores from context capture.
- Require explicit user approval before account switching.
- Never kill running processes or silently interrupt agent work.
- Keep the original session and checkpoint recoverable if handoff fails.

## License

Apache License 2.0. See [LICENSE](LICENSE).
