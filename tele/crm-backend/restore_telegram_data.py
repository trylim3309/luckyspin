"""Restore Telegram accounts, groups, and memberships after DB loss.

Account identities are recovered from the surviving Telethon .session files in
sessions/ (file names are the original account UUIDs). Groups are re-registered
from each account's live dialogs (read-only: get_me + get_dialogs).

Usage (in backend container):
    python restore_telegram_data.py accounts
    python restore_telegram_data.py groups
    python restore_telegram_data.py members <csv_path>
"""
import asyncio
import csv
import sys
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID, uuid4

from telethon import TelegramClient
from telethon.errors import (
    AuthKeyUnregisteredError,
    FloodWaitError,
    RPCError,
    UnauthorizedError,
)

from app.config import get_settings
from app.core.encryption import encrypt_data
from app.database import SessionLocal
from app.models.group import GroupPurpose, GroupType, TelegramGroup, GroupMember
from app.models.lead import Lead
from app.models.telegram import TelegramAccount, TelegramAccountStatus, TelegramSession
from app.models.user import Staff, StaffRole

# register remaining mappers (relationships resolve by class name)
from app.models.job import Job, JobItem, TelegramContactAction, GroupInvite  # noqa: F401
from app.models.lead_account_contact import LeadAccountContact  # noqa: F401
from app.models.audit import AuditLog  # noqa: F401

settings = get_settings()
SESSIONS_DIR = Path("sessions")


def get_admin(db):
    admin = db.query(Staff).filter(Staff.role == StaffRole.ADMIN).first()
    if not admin:
        raise SystemExit("No admin user found — run seed.py first")
    return admin


async def restore_accounts(db):
    admin = get_admin(db)
    existing_ids = {str(a.id) for a in db.query(TelegramAccount.id).all()}
    files = sorted(SESSIONS_DIR.glob("*.session"))
    ok, dead = [], []

    for f in files:
        account_uid = f.stem
        if account_uid.startswith("test"):
            print(f"- {f.name}: test file, skipping")
            continue
        if account_uid in existing_ids:
            print(f"- {f.name}: account already registered, skipping")
            continue

        client = TelegramClient(str(f.with_suffix("")), settings.telegram_api_id, settings.telegram_api_hash)
        try:
            await asyncio.wait_for(client.connect(), timeout=30)
            if not await client.is_user_authorized():
                raise UnauthorizedError(  # session exists but not signed-in
                    request=None, message="session not authorized"
                )
            me = await asyncio.wait_for(client.get_me(), timeout=30)

            name = " ".join(x for x in [me.first_name, me.last_name] if x) or "Unknown"
            account = TelegramAccount(
                id=UUID(account_uid),
                staff_id=admin.id,
                name=name,
                phone_number_encrypted=encrypt_data(me.phone or ""),
                username=me.username,
                telegram_user_id=me.id,
                status=TelegramAccountStatus.ACTIVE,
                last_active_at=datetime.now(timezone.utc),
                can_manage_groups=False,
            )
            session_row = TelegramSession(
                id=uuid4(),
                telegram_account_id=account.id,
                session_data_encrypted=encrypt_data(client.session.save()),
            )
            db.add(account)
            db.add(session_row)
            db.commit()
            ok.append(f"@{me.username}" if me.username else str(me.id))
            print(f"+ {f.name}: restored {name} (@{me.username}) user_id={me.id} phone={me.phone}")
        except (AuthKeyUnregisteredError, UnauthorizedError) as e:
            db.rollback()
            dead.append(f.name)
            print(f"x {f.name}: session no longer valid ({type(e).__name__}) — needs re-login")
        except FloodWaitError as e:
            db.rollback()
            print(f"! {f.name}: FloodWait {e.seconds}s — try again later")
        except (RPCError, asyncio.TimeoutError, OSError) as e:
            db.rollback()
            print(f"x {f.name}: {type(e).__name__}: {e}")
        finally:
            try:
                await client.disconnect()
            except Exception:  # noqa: BLE001
                pass

    print(f"\nRestored: {len(ok)} | Invalid: {len(dead)}")


