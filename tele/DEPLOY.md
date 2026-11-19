# TELE CRM — embedded in the luckyspin project

This is TELE CRM (the former "tele system"), deployed as two Vercel
services inside the luckyspin project. Source of truth for deploys is
THIS folder (`tele/crm-backend`, `tele/crm-frontend`), not the original
`~/Projects/tele system` checkout (reference copy + local docker dev).

## Developing

- Backend: FastAPI — `tele/crm-backend/app/main.py` (entrypoint `app.main:app`)
- Frontend: Next.js — `tele/crm-frontend` (built with `basePath: /admin/telegram`)
- Local run: original `docker-compose` in `~/Projects/tele system` still works
  (backend on :8000, or `uvicorn app.main:app --reload` + `next dev`), but the
  DB of record is **Neon `tele_crm`** — set `CRM_DATABASE_URL` accordingly.

## Deploying (the rules that keep luckyspin safe)

```bash
cd ~/Projects/luckyspin   # ALWAYS deploy from the repo root
vercel --prod             # CRM-only changes cannot break the main app
vercel --prod --force     # use whenever a build finishes suspiciously fast
```

- A build finishing in under ~1 minute means it is BROKEN (empty
  deployment). Re-deploy with `--force`.
- Check `pwd` before deploying — deploys launched from this folder
  upload the wrong tree and fail with NEXT_NO_VERSION.
- CRM-only edits are confined to `tele/**` and cannot affect
  spintime24.com's main app; only `vercel.json` and `src/` are shared.
- Commits stay local; never `git push`.

## Secrets & env

- All CRM envs on Vercel are `CRM_`-prefixed (`CRM_DATABASE_URL`,
  `CRM_ENCRYPTION_KEY`, `CRM_TELEGRAM_API_ID`, `CRM_TELEGRAM_API_HASH`,
  `CRM_JWT_SECRET_KEY`, `CRM_APP_SECRET_KEY`, `CRM_ADMIN_STAFF_ID`,
  `CRM_ENV_PREFIX=CRM_`, plus shared `NEXT_PUBLIC_API_URL=/api/crm`).
- Neon ops from the shell MUST set `PGHOST` explicitly (psql silently
  connects to local Postgres otherwise). Prefer the python env-dict
  pattern; the pooled Neon endpoint is unreliable — use the UNPOOLED host.
- `NEXT_PUBLIC_API_URL` is baked at build time — changing it needs a
  redeploy.

## Known boundaries

- New CRM media uploads (promotion posters) fail on the read-only
  serverless FS; existing media ships in the bundle
  (`tele/crm-backend/uploads` — git-untracked on purpose, do NOT
  gitignore it and do NOT add a `.vercelignore`). Proper fix: Vercel
  Blob migration.
- Telegram accounts authenticate via encrypted StringSessions stored in
  the DB (`telegram_sessions.session_data_encrypted`). Re-linking an
  account uses send_code → verify, which persists the partial session —
  safe across serverless instances.
- SSO: no CRM login page; luckyspin admin session → `/api/admin/crm-token`
  → CRM JWT. CRM identity is the service account `CRM_ADMIN_STAFF_ID`.
- The CRM path bypasses luckyspin's proxy auth guard (separate JWT),
  and luckyspin's `admin_session` cookie is unsigned — inherent trust level.
