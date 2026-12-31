<h1 align="center"><img src=".github/assets/header.svg" width="100%" alt="Account Manager Pro: Accounts and quota for Antigravity" /></h1>

A local-first multi-account vault and session manager for Google Antigravity across Antigravity IDE, Visual Studio Code, and Cursor.

**Current build:** 0.3.0 experimental. The extension provides native credential capture/switching, local quota snapshots, account groups and labels, encrypted backups, a quota matrix, history export, workspace binding, and a VS Code-native dashboard.

## Start here

**Use it**

Build the extension, then run **Extensions: Install from VSIX...** in your editor.

**Get the code**

```bash
git clone https://github.com/rahilanw4r/continuity.git
cd continuity
npm install
npm run package
```

## Core features

### Native account vault
- Capture the currently signed-in Antigravity credential from the OS credential store.
- Save multiple account profiles with labels, groups, pins, and local last-used metadata.
- Store credential blobs only in this extension's SecretStorage.
- Read/write only the fixed Antigravity credential target: Windows Credential Manager `gemini:antigravity`; macOS Keychain (Swift and the Xcode Command Line Tools) service/account `gemini` / `antigravity`; Linux Secret Service (install `secret-tool` / libsecret) attributes `service=gemini`, `account=antigravity`.
- Never enumerate unrelated keychain entries or dump credentials to logs.
- Switches are transactional at the native credential-store layer: snapshot current session, write target, read back and verify target identity, restore previous credential if verification fails, then reload the editor.
- The current session is captured before switching, making it available for restoration.

### Quota intelligence
- Reads the active account's local Antigravity usage report through the official `agy usage --json` command (Antigravity CLI 1.5.22+).
- Normalizes reported 5-hour and weekly quota buckets by model family.
- Stores a 7-day local history and exports CSV.
- Shows a side-by-side quota matrix for saved accounts.
- Missing quota is **Unknown**, not 0%.
- Inactive account rows use their most recent saved snapshot. The extension does not temporarily switch accounts just to poll quota.

### Rotation and scanning
- Optional quota-exhaustion monitor, disabled by default.
- Rotation candidates must have a locally stored credential and a recent, positive quota snapshot.
- Confirmation is required by default. Unattended switching requires the user to explicitly enable rotation and disable per-switch approval.
- A cooldown prevents repeated switching.
- The account scanner is sequential and local-only: it checks stored credential availability and snapshot freshness, with a 3–8 second inter-account delay. It does not send quota requests for every saved account.
- No quota pooling, concurrent account use, request replay, or 429-triggered cycling.

### Backups and settings
- AES-256-GCM encrypted full-vault backups, with scrypt-derived keys, random salt and nonce, and authenticated decryption.
- Import validates every credential identity before confirmation and never writes plaintext backup files.
- System/direct/custom HTTP(S) proxy settings apply only to the local `agy` usage command; localhost bypass is retained.
- System, Midnight, and Ocean dashboard accents.
- English and Hindi dashboard labels.
- Workspace-to-account binding metadata.

## Install and build

Requirements: Node.js 20+, npm, and a compatible VS Code extension host.

```bash
npm install
npm run check
npm test
npm run compile
npm run package
```

The package command creates `antigravity-account-manager-pro-0.2.0.vsix` in the repository root. Install it with **Extensions: Install from VSIX...**.

## First run

1. Install the VSIX and reload Antigravity.
2. Sign in through the official Antigravity sign-in flow.
3. Open **Accounts & Quota** and select **Add Google Account** to save the active account.
4. To add another account, keep this account saved, switch/sign out through Antigravity's official account UI, sign in with the second Google account, then select **Add Google Account** again.
5. Select a saved account to switch. The editor reloads after the native credential update; verify the active identity before starting work.
6. Refresh quota to query the active account. Inactive account quota cards show the last stored snapshot and its age.

## Editor and platform support

The extension host is supported by Antigravity IDE, VS Code, and Cursor. Native credential-store access is implemented separately for Windows, macOS, and Linux. The Antigravity credential target is shared only where the official Antigravity client uses that OS store. An editor that does not use the detected credential target will not change its active identity merely because the OS store changed.

The extension verifies the credential-store read-back before reload. That is not equivalent to proving that every editor build has adopted the new identity. Editor versions, the official Antigravity extension, and CLI/backend versions can change the authentication lifecycle. Check the editor's active account after reload before starting a new task.

## Important compatibility and policy notes

- Google Antigravity documents unified sign-in across its app, CLI, and IDE integrations. This extension relies on the locally installed official client and its native credential store; it does not replace Google's sign-in flow.
- The native keyring format can change. Quota checks use the documented `agy usage --json` subcommand and require Antigravity CLI 1.5.22 or later. The quota subcommand is not available when signed in with a Gemini API key; update the CLI or use a supported Google-account session.
- Quota values for inactive accounts are cached snapshots, not live values. An expired snapshot is not considered a rotation candidate.
- Automatic switching can cause the editor to reload and interrupt work. Existing server-side conversations and hidden agent state are not migrated between accounts.
- Multiple-account use may be subject to Google's product terms, account eligibility, and usage policies. This extension does not guarantee ban avoidance or grant additional quota. Use only accounts you own or are authorized to use and respect applicable limits.
- Proxy configuration does not hide identity or bypass service policy. It only changes the proxy environment inherited by the local usage CLI.
- No telemetry or cloud sync is implemented.

## Security

- Native credential target is hard-coded; backup data cannot select arbitrary keychain targets.
- Credential payloads are passed to native helpers through stdin, not process arguments.
- The Windows helper uses the Windows Credential Manager API; macOS uses the Security framework; Linux uses Secret Service via `secret-tool`.
- Secrets are kept in SecretStorage and encrypted backup files. Metadata and quota history are stored in extension global state.
- Diagnostics and output channels must never contain access tokens, refresh tokens, cookies, or raw credential blobs.
- Switching requires confirmation by default and verifies the credential-store read-back. If the write fails, the previous credential is restored and verified.

## Commands

- Capture Current Native Account
- Switch Account (Alt+A)
- Manage Saved Accounts
- Refresh Active Quota
- Show Multi-Account Quota Matrix
- Scan Saved Accounts
- Export 7-Day Quota History (CSV)
- Export / Import Encrypted Full Backup
- Bind Account to Workspace
- Diagnose Antigravity Account Access
- Diagnose Editor Adapters
- Create / Browse Context Checkpoints

## Development and contribution

Run `npm run check`, `npm test`, and `npm run compile` before submitting changes. CI runs these checks and packages a VSIX artifact. Do not add private authentication APIs without version detection, read-back verification, rollback, and tests.

## License

MIT. This project is not affiliated with or endorsed by Google LLC.

<p align="center"><img src=".github/assets/footer.svg" width="100%" alt="Made by Rahil Anwar" /></p>
