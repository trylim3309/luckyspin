"""Pydantic schemas for teams."""
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class TeamCreate(BaseModel):
    """Create team request."""
    name: str = Field(..., min_length=1, max_length=100)
    description: str | None = Field(None, max_length=255)


class TeamUpdate(BaseModel):
    """Update team request."""
    name: str | None = Field(None, min_length=1, max_length=100)
    description: str | None = Field(None, max_length=255)


class TeamMemberResponse(BaseModel):
    """Brief staff info inside a team."""
    id: UUID
    full_name: str
    username: str
    role: str
    is_active: bool


class TeamResponse(BaseModel):
    """Team response schema."""
    id: UUID
    name: str
    description: str | None
    members: list[TeamMemberResponse] = []
    member_count: int = 0
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class TeamListResponse(BaseModel):
    """Team list response schema."""
    items: list[TeamResponse]
    total: int