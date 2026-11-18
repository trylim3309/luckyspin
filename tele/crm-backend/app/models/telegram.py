"""Telegram account and session models."""
import uuid
from datetime import datetime
from enum import Enum as PyEnum

from sqlalchemy import BigInteger, Boolean, DateTime, Enum, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class TelegramAccountStatus(str, PyEnum):
    """Telegram account connection status."""
    ACTIVE = "active"
    LOGGED_OUT = "logged_out"
    RESTRICTED = "restricted"
    FLOOD_WAIT = "flood_wait"
    ERROR = "error"


class TelegramAccount(Base):
    """Connected Telegram account model."""

    __tablename__ = "telegram_accounts"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )
    staff_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("staff.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    name: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )
    phone_number_encrypted: Mapped[str] = mapped_column(
        Text,
        nullable=False
    )
    username: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True
    )
    telegram_user_id: Mapped[int | None] = mapped_column(
        BigInteger,
        nullable=True,
        index=True
    )
    status: Mapped[TelegramAccountStatus] = mapped_column(
        Enum(TelegramAccountStatus, name="telegram_account_status", values_callable=lambda x: [e.value for e in x]),
        default=TelegramAccountStatus.ERROR,
        nullable=False
    )
    status_message: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True
    )
    flood_wait_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )
    last_active_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )
    connected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
    can_manage_groups: Mapped[bool] = mapped_column(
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
    staff: Mapped["Staff"] = relationship(
        "Staff",
        back_populates="telegram_accounts"
    )
    session: Mapped["TelegramSession"] = relationship(
        "TelegramSession",
        back_populates="telegram_account",
        cascade="all, delete-orphan",
        uselist=False
    )
    groups: Mapped[list["TelegramGroup"]] = relationship(
        "TelegramGroup",
        back_populates="telegram_account",
        cascade="all, delete-orphan"
    )
    contact_actions: Mapped[list["TelegramContactAction"]] = relationship(
        "TelegramContactAction",
        back_populates="telegram_account"
    )
    invites: Mapped[list["GroupInvite"]] = relationship(
        "GroupInvite",
        back_populates="telegram_account"
    )
    jobs: Mapped[list["Job"]] = relationship(
        "Job",
        back_populates="telegram_account"
    )
    lead_contacts: Mapped[list["LeadAccountContact"]] = relationship(
        "LeadAccountContact",
        back_populates="account"
    )

    def __repr__(self) -> str:
        return f"<TelegramAccount(id={self.id}, name={self.name}, status={self.status})>"


class TelegramSession(Base):
    """Encrypted Telegram session data."""

    __tablename__ = "telegram_sessions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )
    telegram_account_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("telegram_accounts.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True
    )
    session_data_encrypted: Mapped[str] = mapped_column(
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
    telegram_account: Mapped["TelegramAccount"] = relationship(
        "TelegramAccount",
        back_populates="session",
        single_parent=True
    )

    def __repr__(self) -> str:
        return f"<TelegramSession(id={self.id}, telegram_account_id={self.telegram_account_id})>"
