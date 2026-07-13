# Security Notes

## Security status

`SECURITY_ROTATION_GATE=BLOCKED`

The sanitized repository can be used as a local fallback baseline, but provider-side credential revocation or rotation has not been proven by this task. Removing a local credential file is not evidence that the provider credential was revoked.

No credential values are included in this document.

## Credential inventory

| Credential type | Original path | Provider | Local baseline status | Required external action |
| --- | --- | --- | --- | --- |
| Service-account private key | `serviceAccount.local.json` | Google Cloud / Firebase Admin | `REMOVED_FROM_BASELINE` | `ROTATION_REQUIRED`; verify key replacement or deletion in the correct Google Cloud project. Current provider status: `BLOCKED_EXTERNAL_PROVIDER_ACTION`. |
| Gemini API key | `.env.local` | Google AI / Google Cloud | `REMOVED_FROM_BASELINE` | `ROTATION_REQUIRED`; verify restrictions and rotate or revoke the exposed local key. Current provider status: `BLOCKED_EXTERNAL_PROVIDER_ACTION`. |
| App Check debug-mode boolean marker | `.env.development.local` | Firebase App Check | `REMOVED_FROM_BASELINE` | The local value was a boolean marker, not a token-shaped credential. Verify separately that no obsolete registered debug token remains in the intended Firebase project. |
| Local seed account credentials | `.env.seed.local` | Firebase Authentication | `REMOVED_FROM_BASELINE` | Change any corresponding account passwords if these values were used outside disposable local data. Current provider status: `BLOCKED_EXTERNAL_PROVIDER_ACTION`. |

## Firebase web configuration

Firebase web configuration fields such as API key, project ID, auth domain, and app ID identify a client application. They are not a substitute for authentication, server-side authorization, Firestore Rules, Realtime Database Rules, App Check, or API-key restrictions. The baseline keeps only empty example fields.

## Scan scope and rules

The scan covers the original source-owned tree, the clean workspace, the staged Git index, the production `dist`, and generated ZIP listings. Dependency directories and generated caches are excluded from source findings. Matches are reported by category and path only; values are never printed.

The production bundle contained one Google API-key-shaped value. It was matched exactly to the Firebase web API key source field and classified as public client metadata. No Gemini API key, service-account material, App Check debug-token-shaped value, seed password, JWT, bearer value, or absolute Windows user path was found in the bundle.

## Dependency audit

- `npm audit --omit=dev`: 0 production vulnerabilities.
- Full `npm audit`: 6 moderate development-tree findings through `firebase-admin` and `uuid`.
- The suggested forced remediation would install a breaking `firebase-admin` version, so no dependency or lockfile change is made in this frozen baseline.

The final scan status is recorded in [HANDOFF_STATUS.md](HANDOFF_STATUS.md).
