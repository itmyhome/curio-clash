---
inclusion: always
---

# Project structure

```text
public/              Static frontend (index.html, admin.html, css/, js/ views, data/meta_*.json shards)
functions/
  _middleware.js     Edge middleware (response headers)
  _data/             In-memory catalog index
  api/               Shared battle core (_battle.js, _shared.js) and legacy endpoints
  api/v1/            REST API; files prefixed with _ are config/helpers, not routes
  api/og/, api/img/  Dynamic OG images and same-origin image proxy
  arcade/ c/ g/ r/ room/ t/   Server-rendered share landing pages
migrations/          D1 incremental migrations (0002 … 0015)
scripts/             Catalog compile and R2 image sync
tests/               Zero-dependency dev server, D1 emulation, E2E suite (v1_e2e.mjs)
docs/                GDD, audits, runbooks, simulators
```

## Placement rules

- New API route: `functions/api/v1/<name>.js`; tunable numbers go in a sibling `_<name>_config.js`.
- New frontend view: `public/js/<name>_view.js`.
- New E2E scenario: append to `tests/v1_e2e.mjs` so the suite count stays accurate in README.
- Ignored local artifacts (`.venv/`, `bin/`, `lib/`, `include/`, `.wrangler/`, `tmp/`, `_backup_pre_v2/`) must not be committed.
