"""Authentication service for staff login/logout."""
from datetime import datetime, timezone
from uuid import UUID

import sqlalchemy as sa

from sqlalchemy.orm import Session

from app.core.security import jwt_service, password_service
from app.models.audit import AuditLog
from app.models.user import Staff
from app.schemas.user import StaffCreate


class AuthService:
    """Service for authentication operations."""

    def __init__(self, db: Session):
        self.db = db

    def authenticate(self, username: str, password: str) -> Staff | None:
        """Authenticate a user by username (or email as fallback) and password."""
        user = self.db.query(Staff).filter(
            sa.func.lower(Staff.username) == username.strip().lower()
        ).first()
        if not user:
            user = self.db.query(Staff).filter(
                sa.func.lower(Staff.email) == username.strip().lower()
            ).first()
        if not user:
            return None
        if not password_service.verify_password(password, user.password_hash):
            return None
        if not user.is_active:
            return None
        return user

    def create_user(self, user_data: StaffCreate) -> Staff:
        """Create a new staff user."""
        hashed_password = password_service.hash_password(user_data.password)
        user = Staff(
            email=user_data.email,
            username=user_data.username,
            password_hash=hashed_password,
            full_name=user_data.full_name,
            role=user_data.role,
        )
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)
        return user

    def update_last_login(self, user: Staff) -> None:
        """Update the last login timestamp."""
        user.last_login_at = datetime.now(timezone.utc)
        self.db.commit()

    def create_audit_log(
        self,
        staff_id: UUID,
        action: str,
        entity_type: str | None = None,
        entity_id: UUID | None = None,
        details: dict | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None
    ) -> AuditLog:
        """Create an audit log entry."""
        log = AuditLog(
            staff_id=staff_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details=details,
            ip_address=ip_address,
            user_agent=user_agent
        )
        self.db.add(log)
        self.db.commit()
        self.db.refresh(log)
        return log
