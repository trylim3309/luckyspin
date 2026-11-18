"""One-off import of leads from a CRM CSV export (post-data-loss recovery).

Usage: python import_leads_csv.py <csv_path>
Run inside the backend container: docker exec -w /app tele_crm_backend python import_leads_csv.py /app/tmp_import/leads_final.csv
"""
import csv
import sys
from datetime import datetime

from app.models.user import Staff  # noqa: F401
from app.models.telegram import TelegramAccount, TelegramSession  # noqa: F401
from app.models.group import TelegramGroup, GroupMember  # noqa: F401
from app.models.lead import (
    Lead,
    LeadStatus,
    TelegramContactStatus,
    CompanyGroupStatus,
)
from app.models.job import Job, JobItem, TelegramContactAction, GroupInvite  # noqa: F401
from app.models.lead_account_contact import LeadAccountContact  # noqa: F401
from app.models.audit import AuditLog  # noqa: F401

from app.database import SessionLocal


def parse_date(value: str):
    value = (value or "").strip()
    if not value:
        return None
    for fmt in ("%d-%m-%Y", "%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(value, fmt)
        except ValueError:
            continue
    return None


def to_enum(cls, value, fallback):
    value = (value or "").strip()
    try:
        return cls(value)
    except ValueError:
        return fallback


def main(csv_path: str):
    count = 0
    skipped = 0
    errors = []

    db = SessionLocal()
    try:
        with open(csv_path, newline="", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)

            for i, row in enumerate(reader, start=2):
                try:
                    tg_id_str = (row.get("Telegram User ID") or "").strip()
                    if not tg_id_str.isdigit():
                        skipped += 1
                        continue
                    telegram_user_id = int(tg_id_str)

                    username = (row.get("Username") or "").strip().lstrip("@") or None
                    phone = (row.get("Phone") or "").strip() or None
                    status = to_enum(LeadStatus, row.get("Status"), LeadStatus.NEW)
                    contact_status = to_enum(
                        TelegramContactStatus,
                        row.get("Telegram Contact Status"),
                        TelegramContactStatus.NOT_ADDED,
                    )
                    group_status = to_enum(
                        CompanyGroupStatus,
                        row.get("Company Group Status"),
                        CompanyGroupStatus.NOT_MEMBER,
                    )
                    lead_score = (row.get("Lead Score") or "").strip()
                    created_at = parse_date(row.get("Created At"))
                    last_contacted = parse_date(row.get("Last Contacted"))

                    # Idempotent: skip leads that already exist
                    if db.query(Lead).filter(Lead.telegram_user_id == telegram_user_id).first():
                        skipped += 1
                        continue

                    # access_hash is NOT in the CSV export; store placeholder.
                    # Telethon can still resolve these users by username.
                    lead = Lead(
                        telegram_user_id=telegram_user_id,
                        access_hash="0",
                        first_name=(row.get("First Name") or "").strip() or None,
                        last_name=(row.get("Last Name") or "").strip() or None,
                        username=username,
                        phone=phone,
                        has_phone=bool(phone),
                        status=status,
                        telegram_contact_status=contact_status,
                        company_group_status=group_status,
                        lead_score=int(lead_score) if lead_score.isdigit() else 0,
                        created_at=created_at or datetime.utcnow(),
                        last_contacted_at=last_contacted,
                    )
                    db.add(lead)
                    count += 1

                    if count % 500 == 0:
                        db.commit()
                except Exception as e:  # noqa: BLE001
                    errors.append((i, str(e), row.get("Telegram User ID")))
                    db.rollback()

        db.commit()
    finally:
        db.close()

    print(f"Imported: {count}")
    print(f"Skipped (existing/invalid): {skipped}")
    print(f"Errors: {len(errors)}")
    for i, err, tg in errors[:10]:
        print(f"  row {i} (tg_id={tg}): {err}")


if __name__ == "__main__":
    main(sys.argv[1])