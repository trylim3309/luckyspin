"""Lead-TelegramAccount contact tracking."""
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import Column, String, DateTime, ForeignKey, Enum as SQLEnum
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.database import Base


class LeadAccountContact(Base):
    """Tracks which Telegram account a lead was added to."""

    __tablename__ = "lead_account_contacts"

    id = Column(String, primary_key=True)
    lead_id = Column(UUID(as_uuid=True), ForeignKey("leads.id"), nullable=False)
    telegram_account_id = Column(UUID(as_uuid=True), ForeignKey("telegram_accounts.id"), nullable=False)
    status = Column(String, nullable=False, default="added")  # added, failed, etc.
    error_message = Column(String, nullable=True)
    added_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    # Relationships
    lead = relationship("Lead", back_populates="account_contacts")
    account = relationship("TelegramAccount")

    def __repr__(self):
        return f"<LeadAccountContact {self.lead_id} -> {self.telegram_account_id} ({self.status})>"
