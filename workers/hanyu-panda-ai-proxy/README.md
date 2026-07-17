# Hanyu Panda AI Proxy Worker

Authenticated Cloudflare Worker for the Hanyu Panda vocabulary and daily study-tip fallback paths. Trusted bundled or Firestore vocabulary is resolved in the frontend before this Worker is called.

## Runtime contract

- `GET /health` is public and never invokes Workers AI.
- `POST /vocabulary` and `POST /study-tip` require a Firebase ID token in `Authorization: Bearer <token>`.
- Protected requests require an exact origin from `ALLOWED_ORIGINS`; wildcard and suffix matching are not used.
- `/vocabulary` accepts the complete canonical-query v2 object produced by the frontend. Caller-supplied identity, model, prompt, validation, trusted evidence, or admin fields are rejected.
- The only model is `@cf/qwen/qwen3-30b-a3b-fp8`. It is fixed in source and cannot be selected by configuration or request input.
- Model calls use a static prompt, `temperature: 0`, `max_tokens: 256`, `stream: false`, and strict `json_schema` output.
- The Worker stops waiting after 6500 ms. It never creates a guessed fallback result.
- Strict structural output is revalidated with the shared semantic validator. Only `valid` learner-safe vocabulary can be returned and cached.
- `requires_review`, rejected, malformed, timed-out, unauthorized, rate-limited, and provider-error results are not cached. Review-only and rejected responses contain `data: null`; raw model content is never returned or logged.

## Configuration

Production top-level configuration in `wrangler.toml` contains:

- the `AI` binding;
- `FIREBASE_PROJECT_ID=hanyustart-ai`;
- exact live Firebase Hosting origins;
- six Cloudflare Rate Limiting bindings for request and model-call quotas.

The `development` environment contains only the exact local origins on port `5175` and separate development rate-limit namespaces. Add a Firebase Hosting preview URL only after Firebase creates that exact URL; remove it when the preview is retired. Never use a preview-origin regex.

Rate-limit keys are derived from the verified `${uid}:${route}` identity. These bindings provide burst/cost protection; they are not an exact global billing ledger.

No Cloudflare API token, Firebase credential, ID token, or AI secret belongs in source, `wrangler.toml`, frontend environment files, logs, cache keys, or test fixtures.

## Local commands

From the repository root:

```powershell
npm.cmd ci --prefix workers/hanyu-panda-ai-proxy
npm.cmd run test:task4:worker
npm.cmd run test:ai-worker-contract
npm.cmd run check:worker
```

The dry-run and deploy scripts explicitly target Wrangler's top-level production environment (`--env=""`) so an environment cannot be selected accidentally.

To start the isolated development Worker:

```powershell
npm.cmd run dev --prefix workers/hanyu-panda-ai-proxy
```

Use the real frontend Firebase SDK flow to obtain an ID token for manual browser testing. Do not paste or record the token in commands, screenshots, reports, or shell history.

Deployment is an explicit release operation and is not part of local verification:

```powershell
npm.cmd run deploy --prefix workers/hanyu-panda-ai-proxy
```

Before deployment, verify the exact production/preview origin list, Firebase project ID, all six rate-limit bindings, the dry-run bundle, and the full local regression suite.

## Qwen acceptance benchmark

`npm.cmd run benchmark:qwen-worker` is a no-network dry run. It validates the bounded 12-case dataset and reports the maximum protected-request count without creating evidence. After explicit Worker deployment approval, an operator can set these process-local variables and add `-- --execute`:

- `PANDA_BENCHMARK_WORKER_URL`: deployed Worker URL;
- `PANDA_BENCHMARK_ORIGIN`: one exact active frontend origin;
- `PANDA_BENCHMARK_FIREBASE_ID_TOKEN`: short-lived test-user Firebase ID token.

The executable benchmark spaces requests below the configured burst quota, permits at most 30 external inference calls, never prints the token, and writes sanitized metrics to `artifacts/task4-release-evidence/qwen-benchmark.json`. Do not run it repeatedly, and do not commit the short-lived token or place it in a `.env` file.

## Response observability

Every JSON response includes `requestId`, phase timing, cache metadata, and fixed model metadata. Responses also expose `X-Request-ID` and `Server-Timing`. Structured logs contain a deterministic uid hash and canonical query hash, but never the raw uid, email, token, Firebase claims, prompt, query text, or rejected model output.

Validated vocabulary cache keys include route, canonical query hash, direction, fixed model, prompt version, response-schema version, and semantic-validator version. The current TTL is 20 minutes.
