"""Job and task models for background operations."""
import uuid
from datetime import datetime
from enum import Enum as PyEnum

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class JobStatus(str, PyEnum):
    """Job status enumeration."""
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    PAUSED = "paused"
    CANCELLED = "cancelled"


class JobType(str, PyEnum):
    """Job type enumeration."""
    IMPORT_MEMBERS = "import_members"
    ADD_CONTACTS = "add_contacts"
    INVITE_TO_GROUP = "invite_to_group"
    SEND_MESSAGES = "send_messages"


class TelegramContactAction(Base):
    """Track Telegram contact addition actions."""

    __tablename__ = "telegram_contact_actions"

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
    telegram_account_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("telegram_accounts.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    staff_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("staff.id", ondelete="SET NULL"),
        nullable=True
    )
    status: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        default="pending"
    )
    result: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True
    )
    error_message: Mapped[str | None] = mapped_column(
        Text,
        nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    # Relationships
    lead: Mapped["Lead"] = relationship(
        "Lead",
        back_populates="contact_actions"
    )
    telegram_account: Mapped["TelegramAccount"] = relationship(
        "TelegramAccount",
        back_populates="contact_actions"
    )
    staff: Mapped["Staff | None"] = relationship(
        "Staff",
        back_populates="contact_actions"
    )

    def __repr__(self) -> str:
        return f"<TelegramContactAction(id={self.id}, lead_id={self.lead_id}, status={self.status})>"


class GroupInvite(Base):
    """Track group invitation actions."""

    __tablename__ = "group_invites"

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
    telegram_group_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("telegram_groups.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    telegram_account_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("telegram_accounts.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    staff_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("staff.id", ondelete="SET NULL"),
        nullable=True
    )
    invite_method: Mapped[str] = mapped_column(
        String(50),
        default="direct_invite"
    )
    status: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        default="pending"
    )
    result: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True
    )
    error_message: Mapped[str | None] = mapped_column(
        Text,
        nullable=True
    )
    invite_link_sent: Mapped[bool] = mapped_column(
        Boolean,
        default=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    # Relationships
    lead: Mapped["Lead"] = relationship(
        "Lead",
        back_populates="group_invites"
    )
    telegram_group: Mapped["TelegramGroup"] = relationship(
        "TelegramGroup"
    )
    telegram_account: Mapped["TelegramAccount"] = relationship(
        "TelegramAccount",
        back_populates="invites"
    )
    staff: Mapped["Staff | None"] = relationship(
        "Staff",
        back_populates="invites"
    )

    def __repr__(self) -> str:
        return f"<GroupInvite(id={self.id}, lead_id={self.lead_id}, status={self.status})>"


class Job(Base):
    """Background job model."""

    __tablename__ = "jobs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )
    job_type: Mapped[JobType] = mapped_column(
        Enum(JobType, name="job_type"),
        nullable=False
    )
    status: Mapped[JobStatus] = mapped_column(
        Enum(JobStatus, name="job_status"),
        default=JobStatus.QUEUED,
        nullable=False
    )
    telegram_account_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("telegram_accounts.id", ondelete="CASCADE"),
        nullable=True
    )
    staff_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("staff.id", ondelete="SET NULL"),
        nullable=True
    )
    total_items: Mapped[int] = mapped_column(
        Integer,
        default=0
    )
    processed_items: Mapped[int] = mapped_column(
        Integer,
        default=0
    )
    successful_items: Mapped[int] = mapped_column(
        Integer,
        default=0
    )
    failed_items: Mapped[int] = mapped_column(
        Integer,
        default=0
    )
    skipped_items: Mapped[int] = mapped_column(
        Integer,
        default=0
    )
    progress_percent: Mapped[int] = mapped_column(
        Integer,
        default=0
    )
    error_message: Mapped[str | None] = mapped_column(
        Text,
        nullable=True
    )
    params: Mapped[dict | None] = mapped_column(
        JSONB,
        nullable=True
    )
    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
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
    items: Mapped[list["JobItem"]] = relationship(
        "JobItem",
        back_populates="job",
        cascade="all, delete-orphan"
    )
    telegram_account: Mapped["TelegramAccount | None"] = relationship(
        "TelegramAccount",
        back_populates="jobs"
    )
    staff: Mapped["Staff | None"] = relationship(
        "Staff",
        back_populates="jobs"
    )

    def __repr__(self) -> str:
        return f"<Job(id={self.id}, type={self.job_type}, status={self.status})>"


class JobItem(Base):
    """Individual items within a job."""

    __tablename__ = "job_items"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("jobs.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    entity_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        nullable=False
    )
    entity_type: Mapped[str] = mapped_column(
        String(50),
        nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(50),
        default="pending"
    )
    result: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True
    )
    error_message: Mapped[str | None] = mapped_column(
        Text,
        nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    # Relationships
    job: Mapped["Job"] = relationship(
        "Job",
        back_populates="items"
    )

    def __repr__(self) -> str:
        return f"<JobItem(id={self.id}, entity_type={self.entity_type}, status={self.status})>"
