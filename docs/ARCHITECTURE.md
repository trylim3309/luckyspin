# Luckyspin — Architecture & Team Guide

Last updated: 2026-11-07. One system = two folders (UI feature + API route). URLs are unchanged by this layout.

## Folder map

```
src/
  app/                          # ROUTES ONLY — thin wrappers, no business logic
    (public)/                   # public-facing pages (group, no URL effect)
      games/                    # game launcher (player's team games)
      spin/                     # classic wheel route   → features/games/wheel
      promo/[slug]/             # promotion game route  → features/games/wheel
      login/                    # player login
      admin/login/              # staff login
    (admin)/admin/              # staff pages — each a 1-line re-export
      dashboard|users|admin-users|roles|prizes|promotions|games|
      conditions|result-control|spin-history|settings|team|customers|telegram
    api/                        # REST endpoints (paths stable; consumed by UI)
      auth/ login|logout|me|register|nextauth
      spin/ spin|history|remaining
      prizes/ promotions/ settings/ realtime/
      admin/                    # admin-scoped APIs, one folder per system
      telegram/                 # kept aside for now (bot infra retained)
  features/                     # BUSINESS CODE, per system
    games/
      wheel/                    # Wheel3D + ClassicSpinPage + PromotionWheelPage
      shared/                   # PrizePopup, Confetti (reused by future games)
    admin/                      # shared chrome for all staff pages
      layout.tsx imports: AdminLayoutClient, Sidebar, Header
      DataTable.tsx, Spreadsheet.tsx, StatCard.tsx
      hooks/                    # useAdminData (SWR), useSpreadsheet
      <system>/                 # ONE FOLDER PER SYSTEM (see table below)
    marketing/                  # Navbar, LoginButton, WinnerList
  components/ui/                # shadcn primitives (button, dialog, table, …)
  i18n/LanguageProvider.tsx     # single source of locales — inline en/kh dicts
  lib/                          # server-side shared code
    prisma.ts (client singleton) · auth.ts · telegram.ts
    realtime.ts · spin-algorithm.ts (shared RNG/prize engine, any promotion pool)
  middleware.ts                 # route protection (proxy)
  types/index.ts                # shared API/DTO types

prisma/
  schema.prisma
  migrations/                   # prisma migrate history
  seed/                         # npx tsx prisma/seed/seed.ts, seed-games.ts (demo data)
  data-migrations/              # one-off scripts to run against live DB by hand

scripts/                        # ops tooling
  dev.sh, dev-stop.sh           # start/stop dev server (log: /tmp/luckyspin-dev.log)
  diag/                         # one-off diagnostic & screenshot probes
```

## Who owns where

A developer assigned a system works in **only** `features/admin/<system>/` (UI)
and `app/api/admin/<system>/` (API). Shared UI everyone may reuse:
`features/admin/` root + `components/ui/`.

| System | UI feature folder | API folder |
|---|---|---|
| Games (wheel/slot/puzzle) | `features/games/<game>/` | `api/spin/*`, `api/admin/{games,conditions,result-control}` |
| Users | `features/admin/users/` | `api/admin/users`, `api/spin/history` |
| Promotions | `features/admin/promotions/` | `api/admin/promotions` |
| Prizes | `features/admin/prizes/` | `api/admin/prizes`, `api/prizes/*` |
| Customers (new) | `features/admin/customers/NewCustomersPage` | `api/admin/customers` |
| Customers (old) | `features/admin/customers/OldCustomersPage` | `api/admin/old-customers` |
| Telegram | `features/admin/telegram/` | `api/admin/telegram/*`, `api/telegram/*` |
| Staff & roles | `features/admin/{admin-users,roles}/` | `api/admin/{admin-users,roles}` |
| Settings / team / dashboard / history | matching `features/admin/<system>/` | matching `api/admin/*` |
| SB24 (partner integration) | `features/admin/sb24/` | `api/admin/sb24/*` (see `docs/SB24.md`) |
| Auth (players) | `features/marketing/` | `api/auth/*` |

## Conventions

- Games are shared by **vanity URL**: `/<slug>` — the admin-chosen slug is the
  whole path (e.g. `/newyear-gift`). Resolved by the root dispatcher
  `app/(public)/[slug]/page.tsx` + `features/games/GameDispatcher.tsx` (unknown
  slug → 404). Legacy `/promo/[slug]` also shares the dispatcher for old links.
  Reserved names (login, admin, api, …) are rejected in
  `src/lib/reserved-slugs.ts`. Adding a new game type: create
  `features/games/<game>/` (engine component + page), a branch in the
  dispatcher on `gameType`, and add the game to `enum GameType` in
  `prisma/schema.prisma` (`prisma db push`). **Done:** Wheel
  (`features/games/wheel/`) and Slot (`features/games/slot/`, 3 reels; reuses the same
  spin API, prize pools, result control, conditions, popup/confetti). Shared prize/result
  UI goes in `features/games/shared/`.
- Adding an admin screen: create `features/admin/<system>/`, thin wrapper at
  `app/(admin)/admin/<system>/page.tsx`, endpoint at `app/api/admin/<system>/`.
- i18n: ALL UI strings go into the inline dictionaries in
  `src/i18n/LanguageProvider.tsx` (both `en` and `kh` objects) — missing keys
  render as raw keys in the UI.
- DB access on the server: import `prisma` from `@/lib/prisma`; project only the
  fields needed (several rows carry multi-MB base64 blobs).
- Server caching: settings/admin GETs use `globalThis` caches with 60s TTL,
  invalidated on write — timestamp caches are taken at query COMPLETION, not entry.

## Runtime facts

- DB: remote Neon Postgres (see `.env*`); Prisma 5, Next 16.2.6 + Turbopack.
- Dev: `bash scripts/dev.sh` → http://localhost:3000 (log `/tmp/luckyspin-dev.log`).
- Admin auth: `admin_session` cookie (JWT); players: NextAuth (v5) Telegram auth.
