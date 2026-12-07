# Antigravity Account Manager Pro

**A local-first account vault and guarded session-continuity foundation for Antigravity, VS Code, and Cursor.**

> **Status: experimental foundation (0.2.0).** This release adds an extension-owned credential vault, password-encrypted backups, editor detection, and fail-closed adapter contracts. It does **not** switch the active account in Antigravity, VS Code, or Cursor. No public, verified third-party session-switch API is assumed.

## What works now

- Preserve project/task checkpoints locally.
- Import the Google identity already authenticated in Antigravity when that host exposes the experimental account-token interface.
- Store extension-owned credentials using this extension's VS Code SecretStorage namespace; account metadata stays in extension global state.
- Export and restore the extension-owned vault using an authenticated AES-256-GCM encrypted backup with a password-derived scrypt key.
- Detect whether the current host identifies as Antigravity, VS Code, or Cursor.
- Report adapter capabilities without probing localhost ports, reading another extension's secrets, or printing credentials.
- Keep a quick account picker available without pretending that selection changes the active editor identity.

## Editor support boundary

| Editor | Detection | Own vault | Active identity read | Session switch |
|---|---:|---:|---:|---:|
| Antigravity | Yes | Yes | Experimental legacy importer only | Disabled |
| Visual Studio Code | Yes | Yes | No verified adapter | Disabled |
| Cursor | Yes | Yes | No verified adapter | Disabled |

VS Code SecretStorage is scoped to this extension. It is not a mechanism for reading or writing Antigravity, Cursor, or another extension's private authentication records. Google OAuth by itself does not change the identity used by an AI editor.

The adapter contract is modular so each editor can receive an independently versioned integration later. A session adapter must be explicitly verified for the exact editor build, read back the active identity, and provide recovery behavior before switching can be enabled.

## Encrypted backups

Use **Account Manager Pro: Export Encrypted Vault** or **Import Encrypted Vault**.

- AES-256-GCM authenticated encryption.
- scrypt key derivation with a fresh random salt.
- Fresh 96-bit nonce per backup.
- Authentication tag checked before plaintext is accepted.
- Minimum password length: 12 characters.
- Import validates the entire payload before showing the confirmation step.
- Existing account entries are not overwritten during import.
- Backup files remain on the local filesystem; no upload or telemetry is performed.

A forgotten backup password cannot be recovered. Keep a secure copy of it separately from the backup file.

## Commands

- Account Manager Pro: Import Current Antigravity Account
- Account Manager Pro: Manage Connected Accounts
- Account Manager Pro: Diagnose Antigravity Account Access
- Account Manager Pro: Diagnose Editor Adapters
- Account Manager Pro: Export Encrypted Vault
- Account Manager Pro: Import Encrypted Vault
- Account Manager Pro: Quick Account Picker (Alt+A)
- Account Manager Pro: Create Context Checkpoint
- Account Manager Pro: Browse Checkpoints

## Security and reliability

- No telemetry or cloud account service.
- No credential values in logs, workspace files, or diagnostics.
- No arbitrary localhost probing or process termination.
- No silent account switching.
- Unknown editor builds and unsupported adapters fail closed.
- Quota, account identity, and session state are never fabricated from missing data.
- Switching editors/accounts does not migrate server-side conversation IDs or hidden agent state. Checkpoints preserve recoverable task context only.

## Development

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run check
npm run compile
npm run package
```

Open the repository in a supported editor and press F5 to launch the Extension Development Host.

## Repository

The project remains at [rahilanw4r/continuity](https://github.com/rahilanw4r/continuity). The extension's product identity and package name have been updated; the GitHub repository slug has not been changed.

## License

Apache-2.0. See [LICENSE](LICENSE).
