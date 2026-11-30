import asyncio
import sys
sys.path.insert(0, "/app")

from telethon import TelegramClient
from telethon.sessions import StringSession, SQLiteSession
from app.config import get_settings

settings = get_settings()
account_id = sys.argv[1]
path = f"/app/sessions/{account_id}.session"
out = sys.argv[2] if len(sys.argv) > 2 else "/tmp/session_string.txt"


async def main():
    sqlite = SQLiteSession(path)
    s = StringSession()
    s.set_dc(sqlite.dc_id, sqlite.server_address, sqlite.port)
    s.auth_key = sqlite.auth_key
    sqlite.close()

    # Verify the string session reaches Telegram BEFORE storing anything
    client = TelegramClient(StringSession(s.save()), settings.telegram_api_id, settings.telegram_api_hash)
    await client.connect()
    me = await client.get_me()
    ok = me is not None
    await client.disconnect()

    if not ok:
        print("FAIL: session could not reach Telegram")
        sys.exit(1)

    # Write to a 600-perm file (never stdout — keeps credentials out of logs)
    with open(out, "w") as f:
        f.write(s.save())
    import os
    os.chmod(out, 0o600)
    print(f"OK — session verified live, string written to {out}")


asyncio.run(main())
