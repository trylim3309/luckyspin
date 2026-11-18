"""Pydantic schemas for Telegram account management."""
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.telegram import TelegramAccountStatus


# ============ Request Schemas ============

class TelegramAccountCreate(BaseModel):
    """Create new Telegram account request."""
    name: str = Field(..., min_length=1, max_length=255)
    phone_number: str = Field(..., min_length=1, max_length=20)


class TelegramAccountUpdate(BaseModel):
    """Update Telegram account request."""
    name: str | None = Field(None, min_length=1, max_length=255)
    can_manage_groups: bool | None = None


class SendCodeRequest(BaseModel):
    """Request to send OTP code."""
    phone_number: str | None = Field(None, min_length=1, max_length=20)


class VerifyCodeRequest(BaseModel):
    """Verify OTP code request."""
    code: str = Field(..., min_length=1)
    password: str | None = Field(None, max_length=255)  # 2FA password if required


# ============ Response Schemas ============

class TelegramSessionResponse(BaseModel):
    """Telegram session info (no sensitive data exposed)."""
    has_session: bool
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = {"from_attributes": True}


class TelegramAccountResponse(BaseModel):
    """Telegram account response."""
    id: UUID
    staff_id: UUID
    name: str
    phone_number_encrypted: str  # Never expose decrypted phone
    username: str | None
    telegram_user_id: int | None
    status: TelegramAccountStatus
    status_message: str | None
    flood_wait_until: datetime | None
    last_active_at: datetime | None
    connected_at: datetime
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class TelegramAccountDetailResponse(BaseModel):
    """Detailed Telegram account response with session status."""
    id: UUID
    staff_id: UUID
    name: str
    phone_masked: str  # Partially masked phone number
    username: str | None
    telegram_user_id: int | None
    status: TelegramAccountStatus
    status_message: str | None
    flood_wait_until: datetime | None
    last_active_at: datetime | None
    connected_at: datetime
    has_active_session: bool
    can_manage_groups: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class TelegramAccountListResponse(BaseModel):
    """Paginated Telegram account list response."""
    items: list[TelegramAccountDetailResponse]
    total: int
    page: int
    page_size: int
    pages: int


class SendCodeResponse(BaseModel):
    """Response after sending OTP code."""
    success: bool
    message: str
    phone_code_hash: str | None = None  # Required for verification


class VerifyCodeResponse(BaseModel):
    """Response after verifying OTP code."""
    success: bool
    message: str
    requires_2fa: bool = False
    telegram_user_id: int | None = None
    username: str | None = None


class LogoutResponse(BaseModel):
    """Logout from Telegram account response."""
    success: bool
    message: str
