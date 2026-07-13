# Local Setup

## Prerequisites

- Node.js `v22.12.0` (the version pinned in `.nvmrc` and used successfully for clean install and production build)
- npm `10.5.0` or the npm version bundled with the validated Node release
- Access to a non-production Firebase web application for runtime configuration
- Cloudflare credentials only when separately reviewing or deploying the Worker; deployment is out of scope for this baseline

## Application setup

1. Create local configuration:

   ```powershell
   Copy-Item .env.example .env.local
   ```

2. Fill the required Firebase web configuration values in `.env.local`. Do not commit the file. Leave `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN` empty unless a local debug token has been explicitly issued for this environment.

3. Install the exact root dependency lock:

   ```powershell
   npm.cmd ci
   ```

4. Start local development:

   ```powershell
   npm.cmd run dev
   ```

## Worker setup and validation

Install the Worker dependency lock separately:

```powershell
npm.cmd --prefix workers/hanyu-panda-ai-proxy ci
npm.cmd run check:worker
```

`check:worker` is a Wrangler dry run. It does not deploy the Worker.

## Build and selected checks

```powershell
npm.cmd run verify:assets
npm.cmd run check:final
npm.cmd run build
```

Additional checks may require Firebase emulators, local credentials, or network access. Review each script before running commands that seed, migrate, deploy, or write data. Commands containing `:write` and all deployment scripts are outside this baseline handoff procedure.

## Firebase project selection

Copy `.firebaserc.example` to `.firebaserc` and replace the placeholder only for an explicitly selected non-production project. The local `.firebaserc` is ignored by Git.

## Production operations

Firebase deployment, Cloudflare Worker deployment, live Rules changes, live data writes, credential revocation, and database migration are intentionally not performed by this task.

## Validation caveats

The validated Node version completed `npm ci` and `npm run build`, but npm reported `EBADENGINE` warnings for transitive Babel 8 packages that declare Node `^22.18.0 || >=24.11.0`. Do not change the Node or dependency baseline without a separate lockfile review and full validation run.