async def restore_groups(db):
    accounts = db.query(TelegramAccount).filter(TelegramAccount.status == TelegramAccountStatus.ACTIVE).all()
    created, existing_count = 0, 0

    for account in accounts:
        session_file = SESSIONS_DIR / f"{account.id}.session"
        if not session_file.exists():
            print(f"- account {account.name}: session file missing, skipping")
            continue
        client = TelegramClient(str(session_file.with_suffix("")), settings.telegram_api_id, settings.telegram_api_hash)
        try:
            await asyncio.wait_for(client.connect(), timeout=30)
            count = 0
            async for dialog in client.iter_dialogs():
                chat = dialog.entity
                is_channel = getattr(chat, "broadcast", False)
                is_group = getattr(chat, "megagroup", False) or getattr(chat, "is_group", False) or is_channel
                if not is_group and not is_channel:
                    continue
                if getattr(chat, "left", False):
                    continue
                tg_id = getattr(chat, "id", None)
                if not tg_id:
                    continue

                exists = db.query(TelegramGroup).filter(
                    TelegramGroup.telegram_account_id == account.id,
                    TelegramGroup.telegram_group_id == tg_id,
                ).first()
                if exists:
                    existing_count += 1
                    continue

                if is_channel and not getattr(chat, "megagroup", False):
                    gtype = GroupType.CHANNEL
                elif getattr(chat, "megagroup", False):
                    gtype = GroupType.SUPERGROUP
                else:
                    gtype = GroupType.GROUP

                member_count = getattr(chat, "participants_count", None)
                group = TelegramGroup(
                    id=uuid4(),
                    telegram_account_id=account.id,
                    name=(dialog.name or getattr(chat, "title", "") or "Unnamed")[:255],
                    username=getattr(chat, "username", None),
                    telegram_group_id=tg_id,
                    access_hash=str(getattr(chat, "access_hash", 0) or 0),
                    type=gtype,
                    purpose=GroupPurpose.SOURCE,
                    member_count=member_count,
                    last_fetched_at=None,
                )
                db.add(group)
                count += 1
            db.commit()
            created += count
            print(f"+ {account.name}: {count} groups registered")
        except (AuthKeyUnregisteredError, UnauthorizedError):
            db.rollback()
            print(f"x {account.name}: session invalid")
        except FloodWaitError as e:
            db.rollback()
            print(f"! {account.name}: FloodWait {e.seconds}s")
        except (RPCError, asyncio.TimeoutError, OSError) as e:
            db.rollback()
            print(f"x {account.name}: {type(e).__name__}: {e}")
        finally:
            try:
                await client.disconnect()
            except Exception:  # noqa: BLE001
                pass

    print(f"\nGroups created: {created} | already present: {existing_count}")


def restore_memberships(db, csv_path: str):
    """GroupMemberships can't be fetched from Telegram retroactively, so rebuild
    the link lead -> source group from the 'Source Groups' column of the old
    CSV export (matched on group name)."""
    created = 0
    unresolved = {}

    groups = {g.name.strip(): g for g in db.query(TelegramGroup).all()}
    leads = {(l.telegram_user_id, l.id) for l in db.query(Lead.id, Lead.telegram_user_id).all()}
    existing_pairs = {(str(gm.group_id), str(gm.lead_id))
                      for gm in db.query(GroupMember.group_id, GroupMember.lead_id).all()}
    lead_by_tg = {l.telegram_user_id: l.id for l in leads_rows(db)}

    with open(csv_path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            tg_id = (row.get("Telegram User ID") or "").strip()
            if not tg_id.isdigit():
                continue
            lead_id = lead_by_tg.get(int(tg_id))
            if not lead_id:
                continue
            for group_name in (row.get("Source Groups") or "").split(";"):
                group_name = group_name.strip()
                if not group_name:
                    continue
                group = groups.get(group_name)
                if not group:
                    unresolved[group_name] = unresolved.get(group_name, 0) + 1
                    continue
                pair = (str(group.id), str(lead_id))
                if pair in existing_pairs:
                    continue
                db.add(GroupMember(id=uuid4(), group_id=group.id, lead_id=lead_id))
                existing_pairs.add(pair)
                created += 1
    db.commit()
    print(f"Memberships created: {created}")
    for name, n in unresolved.items():
        print(f"- group not registered yet ({n} leads not linked): {name}")


def leads_rows(db):
    from app.models.lead import Lead as L
    return db.query(L.id, L.telegram_user_id).all()


async def main():
    phase = sys.argv[1] if len(sys.argv) > 1 else ""
    db = SessionLocal()
    try:
        if phase == "accounts":
            await restore_accounts(db)
        elif phase == "groups":
            await restore_groups(db)
        elif phase == "members":
            restore_memberships(db, sys.argv[2])
        else:
            raise SystemExit(__doc__)
    finally:
        db.close()


if __name__ == "__main__":
    asyncio.run(main())