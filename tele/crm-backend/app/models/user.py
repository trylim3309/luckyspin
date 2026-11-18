"""Staff (user) model for authentication."""
import uuid
from datetime import datetime
from enum import Enum as PyEnum

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class StaffRole(str, PyEnum):
    """Staff role enumeration."""
    ADMIN = "admin"
    MANAGER = "manager"
    STAFF = "staff"


class Staff(Base):
    """Staff/Admin/Manager user model."""

    __tablename__ = "staff"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )
    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        index=True,
        nullable=False
    )
    username: Mapped[str] = mapped_column(
        String(50),
        unique=True,
        index=True,
        nullable=False
    )
    password_hash: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )
    full_name: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )
    role: Mapped[StaffRole] = mapped_column(
        Enum(StaffRole, name="staff_role", values_callable=lambda x: [e.value for e in x]),
        default=StaffRole.STAFF,
        nullable=False
    )
    team_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("teams.id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False
    )
    last_login_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False
    )

    # Relationships
    team: Mapped["Team | None"] = relationship(
        "Team",
        back_populates="members",
    )
    telegram_accounts: Mapped[list["TelegramAccount"]] = relationship(
        "TelegramAccount",
        back_populates="staff",
        cascade="all, delete-orphan"
    )
    audit_logs: Mapped[list["AuditLog"]] = relationship(
        "AuditLog",
        back_populates="staff",
        cascade="all, delete-orphan"
    )
    leads: Mapped[list["Lead"]] = relationship(
        "Lead",
        back_populates="staff"
    )
    lead_notes: Mapped[list["LeadNote"]] = relationship(
        "LeadNote",
        back_populates="staff",
        cascade="all, delete-orphan"
    )
    lead_activities: Mapped[list["LeadActivity"]] = relationship(
        "LeadActivity",
        back_populates="staff"
    )
    follow_ups: Mapped[list["FollowUp"]] = relationship(
        "FollowUp",
        back_populates="staff",
        cascade="all, delete-orphan"
    )
    contact_actions: Mapped[list["TelegramContactAction"]] = relationship(
        "TelegramContactAction",
        back_populates="staff"
    )
    invites: Mapped[list["GroupInvite"]] = relationship(
        "GroupInvite",
        back_populates="staff"
    )
    jobs: Mapped[list["Job"]] = relationship(
        "Job",
        back_populates="staff"
    )

    def __repr__(self) -> str:
        return f"<Staff(id={self.id}, email={self.email}, role={self.role})>"

    @property
    def team_name(self) -> str | None:
        return self.team.name if self.team else None
