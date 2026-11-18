"""Lead model for CRM."""
import uuid
from datetime import datetime
from enum import Enum as PyEnum

from sqlalchemy import BigInteger, Boolean, DateTime, Enum, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class LeadStatus(str, PyEnum):
    """Lead status enumeration."""
    NEW = "new"
    CONTACTED = "contacted"
    INTERESTED = "interested"
    FOLLOW_UP = "follow_up"
    CUSTOMER = "customer"
    NOT_INTERESTED = "not_interested"
    BLOCKED = "blocked"
    ARCHIVED = "archived"


class TelegramContactStatus(str, PyEnum):
    """Telegram contact status."""
    NOT_ADDED = "not_added"
    ADDED = "added"
    ALREADY_CONTACT = "already_contact"
    PRIVACY_RESTRICTED = "privacy_restricted"
    INVALID_USER = "invalid_user"
    ERROR = "error"


class CompanyGroupStatus(str, PyEnum):
    """Company group membership status."""
    NOT_MEMBER = "not_member"
    INVITED = "invited"
    MEMBER = "member"
    LEFT = "left"


class Lead(Base):
    """CRM Lead model."""

    __tablename__ = "leads"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )
    staff_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("staff.id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )
    telegram_account_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("telegram_accounts.id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )

    # Telegram user info
    telegram_user_id: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False,
        index=True,
        unique=True
    )
    access_hash: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )
    first_name: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True
    )
    last_name: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True
    )
    username: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
        index=True
    )
    phone: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
        index=True
    )
    has_phone: Mapped[bool] = mapped_column(
        Boolean,
        default=False
    )

    # Profile flags
    is_bot: Mapped[bool] = mapped_column(
        Boolean,
        default=False
    )
    is_verified: Mapped[bool] = mapped_column(
        Boolean,
        default=False
    )
    is_premium: Mapped[bool] = mapped_column(
        Boolean,
        default=False
    )

    # Profile photo
    photo_id: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True
    )

    # CRM fields
    status: Mapped[LeadStatus] = mapped_column(
        Enum(LeadStatus, name="lead_status", values_callable=lambda x: [e.value for e in x]),
        default=LeadStatus.NEW,
        nullable=False,
        index=True
    )
    lead_score: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False
    )
    last_contacted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )
    last_interaction_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    # Telegram contact status
    telegram_contact_status: Mapped[TelegramContactStatus] = mapped_column(
        Enum(TelegramContactStatus, name="telegram_contact_status", values_callable=lambda x: [e.value for e in x]),
        default=TelegramContactStatus.NOT_ADDED,
        nullable=False
    )
    telegram_contact_added_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    # Company group status
    company_group_status: Mapped[CompanyGroupStatus] = mapped_column(
        Enum(CompanyGroupStatus, name="company_group_status", values_callable=lambda x: [e.value for e in x]),
        default=CompanyGroupStatus.NOT_MEMBER,
        nullable=False
    )

    # Lead score factors stored as JSON
    score_factors: Mapped[dict | None] = mapped_column(
        JSONB,
        nullable=True
    )

    # Telegram presence at import time: online / recently / last_week /
    # last_month / long_ago / hidden. Captured from user.status.
    last_active: Mapped[str | None] = mapped_column(
        String(20),
        index=True,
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
    staff: Mapped["Staff | None"] = relationship(
        "Staff",
        back_populates="leads"
    )
    group_memberships: Mapped[list["GroupMember"]] = relationship(
        "GroupMember",
        back_populates="lead",
        cascade="all, delete-orphan"
    )
    tags: Mapped[list["LeadTag"]] = relationship(
        "LeadTag",
        back_populates="lead",
        cascade="all, delete-orphan"
    )
    notes: Mapped[list["LeadNote"]] = relationship(
        "LeadNote",
        back_populates="lead",
        cascade="all, delete-orphan"
    )
    activities: Mapped[list["LeadActivity"]] = relationship(
        "LeadActivity",
        back_populates="lead",
        cascade="all, delete-orphan"
    )
    follow_ups: Mapped[list["FollowUp"]] = relationship(
        "FollowUp",
        back_populates="lead",
        cascade="all, delete-orphan"
    )
    account_contacts: Mapped[list["LeadAccountContact"]] = relationship(
        "LeadAccountContact",
        back_populates="lead",
        cascade="all, delete-orphan"
    )
    contact_actions: Mapped[list["TelegramContactAction"]] = relationship(
        "TelegramContactAction",
        back_populates="lead",
        cascade="all, delete-orphan"
    )
    group_invites: Mapped[list["GroupInvite"]] = relationship(
        "GroupInvite",
        back_populates="lead",
        cascade="all, delete-orphan"
    )

    @property
    def full_name(self) -> str:
        parts = [self.first_name, self.last_name]
        return " ".join(p for p in parts if p) or "Unknown"

    def __repr__(self) -> str:
        return f"<Lead(id={self.id}, name={self.full_name}, status={self.status})>"


class Tag(Base):
    """Tag for categorizing leads."""

    __tablename__ = "tags"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )
    name: Mapped[str] = mapped_column(
        String(100),
        unique=True,
        nullable=False,
        index=True
    )
    color: Mapped[str] = mapped_column(
        String(7),
        default="#64748b"
    )
    description: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    # Relationships
    leads: Mapped[list["LeadTag"]] = relationship(
        "LeadTag",
        back_populates="tag"
    )

    def __repr__(self) -> str:
        return f"<Tag(id={self.id}, name={self.name})>"


