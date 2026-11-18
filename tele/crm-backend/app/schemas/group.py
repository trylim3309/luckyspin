"""Pydantic schemas for group management."""
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.group import GroupPurpose, GroupType


class TelegramGroupResponse(BaseModel):
    """Telegram group response."""
    id: UUID
    telegram_account_id: UUID
    name: str
    username: str | None
    telegram_group_id: int
    access_hash: str
    type: GroupType
    purpose: GroupPurpose
    member_count: int | None
    description: str | None
    is_verified: bool
    last_fetched_at: datetime | None
    imported_count: int
    members_hidden: bool = False
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class TelegramGroupDetailResponse(BaseModel):
    """Detailed group response with stats."""
    id: UUID
    telegram_account_id: UUID
    account_name: str | None
    name: str
    username: str | None
    telegram_group_id: int
    type: GroupType
    purpose: GroupPurpose
    member_count: int | None
    description: str | None
    is_verified: bool
    last_fetched_at: datetime | None
    imported_count: int
    members_hidden: bool = False
    created_at: datetime

    model_config = {"from_attributes": True}


class TelegramGroupListResponse(BaseModel):
    """Paginated group list response."""
    items: list[TelegramGroupDetailResponse]
    total: int
    page: int
    page_size: int
    pages: int


class GroupUpdateRequest(BaseModel):
    """Update group request."""
    name: str | None = None
    purpose: GroupPurpose | None = None
    description: str | None = None
    company_owned: bool | None = None


class LoadGroupsResponse(BaseModel):
    """Response after loading groups from Telegram."""
    success: bool
    message: str
    groups_loaded: int = 0
    errors: list[str] = []


class ImportMembersResponse(BaseModel):
    """Response after importing members."""
    success: bool
    message: str
    total_members: int = 0
    new_leads: int = 0
    existing_leads: int = 0
    skipped: int = 0
    errors: list[str] = []


class ResolveGroupRequest(BaseModel):
    """Request to resolve a group by link/username."""
    account_id: UUID
    link: str = Field(..., description="Telegram group link or username (e.g., @groupname or https://t.me/joinchat/...)")


class ResolvedGroupResponse(BaseModel):
    """Response containing resolved group info."""
    id: UUID
    telegram_account_id: UUID
    name: str
    username: str | None
    telegram_group_id: int
    type: GroupType
    purpose: GroupPurpose
    member_count: int | None
    description: str | None
    is_verified: bool
    is_new: bool = Field(..., description="Whether this group was newly added to the database")


class ResolveGroupResponse(BaseModel):
    """Response after resolving a group by link."""
    success: bool
    message: str
    group: ResolvedGroupResponse | None = None
    errors: list[str] = []
