# Handoff Status

## Product truth

- `CURRENT_VERSION_FALLBACK_BASELINE`
- `FINAL_MVP_PASS=false`
- Production readiness: not claimed
- Firebase deployment: not performed
- Cloudflare Worker deployment: not performed
- Live Firebase data or Rules changes: not performed

## Baseline gates

| Gate | Status | Evidence |
| --- | --- | --- |
| Allowlist copy | `PASS` | 382 application files copied before baseline documentation; denylisted roots were not copied. |
| Original source preservation | `PASS` | Original Git status and a 29,007-file inventory were captured externally; no original file was edited. |
| Clean source secret scan | `PASS` | No private-key material, Google API-key shape, JWT, bearer value, absolute user path, local env, credential file, or denylisted path was found. Empty environment examples remain tracked. |
| Root `npm ci` | `PASS_WITH_WARNINGS` | 343 packages installed. npm reported 6 moderate development-tree advisories and Node engine warnings; production-only audit reported 0 vulnerabilities. |
| Production build | `PASS_WITH_WARNINGS` | Vite transformed 2,065 modules and emitted 42 files. The build reported a 1.40 MB JavaScript chunk and an ineffective dynamic import warning. |
| Build secret scan | `PASS` | One Firebase web API key was classified as public client metadata. Private Gemini key, service-account material, App Check debug token, seed secrets, JWT, bearer value, and absolute user paths were absent. |
| Worker lock install | `PASS` | 34 Worker packages installed; npm audit reported 0 vulnerabilities. |
| Worker validation | `PASS` | `wrangler deploy --dry-run` completed and exited without deployment. |
| Provider credential rotation | `BLOCKED_EXTERNAL_PROVIDER_ACTION` | Service-account and Gemini credential rotation/revocation were not authenticated or proven provider-side. |

## Repository-supported validation

Passed:

- `npm run verify:assets`
- `npm run check:runtime-image-security`
- `npm run test:panda-regression`
- `npm run test:ai-validation`
- `npm run test:ai-endpoint-resolution`
- `npm run test:ai-worker-contract`
- `npm run test:ai-operational-status`
- `npm run test:ai-result-states`
- `npm run test:panda-loading-ui`
- `npm run test:panda-ui` with process-only dummy Firebase web configuration
- `npm run build`
- `npm run check:worker`

Existing validation mismatches retained without product refactoring:

- `npm run check:final`: 4 obsolete/current-contract mismatches around the prior AI Tutor session and structured-message UI.
- `npm run validate:panda-offline`: 9 curated Hanzi/Pinyin mismatches after its initial count checks.
- `npm run test:panda-translation`: current translation output differs from the strict expected Vietnamese sentence.
- `git diff --cached --check`: 11 pre-existing whitespace findings across copied runtime/test files. They are not normalized in the immutable baseline.

The live `test:frontend-vocabulary-inference` command and aggregate command containing it were not run because they call the deployed Worker. Firebase Admin persistence tests were not run because they require environment credentials and can touch configured data. Build success does not prove runtime authorization, persistence, or live service readiness.

## Artifact and remote policy

- Source ZIP is generated from the baseline Git commit, never from the original directory.
- Hosting ZIP is generated only from the passing clean `dist` build.
- Legacy Functions source is archived outside the main runtime repository.
- Artifact hashes are stored in external `SHA256SUMS.txt` to avoid a circular in-repository checksum.
- Remote `main` remains unchanged. The new-root baseline is pushed only to `baseline/sanitized-current-version-2026-07-13`.
- GitHub CLI was not installed, so no pull request is created automatically.

## Known limitations

- This baseline preserves current behavior and does not fix incomplete product flows.
- Hanyu Panda, Authentication, Worker hardening, Admin MVP, and production release acceptance are outside scope.
- Provider credential rotation remains blocked until verified externally.
