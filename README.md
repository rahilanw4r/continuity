# CONTINUITY

**Your AI session should never be your single point of failure.**

CONTINUITY is an Antigravity-focused account and session continuity manager. Its purpose is to preserve useful project context when an AI session reaches a quota limit, so work can be resumed with another authorized account without pretending that private server-side agent state has been transferred.

> **Current status: early foundation (0.1.0).** The extension provides local manual checkpoints. This branch adds secure account-credential storage and a fail-closed switching contract, but Google OAuth, live account discovery, quota detection, a working Antigravity auth adapter, automatic conversation capture, and session restoration are not implemented. Do not treat this branch as a working account switcher.

## Current features

- Account-management foundation on the `feature/account-switching-foundation` branch: account metadata is separated from OAuth credentials, with credentials stored through the host SecretStorage API.
- A fail-closed switch coordinator requires explicit approval, saves a checkpoint before switching, verifies the resulting identity, and attempts rollback through an adapter contract. No production Antigravity adapter is included yet.

- Antigravity-focused extension scaffold.
- Activity Bar dashboard for saved checkpoints.
- Manual checkpoint creation with objective, conversation summary, completed work, pending work, and next action.
- Checkpoints stored locally in the extension's global storage.
- Checkpoint browsing and readable Markdown inspection.
- No project file contents or credentials are collected by the initial checkpoint workflow.

## Important technical boundary

Changing the Google account does **not** guarantee transfer of Antigravity's private conversation ID, hidden agent state, tool execution state, or server-side context. CONTINUITY will preserve recoverable context and reconstruct a new session where supported. It will not claim native session migration unless Antigravity exposes a supported mechanism.

Account switching and context preservation will remain separate subsystems. If account integration fails, saved checkpoints must remain usable.

## Development

Requirements: Node.js 20 or newer and npm.

```bash
npm install
npm run check
npm run compile
```

Open this repository in Antigravity, press `F5`, and launch the Extension Development Host. Run **CONTINUITY: Create Context Checkpoint** from the Command Palette.

## Planned milestones

1. Extension foundation and local checkpoint engine.
2. Conversation/context capture and structured recovery prompts.
3. Antigravity compatibility investigation and account inventory.
4. Google account authorization and secure credential storage.
5. Quota monitoring with explicit user approval before switching.
6. Session handoff, identity verification, rollback, and recovery tests.
7. Packaging, release automation, and compatibility documentation.

## Security principles

- Local-first storage; no cloud sync in the initial design.
- Never write OAuth tokens or secrets to workspace files.
- Never log credentials.
- Exclude sensitive files such as `.env`, private keys, and credential stores from any future context capture.
- Require explicit approval before account switching.
- Do not kill running processes or silently interrupt agent work.
- Keep the original session and checkpoint recoverable if handoff fails.

## License

Apache License 2.0. See [LICENSE](LICENSE).
