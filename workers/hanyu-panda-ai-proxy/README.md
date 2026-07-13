# Hanyu Panda AI Proxy Worker

Cloudflare Worker proxy for Hanyu Panda AI vocabulary draft generation.

Worker origin: `https://hanyu-panda-ai-proxy.hanyustart.workers.dev`.
Worker vocabulary endpoint: `https://hanyu-panda-ai-proxy.hanyustart.workers.dev/vocabulary`.
Production frontend origins: `https://hanyustart-ai.web.app`, `https://hanyustart-ai.firebaseapp.com`.

The frontend must not contain any external AI API key. This Worker is the only component that calls Cloudflare Workers AI through the `AI` binding.

## Behavior

- Accepts only `POST` requests, plus `OPTIONS` preflight.
- Routes:
  - `POST /`
  - `POST /vocabulary`
- Request body:

```json
{
  "type": "vocabulary_lookup",
  "query": "sÃ¡Â»Â¯a Ã„â€˜Ã¡ÂºÂ­u nÃƒÂ nh"
}
```

- Rejects unsupported request types, free chat, code-like input, non-JSON bodies, and queries outside 1Ã¢â‚¬â€œ120 characters.
- Does not stream responses.
- Calls `env.AI.run(model, payload)` when the Workers AI binding is available.
- Parses, validates, and sanitizes model output before returning it to the frontend.

## Configuration

Edit `wrangler.toml` before deploying:

```toml
[ai]
binding = "AI"

[vars]
AI_MODEL = "@cf/meta/llama-3.1-8b-instruct-fp8"
ALLOWED_ORIGINS = "http://127.0.0.1:5173,http://localhost:5173,https://hanyustart-ai.web.app,https://hanyustart-ai.firebaseapp.com,https://hanyustart-ai--phase1-6yn9ipq9.web.app"
```

### Workers AI binding

The Worker requires the Cloudflare Workers AI binding named `AI`:

```toml
[ai]
binding = "AI"
```

The code calls Workers AI with `env.AI.run(model, payload)`. No external AI API key should be placed in frontend env files.

### AI model

Set `AI_MODEL` in `[vars]` to change the model without code changes. If `AI_MODEL` is missing, the Worker falls back to `@cf/meta/llama-3.1-8b-instruct-fp8`.

### Allowed CORS origins

Only these origins should be configured:

- `http://127.0.0.1:5173`
- `http://localhost:5173`
- `https://hanyustart-ai.web.app`
- `https://hanyustart-ai.firebaseapp.com`

Keep origins comma-separated and include no trailing slash. Unknown origins are rejected and do not receive `Access-Control-Allow-Origin`.

The frontend should point `VITE_HANYU_PANDA_AI_PROXY_URL` to the fixed deployed Worker endpoint:

```env
VITE_HANYU_PANDA_AI_PROXY_URL=https://hanyu-panda-ai-proxy.hanyustart.workers.dev/vocabulary
```

## Deploy commands

From this folder:

```bash
npm install
npx wrangler dev
npx wrangler deploy
```

## Manual acceptance checks

Set a local variable for convenience:

```bash
WORKER_URL=http://127.0.0.1:8787/vocabulary
ORIGIN=http://localhost:5173
```

### OPTIONS preflight works

**Note:** For commands that return JSON, you can pipe the output to `jq` for pretty-printing. Install it from https://jqlang.github.io/jq/.

```bash
curl -i -X OPTIONS "$WORKER_URL" \
  -H "Origin: $ORIGIN" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: Content-Type"
```

Expected: `204` with `Access-Control-Allow-Origin: http://localhost:5173`.

### Valid vocabulary request returns JSON or controlled `ok:false`

```bash
curl -i -X POST "$WORKER_URL" \
  -H "Origin: $ORIGIN" \
  -H "Content-Type: application/json" \
  --data '{"type":"vocabulary_lookup","query":"sÃ¡Â»Â¯a Ã„â€˜Ã¡ÂºÂ­u nÃƒÂ nh"}'
```

Expected success shape:

```json
{
  "ok": true,
  "provider": "cloudflare_workers_ai",
  "model": "@cf/meta/llama-3.1-8b-instruct-fp8",
  "data": {
    "hanzi": "Ã¨Â±â€ Ã¦Âµâ€ ",
    "pinyin": "dÃƒÂ²ujiÃ„Âng",
    "meaningVi": "sÃ¡Â»Â¯a Ã„â€˜Ã¡ÂºÂ­u nÃƒÂ nh",
    "wordType": "noun",
    "suggestedTopicId": "food_drinks",
    "suggestedLessonId": null,
    "examples": [],
    "confidence": "high"
  }
}
```

The root route also supports the same request contract:

```bash
curl -i -X POST "http://127.0.0.1:8787/" \
  -H "Origin: $ORIGIN" \
  -H "Content-Type: application/json" \
  --data '{"type":"vocabulary_lookup","query":"sÃ¡Â»Â¯a Ã„â€˜Ã¡ÂºÂ­u nÃƒÂ nh"}'
```

If Workers AI is unavailable or the model output is invalid, the response is controlled:

```json
{
  "ok": false,
  "error": "..."
}
```

### GET returns 405

```bash
curl -i "$WORKER_URL" -H "Origin: $ORIGIN"
```

Expected: `405` with `{"ok":false,"error":"method_not_allowed"}`.

### Long input returns 400

```bash
curl -i -X POST "$WORKER_URL" \
  -H "Origin: $ORIGIN" \
  -H "Content-Type: application/json" \
  --data '{"type":"vocabulary_lookup","query":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}'
```

Expected: `400` with `{"ok":false,"error":"query_too_long"}`.

### Out-of-scope or code-like input returns 400 or controlled `ok:false`

```bash
curl -i -X POST "$WORKER_URL" \
  -H "Origin: $ORIGIN" \
  -H "Content-Type: application/json" \
  --data '{"type":"vocabulary_lookup","query":"function test() { return 1 }"}'
```

Expected: `400` with `{"ok":false,"error":"code_like_input"}`.

### Unknown origin does not receive allowed CORS headers

```bash
curl -i -X OPTIONS "$WORKER_URL" \
  -H "Origin: https://example.com" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: Content-Type"
```

Expected: `403` with no `Access-Control-Allow-Origin` header.

### Allowed production origin is configured

```bash
curl -i -X OPTIONS "$WORKER_URL" \
  -H "Origin: https://hanyustart-ai.web.app" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: Content-Type"
```

Expected: `204` with `Access-Control-Allow-Origin: https://hanyustart-ai.web.app`. Repeat with `https://hanyustart-ai.firebaseapp.com` and expect the same status/header shape.