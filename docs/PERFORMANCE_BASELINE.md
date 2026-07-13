# Performance Baseline

This document records packaging and build-size measurements only. It does not claim application runtime performance.

## Track A pre-install measurement

- Allowlisted file count before documentation: `382`
- Allowlisted size before documentation: `64,257,132 bytes`
- Baseline source file count after documentation and `.nvmrc`: `390`
- Baseline source size before dependency/build directories: `64,273,134 bytes` (measured before the final evidence-line edits; use the Git tree measurement for Track B comparison)
- `node_modules` and generated `dist` are excluded from the source measurement.

## Build measurement

- Clean production build: `PASS`
- Vite modules transformed: `2,065`
- Build output file count: `42`
- Build output size: `63,933,175 bytes`
- Main JavaScript chunk: `1,403.42 kB` (`413.67 kB` gzip as reported by Vite)
- Main CSS chunk: `118.48 kB` (`19.07 kB` gzip as reported by Vite)
- Compressed hosting artifact size: recorded externally in `SHA256SUMS.txt`

Vite reported a chunk-size warning and an ineffective dynamic import for `firebase-app.js`. They are retained as evidence; Track A does not change bundling or runtime architecture.

## Track B comparison

- Removed source files: `9` orphan mock modules
- `src` file count: `247` to `238` (`-9`)
- `src` Git blob size: `1,100,232 bytes` to `1,070,625 bytes` (`-29,607 bytes`, `-2.69%`)
- Build output: unchanged at `42` files and `63,933,175 bytes`
- Build content: all paths, sizes, and SHA-256 hashes are identical to Track A

Any runtime latency or throughput claim requires a separate representative workload and measurement plan.
