"""Database seed script to create initial admin user."""
import sys
from pathlib import Path

# Add backend to path
sys.path.insert(0, str(Path(__file__).resolve().parents[0]))

# Import all models to ensure they're registered with SQLAlchemy
from app.models.user import Staff, StaffRole
from app.models.telegram import TelegramAccount, TelegramSession
from app.models.group import TelegramGroup, GroupMember
from app.models.lead import Lead, LeadNote, LeadActivity, FollowUp, Tag
from app.models.lead_account_contact import LeadAccountContact
from app.models.job import Job, JobItem, TelegramContactAction, GroupInvite
from app.models.audit import AuditLog
from app.models.anonymous import AnonymousNumber, FragmentAccount, SecurityChecklistItem, AccountStatusHistory

from app.database import SessionLocal, engine, Base
from app.core.security import password_service


def seed_database():
    """Create initial database tables and admin user."""
    # Create tables
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        # Check if admin already exists
        existing_admin = db.query(Staff).filter(Staff.email == "admin@company.com").first()
        if existing_admin:
            print("Admin user already exists: admin@company.com")
            return

        # Create admin user
        admin = Staff(
            email="admin@company.com",
            username="admin",
            password_hash=password_service.hash_password("admin123!"),
            full_name="System Administrator",
            role=StaffRole.ADMIN,
            is_active=True
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)

        print(f"Created admin user:")
        print(f"  Email: admin@company.com")
        print(f"  Password: admin123!")
        print(f"  Role: {admin.role.value}")

        # Create a sample manager
        manager = Staff(
            email="manager@company.com",
            username="manager",
            password_hash=password_service.hash_password("manager123!"),
            full_name="Sales Manager",
            role=StaffRole.MANAGER,
            is_active=True
        )
        db.add(manager)
        db.commit()

        print(f"\nCreated manager user:")
        print(f"  Email: manager@company.com")
        print(f"  Password: manager123!")
        print(f"  Role: {manager.role.value}")

        # Create a sample staff
        staff = Staff(
            email="staff@company.com",
            username="staff",
            password_hash=password_service.hash_password("staff123!"),
            full_name="Sales Staff",
            role=StaffRole.STAFF,
            is_active=True
        )
        db.add(staff)
        db.commit()

        print(f"\nCreated staff user:")
        print(f"  Email: staff@company.com")
        print(f"  Password: staff123!")
        print(f"  Role: {staff.role.value}")

        print("\n✓ Database seeded successfully!")

    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
