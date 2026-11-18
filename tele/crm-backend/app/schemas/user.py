"""Pydantic schemas for user/staff authentication."""
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field

from app.models.user import StaffRole


# ============ Request Schemas ============

class LoginRequest(BaseModel):
    """Login request schema — accepts username or email."""
    username: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)


class TokenResponse(BaseModel):
    """JWT token response."""
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class StaffCreate(BaseModel):
    """Create new staff request."""
    email: EmailStr
    username: str = Field(..., min_length=3, max_length=50)
    password: str = Field(..., min_length=8)
    full_name: str = Field(..., min_length=1, max_length=255)
    role: StaffRole = StaffRole.STAFF


class StaffUpdate(BaseModel):
    """Update staff request."""
    full_name: str | None = Field(None, min_length=1, max_length=255)
    email: EmailStr | None = None
    username: str | None = Field(None, min_length=3, max_length=50)
    role: StaffRole | None = None
    is_active: bool | None = None
    password: str | None = Field(None, min_length=8)  # admin reset


class PasswordChange(BaseModel):
    """Password change request."""
    current_password: str
    new_password: str = Field(..., min_length=8)


# ============ Response Schemas ============

class StaffResponse(BaseModel):
    """Staff user response schema."""
    id: UUID
    email: str
    username: str
    full_name: str
    role: StaffRole
    team_id: UUID | None = None
    team_name: str | None = None
    is_active: bool
    last_login_at: datetime | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class StaffListResponse(BaseModel):
    """Paginated staff list response."""
    items: list[StaffResponse]
    total: int
    page: int
    page_size: int
    pages: int


class RoleResponse(BaseModel):
    """Role information response."""
    value: str
    label: str


class LoginResponse(BaseModel):
    """Login response with user and token."""
    user: StaffResponse
    token: TokenResponse


class AuthStatusResponse(BaseModel):
    """Authentication status response."""
    authenticated: bool
    user: StaffResponse | None = None
