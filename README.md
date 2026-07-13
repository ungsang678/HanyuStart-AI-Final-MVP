# HanyuStart AI

HanyuStart AI is a Vue 3 and Vite frontend using Pinia, Vue Router, Firebase client services, and a separate Cloudflare Worker fallback for Hanyu Panda AI.

## Repository status

`CURRENT_VERSION_FALLBACK_BASELINE`

This repository preserves a sanitized snapshot of the current source version as a fallback development and customer handoff baseline. Runtime business logic is intentionally unchanged in the baseline commit. This is not the Final MVP release.

The baseline does not claim completion of Hanyu Panda, Authentication, Worker hardening, Admin MVP, or production release. Do not deploy it without a separate environment review, security rotation review, and acceptance run.

## Local setup

See [docs/SETUP_LOCAL.md](docs/SETUP_LOCAL.md) for prerequisites, environment configuration, install, validation, and build commands.

Quick start after creating `.env.local` from `.env.example`:

```sh
npm ci
npm run dev
```

## Handoff references

- [Baseline manifest](docs/BASELINE_MANIFEST.md)
- [Security notes](docs/SECURITY_NOTES.md)
- [Handoff status](docs/HANDOFF_STATUS.md)
- [Cleanup evidence](docs/CLEANUP_EVIDENCE.md)
- [Performance baseline](docs/PERFORMANCE_BASELINE.md)

Runtime image paths remain centralized in `src/constants/assets.js` and point to files in `public/assets`.