class LeadTag(Base):
    """Many-to-many relationship between leads and tags."""

    __tablename__ = "lead_tags"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )
    lead_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("leads.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    tag_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tags.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    # Relationships
    lead: Mapped["Lead"] = relationship(
        "Lead",
        back_populates="tags"
    )
    tag: Mapped["Tag"] = relationship(
        "Tag",
        back_populates="leads"
    )

    def __repr__(self) -> str:
        return f"<LeadTag(lead_id={self.lead_id}, tag_id={self.tag_id})>"


class LeadNote(Base):
    """Private notes on a lead."""

    __tablename__ = "lead_notes"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )
    lead_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("leads.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    staff_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("staff.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    content: Mapped[str] = mapped_column(
        Text,
        nullable=False
    )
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
    lead: Mapped["Lead"] = relationship(
        "Lead",
        back_populates="notes"
    )
    staff: Mapped["Staff"] = relationship(
        "Staff",
        back_populates="lead_notes"
    )

    def __repr__(self) -> str:
        return f"<LeadNote(id={self.id}, lead_id={self.lead_id})>"


class LeadActivity(Base):
    """Activity timeline for a lead."""

    __tablename__ = "lead_activities"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )
    lead_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("leads.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    staff_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("staff.id", ondelete="SET NULL"),
        nullable=True
    )
    action: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        index=True
    )
    details: Mapped[dict | None] = mapped_column(
        JSONB,
        nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True
    )

    # Relationships
    lead: Mapped["Lead"] = relationship(
        "Lead",
        back_populates="activities"
    )
    staff: Mapped["Staff | None"] = relationship(
        "Staff",
        back_populates="lead_activities"
    )

    def __repr__(self) -> str:
        return f"<LeadActivity(id={self.id}, action={self.action})>"


class FollowUp(Base):
    """Follow-up tasks for leads."""

    __tablename__ = "follow_ups"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )
    lead_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("leads.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    staff_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("staff.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    scheduled_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        index=True
    )
    reason: Mapped[str] = mapped_column(
        Text,
        nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(50),
        default="upcoming",
        nullable=False,
        index=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )
    notes: Mapped[str | None] = mapped_column(
        Text,
        nullable=True
    )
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
    lead: Mapped["Lead"] = relationship(
        "Lead",
        back_populates="follow_ups"
    )
    staff: Mapped["Staff"] = relationship(
        "Staff",
        back_populates="follow_ups"
    )

    def __repr__(self) -> str:
        return f"<FollowUp(id={self.id}, lead_id={self.lead_id}, status={self.status})>"
