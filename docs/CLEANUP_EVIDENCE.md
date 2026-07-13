# Cleanup Evidence

## Track A: immutable sanitized baseline

Track A removes no application source solely because it appears unused. The allowlist excludes only material classified as credentials, local environment state, installed dependencies, generated build output, Git metadata, caches, logs, browser/test artifacts, and known temporary outputs.

The 33 previously described runtime-unreachable source candidates are retained in Track A. No business logic, authentication behavior, Worker contract, Firebase authorization rule, or user-visible copy is intentionally changed.

Immutable reference:

- Commit: `c126f300e907fde591a76d5dc0ec72d35afd7869`
- Tag: `baseline-current-version-2026-07-13`

## Track B: conservative cleanup candidate

Branch: `cleanup/conservative-current-version-2026-07-13`

Track B removes only this orphan mock subgraph:

- `src/mocks/admin.mock.js`
- `src/mocks/ai.mock.js`
- `src/mocks/auth.mock.js`
- `src/mocks/images.mock.js`
- `src/mocks/lessons.mock.js`
- `src/mocks/practice.mock.js`
- `src/mocks/progress.mock.js`
- `src/mocks/quiz.mock.js`
- `src/mocks/user.mock.js`

Evidence before removal:

- No runtime import pointed to these nine files.
- No script or test imported them.
- No `import.meta.glob`, `require.context`, or equivalent dynamic glob mechanism was present.
- The internally connected mock files formed an orphan subgraph whose only incoming references were other files in that same orphan subgraph.
- `src/mocks/public.mock.js` is retained because `LandingView.vue` imports it at runtime.
- No other runtime-unreachable candidate is removed because its ownership or indirect use is less certain.

Verification after removal:

- `npm run verify:assets`: pass.
- `npm run check:runtime-image-security`: pass.
- `npm run test:panda-regression`: pass.
- `npm run test:ai-validation`: pass.
- `npm run check:worker`: pass (`wrangler deploy --dry-run`).
- `npm run check:final`: the same four pre-existing AI Tutor contract mismatches as Track A; no new failure.
- `npm run build`: pass with the same warnings as Track A.
- All 42 Track B `dist` paths, sizes, and SHA-256 hashes are identical to Track A.

Track B is not merged into the baseline automatically.
