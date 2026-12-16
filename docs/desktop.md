# Desktop app (macOS and Windows)

The same UI as the Apps Script app, packaged with Electron. Member data stays on the computer.

## CAPWATCH sync

Open the **CAPWATCH** button (bottom left) or **Data → CAPWATCH Settings**, then enter your ORGID and
eServices login. Your account needs CAPWATCH download permission for that ORGID.

- Syncs at startup (can be turned off) and on demand: **Data → Sync CAPWATCH Now**.
- **Import ZIP…** loads an export you downloaded from eServices yourself.
- A failed sync keeps the last good data. A rejected login pauses startup sync until you re-enter
  the password, so the app cannot lock your eServices account by retrying.
- CAPWATCH is unavailable nightly from 12:00 to 2:30 AM Central.

**What is stored** (in the app's user-data folder): the password, encrypted by Keychain or Windows
DPAPI; the last export, **not encrypted**, readable only by your user account on macOS, with the SSN
column blanked. Turn on FileVault or BitLocker. **Delete login and data from this computer** removes it.

## Develop

    npm install
    npm start      # build and run
    npm test       # sync and qualification-rule tests
    npm run dist   # unsigned installer for this machine, in release/

`scripts/build-renderer.mjs` builds the page from `Index.html` and its includes, so UI changes are
made in the shared files and apply to both versions.

## Branches and releases

    feature/* ──PR──▶ dev ──PR──▶ main

| Merge into | Publishes to GitHub Releases | Version |
|---|---|---|
| `dev` | Mac and Windows installers, prerelease (beta channel) | `X.Y.Z-beta.<run>` |
| `main` | Mac and Windows installers, full release | `X.Y.Z` |

Before merging `dev` into `main`, bump the version in **both** `package.json` and
`ConfigConstants.html`; the release fails if that version already shipped.

Feature branches and pull requests run typecheck and tests only; installers are built on merge to `dev` or `main`.

This repo is a fork, so name it when opening PRs or they target the upstream project:

    gh pr create -R rsf123/readiness-hub --base dev

This repo is public: never commit CAPWATCH files or anything else containing member data.

## Signing (optional)

Without these repository secrets the builds are unsigned: macOS Gatekeeper and Windows SmartScreen
warn on install, and **macOS auto-update does not work**.

`MAC_CSC_LINK` (base64 Developer ID .p12), `MAC_CSC_KEY_PASSWORD`, `APPLE_ID`,
`APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`

Windows builds are not signed.
