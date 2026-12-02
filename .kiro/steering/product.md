---
inclusion: always
---

# Product: Curio Clash（奇珍对撞）

Serverless browser indie game built on 24,081 real artifacts from The Met Open Access (CC0) dataset. No login required, no pay-to-win.

## Default edition

`CURIO_EDITION="indie_v1"` exposes four core entries:

- **Appraisal（午夜鉴宝）**: 10-second blind comparison (older / physically larger). Server enforces the time limit and seals answers behind HMAC-SHA256 tokens. 3 ranked runs per day, then unlimited free play without daily rewards.
- **World Tour（世界巡展）**: roguelike deckbuilder, `Score = Appraisal × Hype`, deterministic UTC+8 Daily Seed.
- **Exhibits** and **Rankings**.

`CURIO_EDITION="full"` keeps the legacy V1.0–V3.1 modules (crates, duels, gauntlet, boss, cup, Oopbuy missions). Don't remove them; gate new behavior behind the edition flag.

## Business rules

- Business calendar is fixed at UTC+8. Daily quotas and missions reset at 00:00, weeks start Monday 00:00, monthly seasons start on the 1st at 00:00. Ops reports bucket days in the same timezone.
- Game outcomes and rewards are decided on the server. Clients never receive answers before they commit.
- Economy baseline and open issues: `docs/CurioClash_Economy_Audit_20261123.md`.

## Documentation

Save reports, plans, and progress notes as offline-readable Markdown under `docs/` and reply with the local file path.
