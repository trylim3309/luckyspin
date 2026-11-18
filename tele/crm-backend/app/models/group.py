"""Telegram group models for source and destination groups."""
import uuid
from datetime import datetime
from enum import Enum as PyEnum

from sqlalchemy import BigInteger, Boolean, DateTime, Enum, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class GroupType(str, PyEnum):
    """Group type enumeration."""
    GROUP = "group"
    SUPERGROUP = "supergroup"
    CHANNEL = "channel"


class GroupPurpose(str, PyEnum):
    """Group purpose enumeration."""
    SOURCE = "source"
    DESTINATION = "destination"
    BOTH = "both"


class TelegramGroup(Base):
    """Telegram group/supergroup/channel model."""

    __tablename__ = "telegram_groups"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )
    telegram_account_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("telegram_accounts.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    name: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )
    username: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
        index=True
    )
    telegram_group_id: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False,
        index=True
    )
    access_hash: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )
    type: Mapped[GroupType] = mapped_column(
        Enum(GroupType, name="group_type", values_callable=lambda x: [e.value for e in x]),
        default=GroupType.GROUP,
        nullable=False
    )
    purpose: Mapped[GroupPurpose] = mapped_column(
        Enum(GroupPurpose, name="group_purpose", values_callable=lambda x: [e.value for e in x]),
        default=GroupPurpose.SOURCE,
        nullable=False
    )
    member_count: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True
    )
    description: Mapped[str | None] = mapped_column(
        Text,
        nullable=True
    )
    is_verified: Mapped[bool] = mapped_column(
        Boolean,
        default=False
    )
    last_fetched_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )
    imported_count: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False
    )
    members_hidden: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False
    )
    company_owned: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False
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
    telegram_account: Mapped["TelegramAccount"] = relationship(
        "TelegramAccount",
        back_populates="groups"
    )
    group_members: Mapped[list["GroupMember"]] = relationship(
        "GroupMember",
        back_populates="group",
        cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:
        return f"<TelegramGroup(id={self.id}, name={self.name}, purpose={self.purpose})>"


class GroupMember(Base):
    """Track which group a lead was imported from."""

    __tablename__ = "group_members"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )
    group_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("telegram_groups.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    lead_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("leads.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    # Relationships
    group: Mapped["TelegramGroup"] = relationship(
        "TelegramGroup",
        back_populates="group_members"
    )
    lead: Mapped["Lead"] = relationship(
        "Lead",
        back_populates="group_memberships"
    )

    def __repr__(self) -> str:
        return f"<GroupMember(group_id={self.group_id}, lead_id={self.lead_id})>"
