# Vercel Python function: POST /api/presence-refresh
# Reads live Telegram presence for luckyspin leads WITHOUT the MDM/Mac:
# one synced Telegram session + Telethon + the Neon DB directly.
#
# Env (Vercel production): TELEGRAM_API_ID, TELEGRAM_API_HASH,
# TELEGRAM_SESSION_STRING, DATABASE_URL (auto-provided by Vercel).
#
# Body (all optional):
#   { "leadIds": ["<luckyspin ids>"] }   — refresh these (max 500)
#   { "limit": 200 }                     — otherwise refresh the N oldest-refreshed

import asyncio
import os
from datetime import datetime, timedelta, timezone

import psycopg2
from fastapi import FastAPI, HTTPException
from telethon import TelegramClient
from telethon.sessions import StringSession
from telethon.tl.functions.users import GetUsersRequest
from telethon.tl.types import InputUser

app = FastAPI()

DB = os.environ.get("DATABASE_URL", "")
API_ID = int(os.environ.get("TELEGRAM_API_ID", "0") or 0)
API_HASH = os.environ.get("TELEGRAM_API_HASH", "")
SESSION = os.environ.get("TELEGRAM_SESSION_STRING", "")

CHUNK = 100
PAGE_LIMIT = 2000


def presence_category(status) -> str:
    """Same buckets as MDM's presence_category (services/group.py)."""
    if status is None:
        return "hidden"
    name = type(status).__name__
    if name == "UserStatusOnline":
        return "online"
    if name == "UserStatusRecently":
        return "recently"
    if name == "UserStatusLastWeek":
        return "last_week"
    if name == "UserStatusLastMonth":
        return "last_month"
    if name == "UserStatusOffline":
        seen = getattr(status, "was_online", None) or getattr(status, "last_time", None)
        if seen:
            dt = seen if seen.tzinfo else seen.replace(tzinfo=timezone.utc)
            delta = datetime.now(timezone.utc) - dt
            if delta < timedelta(days=3):
                return "recently"
            if delta < timedelta(days=8):
                return "last_week"
            if delta < timedelta(days=31):
                return "last_month"
        return "long_ago"
    return "hidden"


async def run_refresh(lead_ids: list[str] | None, limit: int) -> dict:
    conn = psycopg2.connect(DB, sslmode="require")
    cur = conn.cursor()

    if lead_ids:
        cur.execute(
            'SELECT "id", "telegramUserId", "accessHash" FROM "TelegramLead" '
            'WHERE "id" = ANY(%s::text[]) AND "accessHash" IS NOT NULL LIMIT 2000',
            (lead_ids,),
        )
    else:
        cur.execute(
            'SELECT "id", "telegramUserId", "accessHash" FROM "TelegramLead" '
            'WHERE "accessHash" IS NOT NULL '
            'ORDER BY "syncedAt" ASC NULLS FIRST, "createdAt" DESC LIMIT %s',
            (min(limit, PAGE_LIMIT),),
        )
    leads = cur.fetchall()
    if not leads:
        conn.close()
        return {"success": True, "refreshed": 0, "updated": 0, "note": "no leads with access hashes"}

    updated_names = [l[0] for l in leads]

    client = TelegramClient(StringSession(SESSION), API_ID, API_HASH)
    await client.connect()

    updated = 0
    for i in range(0, len(leads), CHUNK):
        chunk = leads[i:i + CHUNK]
        inputs = [InputUser(user_id=int(uid), access_hash=int(ah)) for _, uid, ah in chunk]
        try:
            users = await client(GetUsersRequest(id=inputs))
        except Exception:
            continue  # unreadable chunk — keep going

        by_uid = {str(getattr(u, "id", "")): u for u in users}
        for l_id, uid, _ah in chunk:
            user = by_uid.get(uid)
            if user is None:
                continue
            status = getattr(user, "status", None)
            if status is None:
                continue  # private — keep the old snapshot
            cur.execute(
                'UPDATE "TelegramLead" SET "lastActive" = %s, "syncedAt" = NOW(), "updatedAt" = NOW() WHERE "id" = %s',
                (presence_category(status), l_id),
            )
            updated += 1
        conn.commit()

    await client.disconnect()
    cur.close()
    conn.close()
    return {"success": True, "refreshed": len(leads), "updated": updated}


@app.post("/api/presence-refresh")
async def handler(body: dict | None = None):
    if not (DB and API_ID and API_HASH and SESSION):
        raise HTTPException(status_code=500, detail="Missing TELEGRAM_* env configuration")
    body = body or {}
    lead_ids = body.get("leadIds") if isinstance(body.get("leadIds"), list) else None
    limit = int(body.get("limit") or 500)
    try:
        result = await run_refresh(lead_ids, limit)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Presence refresh failed: {str(e)[:200]}")
    return result
