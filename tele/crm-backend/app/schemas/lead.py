"""Pydantic schemas for lead management."""
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.lead import LeadStatus, TelegramContactStatus, CompanyGroupStatus


class TagResponse(BaseModel):
    """Tag response."""
    id: UUID
    name: str
    color: str
    description: str | None

    model_config = {"from_attributes": True}


class LeadNoteResponse(BaseModel):
    """Lead note response."""
    id: UUID
    lead_id: UUID
    staff_id: UUID
    staff_name: str | None
    content: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class AccountContactResponse(BaseModel):
    """Which Telegram accounts a lead was added to."""
    account_id: UUID
    account_name: str
    status: str
    added_at: datetime | None

    model_config = {"from_attributes": True}


class LeadNoteCreate(BaseModel):
    """Create note request."""
    content: str = Field(..., min_length=1)


class LeadActivityResponse(BaseModel):
    """Lead activity response."""
    id: UUID
    lead_id: UUID
    staff_id: UUID | None
    staff_name: str | None
    action: str
    details: dict | None
    created_at: datetime

    model_config = {"from_attributes": True}


class LeadResponse(BaseModel):
    """Lead response."""
    id: UUID
    staff_id: UUID | None
    staff_name: str | None
    telegram_account_id: UUID | None
    telegram_user_id: int
    first_name: str | None
    last_name: str | None
    username: str | None
    phone: str | None
    has_phone: bool
    is_bot: bool
    is_verified: bool
    is_premium: bool
    status: LeadStatus
    lead_score: int
    last_active: str | None = None
    last_contacted_at: datetime | None
    last_interaction_at: datetime | None
    telegram_contact_status: TelegramContactStatus
    company_group_status: CompanyGroupStatus
    tags: list[TagResponse] = []
    source_groups: list[str] = []
    account_contacts: list[AccountContactResponse] = []
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class LeadDetailResponse(BaseModel):
    """Detailed lead response with all info."""
    id: UUID
    staff_id: UUID | None
    staff_name: str | None
    telegram_account_id: UUID | None
    telegram_user_id: int
    access_hash: str
    first_name: str | None
    last_name: str | None
    username: str | None
    phone: str | None
    has_phone: bool
    is_bot: bool
    is_verified: bool
    is_premium: bool
    photo_id: str | None
    status: LeadStatus
    lead_score: int
    score_factors: dict | None
    last_active: str | None = None
    last_contacted_at: datetime | None
    last_interaction_at: datetime | None
    telegram_contact_status: TelegramContactStatus
    telegram_contact_added_at: datetime | None
    company_group_status: CompanyGroupStatus
    tags: list[TagResponse] = []
    source_groups: list[str] = []
    account_contacts: list[AccountContactResponse] = []
    notes: list[LeadNoteResponse] = []
    activities: list[LeadActivityResponse] = []
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class LeadListResponse(BaseModel):
    """Paginated lead list response."""
    items: list[LeadResponse]
    total: int
    page: int
    page_size: int
    pages: int


class LeadUpdateRequest(BaseModel):
    """Update lead request."""
    status: LeadStatus | None = None
    staff_id: UUID | None = None


class LeadStatusUpdate(BaseModel):
    """Update lead status."""
    status: LeadStatus


class LeadAssignRequest(BaseModel):
    """Assign lead to staff."""
    staff_id: UUID


class LeadTagRequest(BaseModel):
    """Add/remove tag from lead."""
    tag_ids: list[UUID]


class FollowUpResponse(BaseModel):
    """Follow-up response."""
    id: UUID
    lead_id: UUID
    lead_name: str | None
    staff_id: UUID
    staff_name: str | None
    scheduled_at: datetime
    reason: str
    status: str
    completed_at: datetime | None
    notes: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


class FollowUpCreate(BaseModel):
    """Create follow-up request."""
    lead_id: UUID
    scheduled_at: datetime
    reason: str = Field(..., min_length=1)


class FollowUpUpdate(BaseModel):
    """Update follow-up request."""
    scheduled_at: datetime | None = None
    reason: str | None = None
    status: str | None = None
    notes: str | None = None


class LeadFilterRequest(BaseModel):
    """Filter leads request."""
    search: str | None = None
    status: LeadStatus | None = None
    has_username: bool | None = None
    has_phone: bool | None = None
    is_telegram_contact: bool | None = None
    is_company_group_member: bool | None = None
    source_group_id: UUID | None = None
    staff_id: UUID | None = None
    tag_ids: list[UUID] | None = None
    min_score: int | None = None
    max_score: int | None = None
