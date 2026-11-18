"""Promotion model: marketing content staff send to leads."""
import uuid
from datetime import datetime
from enum import Enum as PyEnum

from sqlalchemy import DateTime, Enum, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class MediaType(str, PyEnum):
    """Promotion media type enumeration."""
    IMAGE = "image"
    AUDIO = "audio"
    VIDEO = "video"
    DOCUMENT = "document"


class Promotion(Base):
    """A reusable promotion: caption + media (posters, voice notes...)."""

    __tablename__ = "promotions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    staff_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("staff.id", ondelete="SET NULL"),
        nullable=True,
    )
    name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        index=True,
    )
    caption: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )
    is_active: Mapped[bool] = mapped_column(
        default=True,
        nullable=False,
    )
    sent_count: Mapped[int] = mapped_column(
        default=0,
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    # Relationships
    media: Mapped[list["PromotionMedia"]] = relationship(
        "PromotionMedia",
        back_populates="promotion",
        cascade="all, delete-orphan",
    )
    staff: Mapped["Staff | None"] = relationship("Staff")

    def __repr__(self) -> str:
        return f"<Promotion(id={self.id}, name={self.name})>"


class PromotionMedia(Base):
    """An uploaded file attached to a promotion (poster image, voice...)."""

    __tablename__ = "promotion_media"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    promotion_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("promotions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    file_path: Mapped[str] = mapped_column(
        String(500),
        nullable=False,  # relative to uploads/, e.g. promotions/<uuid>.jpg
    )
    original_name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    mime_type: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )
    file_size: Mapped[int | None] = mapped_column(
        nullable=True,
    )
    media_type: Mapped[MediaType] = mapped_column(
        Enum(MediaType, name="promotion_media_type", values_callable=lambda x: [e.value for e in x]),
        nullable=False,
    )
    position: Mapped[int] = mapped_column(
        default=0,
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    # Relationships
    promotion: Mapped["Promotion"] = relationship(
        "Promotion",
        back_populates="media",
    )

    @property
    def url(self) -> str:
        return f"/api/files/{self.file_path}"

    def __repr__(self) -> str:
        return f"<PromotionMedia(id={self.id}, name={self.original_name}, type={self.media_type})>"