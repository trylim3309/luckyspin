"""Activity Logs API endpoints."""
from datetime import datetime, timedelta
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database import get_db
from app.models.audit import AuditLog
from app.models.user import Staff, StaffRole

router = APIRouter(prefix="/activity-logs", tags=["Activity Logs"])


class AuditLogResponse(BaseModel):
    id: UUID
    staff_id: Optional[UUID]
    staff_name: Optional[str]
    action: str
    entity_type: Optional[str]
    entity_id: Optional[UUID]
    details: Optional[dict]
    ip_address: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


class AuditLogListResponse(BaseModel):
    items: list[AuditLogResponse]
    total: int
    page: int
    page_size: int
    pages: int


@router.get("", response_model=AuditLogListResponse)
async def list_activity_logs(
    page: int = 1,
    page_size: int = 50,
    action: Optional[str] = None,
    entity_type: Optional[str] = None,
    staff_id: Optional[UUID] = None,
    days: Optional[int] = None,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    List activity logs with optional filters.
    Managers and admins can see all logs. Staff can only see their own.
    """
    query = db.query(AuditLog)

    # Staff can only see their own logs
    if current_user.role == StaffRole.STAFF:
        staff_id_filter = current_user.id
        query = query.filter(AuditLog.staff_id == staff_id_filter)
    elif staff_id:
        # Managers/admins can filter by staff
        query = query.filter(AuditLog.staff_id == staff_id)

    # Action filter
    if action:
        query = query.filter(AuditLog.action == action)

    # Entity type filter
    if entity_type:
        query = query.filter(AuditLog.entity_type == entity_type)

    # Days filter (last N days)
    if days:
        cutoff = datetime.utcnow() - timedelta(days=days)
        query = query.filter(AuditLog.created_at >= cutoff)

    # Total count
    total = query.count()

    # Pagination
    offset = (page - 1) * page_size
    logs = query.order_by(AuditLog.created_at.desc()).offset(offset).limit(page_size).all()

    # Build response
    items = []
    for log in logs:
        staff_name = None
        if log.staff:
            staff_name = log.staff.full_name

        items.append(AuditLogResponse(
            id=log.id,
            staff_id=log.staff_id,
            staff_name=staff_name,
            action=log.action,
            entity_type=log.entity_type,
            entity_id=log.entity_id,
            details=log.details,
            ip_address=log.ip_address,
            created_at=log.created_at
        ))

    pages = (total + page_size - 1) // page_size if total > 0 else 1

    return AuditLogListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        pages=pages
    )


@router.get("/actions")
async def list_action_types(
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List distinct action types for filtering."""
    from sqlalchemy import distinct
    actions = db.query(distinct(AuditLog.action)).filter(
        AuditLog.action.isnot(None)
    ).all()
    return {"actions": [a[0] for a in actions]}
