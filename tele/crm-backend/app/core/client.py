"""TelegramClient construction for serverless hosting.

The original code kept one SQLite session file per account under
"./sessions" — fine on the Docker host, useless on serverless where
/tmp is empty on cold starts. Every stored account already keeps an
encrypted Telethon StringSession in the database, so build clients
from that instead; fall back to the file (fresh login) when absent.
"""
from telethon import TelegramClient
from telethon.sessions import StringSession

from app.config import get_settings
from app.core.encryption import decrypt_data
from app.core.fs import SESSION_DIR

settings = get_settings()


def build_client(account) -> TelegramClient:
    """Build a TelegramClient restoring the account's stored session.

    Uses the encrypted StringSession row (TelegramSession) when present;
    otherwise creates a fresh file-backed session for the login flow.
    """
    encrypted = getattr(getattr(account, "session", None), "session_data_encrypted", None)
    if encrypted:
        try:
            session = StringSession(decrypt_data(encrypted))
        except Exception:
            session = f"{SESSION_DIR}/{account.id}"
    else:
        session = f"{SESSION_DIR}/{account.id}"
    return TelegramClient(session, settings.telegram_api_id, settings.telegram_api_hash)
