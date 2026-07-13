# Baseline Manifest

## Classification

- Status: `CURRENT_VERSION_FALLBACK_BASELINE`
- Baseline date: `2026-07-13`
- Original Git reference: `47609c424e2c5173b690735280681c31488737c8`
- Original source safety status: `UNSAFE_FOR_DIRECT_HANDOFF`
- Package manager: npm with `package-lock.json` (`lockfileVersion: 3`)
- Baseline branch: `main`
- Baseline tag: `baseline-current-version-2026-07-13`

This repository preserves a sanitized snapshot of the current source version as a fallback development and customer handoff baseline. Runtime business logic is intentionally unchanged in the baseline commit. This is not the Final MVP release.

The original working tree contained tracked modifications and untracked application source. The baseline therefore preserves the allowlisted current working-tree files rather than reconstructing only the original Git commit.

Hash comparison confirmed that all 378 immutable runtime/configuration files in the copied scope match the original working tree byte-for-byte. Only handoff documentation and the explicitly sanitized repository/environment examples differ.

## Recorded environment

- Windows product metadata: Windows 10 Home Single Language, display version 25H2, build 26200
- Node.js: `v22.12.0`
- npm: `10.5.0`
- Git: `2.48.1.windows.1`
- Node version file: `.nvmrc` created only after this Node version completed both clean install and production build; see the engine-warning caveat in `SETUP_LOCAL.md`

## Included source

- `src/`
- `public/`
- `scripts/`
- `tests/`
- `workers/hanyu-panda-ai-proxy/src/`
- Worker `package.json`, `package-lock.json`, `wrangler.toml`, and `README.md`
- Root application manifests and build/configuration files
- Firebase Hosting, Firestore, and Realtime Database configuration/rule source
- Sanitized environment examples
- `.vscode/extensions.json`, containing extension recommendations only
- Baseline and handoff documentation

Every requested allowlist path existed. No additional build-critical source file had to be added.

## Excluded material

The baseline excludes local environment files, service-account files, dependency directories, generated builds, original Git metadata, Firebase/Cloudflare/browser/agent caches, logs, temporary output, test reports, and local project selection.

No uncertain runtime source candidate was removed from Track A.

## Legacy Functions decision

`FUNCTIONS_STATUS=REVIEW_ARCHIVED_OUTSIDE_MAIN_RUNTIME`

Evidence:

- Root `firebase.json` has no `functions` configuration.
- Frontend and root scripts do not import or call Firebase callable Functions.
- The legacy directory contains only `index.js`, `package.json`, and `package-lock.json` after sanitization.
- The source is preserved in an external `legacy-hold/functions-source-sanitized.zip` artifact.

## Original archive decision

The expected `hanyustart-ai(2).zip` filename was not found in the inspected project parent, Desktop, or Downloads locations. No similarly named archive was guessed as authoritative. The external original-source snapshot inventory is used as the authoritative source evidence and checksum input.

## Validation state

Baseline validation results are recorded in [HANDOFF_STATUS.md](HANDOFF_STATUS.md). A tag must not be created until the local sanitization, install, build, Worker validation availability, and clean Git status gates are satisfied.
