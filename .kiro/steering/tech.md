---
inclusion: always
---

# Tech stack

- **Frontend**: zero-framework, zero-bundler native ES modules in `public/`. No npm dependencies; there is no `package.json`.
- **Backend**: Cloudflare Pages Functions in `functions/`.
- **Data**: Cloudflare D1 (SQLite, binding `DB`), R2 for 24,067 WebP images, in-memory index `functions/_data/catalog_compact.json`.
- **Tooling scripts**: Python in `scripts/` and `docs/` (catalog build, R2 sync, simulators).

## Commands

Requires Node.js 22+ (uses built-in `node:sqlite` to emulate D1; Wrangler not needed).

```bash
# Full-stack E2E suite (must stay all-pass)
node --experimental-sqlite --no-warnings --import ./tests/register-json.mjs tests/v1_e2e.mjs

# Local full-stack preview on http://localhost:8788
node --experimental-sqlite --no-warnings --import ./tests/register-json.mjs tests/dev-server.mjs 8788
```

## Conventions

- Schema changes go in a new numbered file under `migrations/` (next after the highest existing number). Never edit an applied migration.
- Writes that move currency or inventory use optimistic locking and roll back on conflict.
- Secrets (`ADMIN_KEY`, HMAC keys, OAuth secrets, webhooks) live in `.dev.vars` locally and in Cloudflare env vars in production. Only `.dev.vars.example` is committed.
- Before deploying, verify Preview and Production D1 bindings separately in Cloudflare Pages settings; the project name containing "test" does not mean environments are isolated.
