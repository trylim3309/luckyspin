"""Leads API endpoints."""
from uuid import UUID
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_client_ip, get_current_user, require_manager_or_admin
from app.models.lead import LeadStatus
from app.models.user import Staff, StaffRole
from app.schemas.lead import (
    LeadResponse,
    LeadDetailResponse,
    LeadListResponse,
    LeadStatusUpdate,
    LeadAssignRequest,
    LeadTagRequest,
    LeadNoteCreate,
    LeadNoteResponse,
    LeadActivityResponse,
    FollowUpResponse,
    FollowUpCreate,
    FollowUpUpdate,
    TagResponse,
    AccountContactResponse,
)
from app.services.lead import LeadService
from app.services.auth import AuthService
from app.database import get_db

router = APIRouter(prefix="/leads", tags=["Leads"])


def lead_to_response(lead) -> LeadResponse:
    """Convert Lead model to response."""
    return LeadResponse(
        id=lead.id,
        staff_id=lead.staff_id,
        staff_name=lead.staff.full_name if lead.staff else None,
        telegram_account_id=lead.telegram_account_id,
        telegram_user_id=lead.telegram_user_id,
        first_name=lead.first_name,
        last_name=lead.last_name,
        username=lead.username,
        phone=lead.phone,
        has_phone=lead.has_phone,
        is_bot=lead.is_bot,
        is_verified=lead.is_verified,
        is_premium=lead.is_premium,
        status=lead.status,
        lead_score=lead.lead_score,
        last_active=lead.last_active,
        last_contacted_at=lead.last_contacted_at,
        last_interaction_at=lead.last_interaction_at,
        telegram_contact_status=lead.telegram_contact_status,
        company_group_status=lead.company_group_status,
        tags=[TagResponse(id=t.tag.id, name=t.tag.name, color=t.tag.color, description=t.tag.description) for t in lead.tags] if lead.tags else [],
        source_groups=[gm.group.name for gm in lead.group_memberships] if lead.group_memberships else [],
        account_contacts=[],
        created_at=lead.created_at,
        updated_at=lead.updated_at
    )


@router.get("", response_model=LeadListResponse)
async def list_leads(
    page: int = 1,
    page_size: int = 20,
    search: str | None = None,
    status: LeadStatus | None = None,
    staff_id: UUID | None = None,
    has_username: bool | None = None,
    has_phone: bool | None = None,
    telegram_filter: str | None = None,
    source_group_id: UUID | None = None,
    last_active: str | None = None,
    account_id: UUID | None = None,
    exclude_group_id: UUID | None = None,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List leads with filters."""
    service = LeadService(db)

    # All users can see all leads (remove restriction for now)
    staff_id = None

    leads, total = service.get_leads(
        page=page,
        page_size=page_size,
        search=search,
        status=status,
        staff_id=staff_id,
        has_username=has_username,
        has_phone=has_phone,
        telegram_filter=telegram_filter,
        source_group_id=source_group_id,
        last_active=last_active,
        account_id=account_id,
        exclude_group_id=exclude_group_id
    )

    pages = (total + page_size - 1) // page_size if total > 0 else 1

    return LeadListResponse(
        items=[lead_to_response(lead) for lead in leads],
        total=total,
        page=page,
        page_size=page_size,
        pages=pages
    )


@router.get("/tags", response_model=list[TagResponse])
async def list_tags(
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List all tags."""
    service = LeadService(db)
    tags = service.get_all_tags()
    return [TagResponse.model_validate(t) for t in tags]


@router.post("/tags", response_model=TagResponse)
async def create_tag(
    name: str,
    color: str = "#64748b",
    description: str | None = None,
    current_user: Staff = Depends(require_manager_or_admin),
    db: Session = Depends(get_db)
):
    """Create a new tag."""
    service = LeadService(db)
    tag = service.create_tag(name=name, color=color, description=description)
    return TagResponse.model_validate(tag)


@router.get("/export")
async def export_leads(
    search: str | None = None,
    status: LeadStatus | None = None,
    staff_id: UUID | None = None,
    has_username: bool | None = None,
    has_phone: bool | None = None,
    telegram_filter: str | None = None,
    source_group_id: UUID | None = None,
    last_active: str | None = None,
    account_id: UUID | None = None,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Export leads as CSV with current filters applied."""
    service = LeadService(db)

    # Get total count first
    _, total = service.get_leads(
        page=1,
        page_size=1,
        search=search,
        status=status,
        staff_id=staff_id,
        has_username=has_username,
        has_phone=has_phone,
        telegram_filter=telegram_filter,
        source_group_id=source_group_id,
        last_active=last_active,
        account_id=account_id
    )

    # Fetch all leads (no limit)
    all_leads = []
    page_size = 5000
    for page in range(1, ((total // page_size) + 2)):  # +2 to handle rounding
        leads_batch, _ = service.get_leads(
            page=page,
            page_size=page_size,
            search=search,
            status=status,
            staff_id=staff_id,
            has_username=has_username,
            has_phone=has_phone,
            telegram_filter=telegram_filter,
            source_group_id=source_group_id,
            last_active=last_active,
            account_id=account_id
        )
        if not leads_batch:
            break
        all_leads.extend(leads_batch)

    # Build CSV with more fields
    csv_lines = [
        "Telegram User ID,First Name,Last Name,Username,Phone,Status,Telegram Contact Status,Company Group Status,Lead Score,Last Active,Last Contacted,Created At,Staff,Source Groups,Tags,Telegram Link"
    ]
    for lead in all_leads:
        staff_name = lead.staff.full_name if lead.staff else ""
        source_groups = "|".join([gm.group.name for gm in lead.group_memberships]) if lead.group_memberships else ""
        tags = "|".join([t.tag.name for t in lead.tags]) if lead.tags else ""
        # Extract just the value from enum fields
        status_val = lead.status.value if lead.status else ""
        telegram_status = lead.telegram_contact_status.value if hasattr(lead.telegram_contact_status, 'value') else str(lead.telegram_contact_status) if lead.telegram_contact_status else ""
        group_status = lead.company_group_status.value if hasattr(lead.company_group_status, 'value') else str(lead.company_group_status) if lead.company_group_status else ""
        # Build Telegram link
        if lead.username:
            telegram_link = f"https://t.me/{lead.username}"
        elif lead.telegram_user_id:
            telegram_link = f"tg://user?id={lead.telegram_user_id}"
        else:
            telegram_link = ""
        csv_lines.append(
            f'"{lead.telegram_user_id or ""}",'
            f'"{lead.first_name or ""}",'
            f'"{lead.last_name or ""}",'
            f'"{"@" + lead.username if lead.username else ""}",'
            f'"{lead.phone or ""}",'
            f'"{status_val}",'
            f'"{telegram_status}",'
            f'"{group_status}",'
            f'"{lead.lead_score or 0}",'
            f'"{lead.last_active or ""}",'
            f'"{lead.last_contacted_at.strftime("%d-%m-%Y") if lead.last_contacted_at else ""}",'
            f'"{lead.created_at.strftime("%d-%m-%Y") if lead.created_at else ""}",'
            f'"{staff_name}",'
            f'"{source_groups}",'
            f'"{tags}",'
            f'"{telegram_link}"'
        )

    csv_content = "\n".join(csv_lines) + "\n"

    # Excel (and most spreadsheet apps) only auto-detect UTF-8 when the file
    # starts with a BOM — without it Khmer/Sinhala/emoji render as mojibake.
    # CRLF line endings are also Excel's native expectation on Windows.
    bom = b"\xef\xbb\xbf"
    csv_bytes = bom + csv_content.replace("\r\n", "\n").replace("\n", "\r\n").encode("utf-8")

    from fastapi.responses import Response
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename=leads_export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"}
    )


@router.get("/{lead_id}", response_model=LeadDetailResponse)
async def get_lead(
    lead_id: UUID,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get lead details."""
    service = LeadService(db)
    lead = service.get_lead(lead_id)

    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    # Staff can only view their own leads
    if current_user.role == StaffRole.STAFF and lead.staff_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    notes = service.get_lead_notes(lead_id)
    activities = service.get_lead_activities(lead_id)

    # Get account contacts - skip for now due to type mismatch
    account_contacts = []

    return LeadDetailResponse(
        id=lead.id,
        staff_id=lead.staff_id,
        staff_name=lead.staff.full_name if lead.staff else None,
        telegram_account_id=lead.telegram_account_id,
        telegram_user_id=lead.telegram_user_id,
        access_hash=lead.access_hash,
        first_name=lead.first_name,
        last_name=lead.last_name,
        username=lead.username,
        phone=lead.phone,
        has_phone=lead.has_phone,
        is_bot=lead.is_bot,
        is_verified=lead.is_verified,
        is_premium=lead.is_premium,
        photo_id=lead.photo_id,
        status=lead.status,
        lead_score=lead.lead_score,
        score_factors=lead.score_factors,
        last_contacted_at=lead.last_contacted_at,
        last_interaction_at=lead.last_interaction_at,
        telegram_contact_status=lead.telegram_contact_status,
        telegram_contact_added_at=lead.telegram_contact_added_at,
        company_group_status=lead.company_group_status,
        tags=[TagResponse(id=t.tag.id, name=t.tag.name, color=t.tag.color, description=t.tag.description) for t in lead.tags] if lead.tags else [],
        source_groups=[gm.group.name for gm in lead.group_memberships] if lead.group_memberships else [],
        account_contacts=[],
        notes=[LeadNoteResponse(
            id=n.id,
            lead_id=n.lead_id,
            staff_id=n.staff_id,
            staff_name=n.staff.full_name if n.staff else None,
            content=n.content,
            created_at=n.created_at,
            updated_at=n.updated_at
        ) for n in notes],
        activities=[LeadActivityResponse(
            id=a.id,
            lead_id=a.lead_id,
            staff_id=a.staff_id,
            staff_name=a.staff.full_name if a.staff else None,
            action=a.action,
            details=a.details,
            created_at=a.created_at
        ) for a in activities],
        created_at=lead.created_at,
        updated_at=lead.updated_at
    )


@router.patch("/{lead_id}/status")
async def update_lead_status(
    lead_id: UUID,
    update: LeadStatusUpdate,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update lead status."""
    service = LeadService(db)
    lead = service.get_lead(lead_id)

    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    if current_user.role == StaffRole.STAFF and lead.staff_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    lead = service.update_lead_status(lead, update.status)

    service.log_activity(
        lead=lead,
        action="status_changed",
        staff=current_user,
        details={"new_status": update.status.value}
    )

    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="update_lead_status",
        entity_type="lead",
        entity_id=lead_id,
        details={"status": update.status.value},
        ip_address=get_client_ip(request)
    )

    return lead_to_response(lead)


@router.patch("/{lead_id}/assign")
async def assign_lead(
    lead_id: UUID,
    update: LeadAssignRequest,
    request: Request,
    current_user: Staff = Depends(require_manager_or_admin),
    db: Session = Depends(get_db)
):
    """Assign lead to staff."""
    service = LeadService(db)
    lead = service.get_lead(lead_id)

    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    lead = service.assign_lead_to_staff(lead, update.staff_id)

    service.log_activity(
        lead=lead,
        action="assigned",
        staff=current_user,
        details={"assigned_to": str(update.staff_id)}
    )

    return lead_to_response(lead)


@router.patch("/{lead_id}/tags")
async def update_lead_tags(
    lead_id: UUID,
    update: LeadTagRequest,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update lead tags."""
    service = LeadService(db)
    lead = service.get_lead(lead_id)

    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    if current_user.role == StaffRole.STAFF and lead.staff_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    # This is simplified - in production you'd sync properly
    for tag_id in update.tag_ids:
        service.add_tag(lead, tag_id)

    return lead_to_response(lead)


@router.post("/{lead_id}/notes", response_model=LeadNoteResponse)
async def add_lead_note(
    lead_id: UUID,
    note_data: LeadNoteCreate,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Add a note to a lead."""
    service = LeadService(db)
    lead = service.get_lead(lead_id)

    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    if current_user.role == StaffRole.STAFF and lead.staff_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    note = service.add_note(lead, current_user, note_data.content)

    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="add_lead_note",
        entity_type="lead",
        entity_id=lead_id,
        ip_address=get_client_ip(request)
    )

    return LeadNoteResponse(
        id=note.id,
        lead_id=note.lead_id,
        staff_id=note.staff_id,
        staff_name=current_user.full_name,
        content=note.content,
        created_at=note.created_at,
        updated_at=note.updated_at
    )


@router.get("/{lead_id}/activities", response_model=list[LeadActivityResponse])
async def get_lead_activities(
    lead_id: UUID,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get lead activity timeline."""
    service = LeadService(db)
    lead = service.get_lead(lead_id)

    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    activities = service.get_lead_activities(lead_id)

    return [LeadActivityResponse(
        id=a.id,
        lead_id=a.lead_id,
        staff_id=a.staff_id,
        staff_name=a.staff.full_name if a.staff else None,
        action=a.action,
        details=a.details,
        created_at=a.created_at
    ) for a in activities]


# Follow-ups
@router.get("/follow-ups", response_model=list[FollowUpResponse])
async def list_follow_ups(
    status: str | None = None,
    upcoming: bool = False,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List follow-ups."""
    service = LeadService(db)

    # Staff sees only their follow-ups
    staff_id = current_user.id if current_user.role == StaffRole.STAFF else None

    follow_ups = service.get_follow_ups(
        staff_id=staff_id,
        status=status,
        upcoming=upcoming
    )

    return [FollowUpResponse(
        id=f.id,
        lead_id=f.lead_id,
        lead_name=f.lead.full_name if f.lead else None,
        staff_id=f.staff_id,
        staff_name=f.staff.full_name if f.staff else None,
        scheduled_at=f.scheduled_at,
        reason=f.reason,
        status=f.status,
        completed_at=f.completed_at,
        notes=f.notes,
        created_at=f.created_at
    ) for f in follow_ups]


@router.post("/follow-ups", response_model=FollowUpResponse)
async def create_follow_up(
    follow_up_data: FollowUpCreate,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Create a follow-up."""
    service = LeadService(db)
    lead = service.get_lead(follow_up_data.lead_id)

    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    follow_up = service.create_follow_up(
        lead=lead,
        staff=current_user,
        scheduled_at=follow_up_data.scheduled_at,
        reason=follow_up_data.reason
    )

    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="create_follow_up",
        entity_type="follow_up",
        entity_id=follow_up.id,
        details={"lead_id": str(follow_up_data.lead_id)},
        ip_address=get_client_ip(request)
    )

    return FollowUpResponse(
        id=follow_up.id,
        lead_id=follow_up.lead_id,
        lead_name=lead.full_name,
        staff_id=follow_up.staff_id,
        staff_name=current_user.full_name,
        scheduled_at=follow_up.scheduled_at,
        reason=follow_up.reason,
        status=follow_up.status,
        completed_at=follow_up.completed_at,
        notes=follow_up.notes,
        created_at=follow_up.created_at
    )


@router.patch("/follow-ups/{follow_up_id}", response_model=FollowUpResponse)
async def update_follow_up(
    follow_up_id: UUID,
    update: FollowUpUpdate,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update a follow-up."""
    from app.models.lead import FollowUp

    follow_up = db.query(FollowUp).filter(FollowUp.id == follow_up_id).first()

    if not follow_up:
        raise HTTPException(status_code=404, detail="Follow-up not found")

    if update.scheduled_at:
        follow_up.scheduled_at = update.scheduled_at
    if update.reason:
        follow_up.reason = update.reason
    if update.status:
        if update.status == "completed":
            follow_up.completed_at = datetime.utcnow()
        follow_up.status = update.status
    if update.notes is not None:
        follow_up.notes = update.notes

    db.commit()
    db.refresh(follow_up)

    return FollowUpResponse(
        id=follow_up.id,
        lead_id=follow_up.lead_id,
        lead_name=follow_up.lead.full_name if follow_up.lead else None,
        staff_id=follow_up.staff_id,
        staff_name=follow_up.staff.full_name if follow_up.staff else None,
        scheduled_at=follow_up.scheduled_at,
        reason=follow_up.reason,
        status=follow_up.status,
        completed_at=follow_up.completed_at,
        notes=follow_up.notes,
        created_at=follow_up.created_at
    )


class CleanupLeadsQuery(BaseModel):
    """Query params for cleanup endpoint."""
    mode: str = "delete"  # "delete" or "archive"


class CleanupLeadsResponse(BaseModel):
    """Response for cleanup endpoint."""
    success: bool
    message: str
    cleaned_count: int
    mode: str


@router.post("/cleanup-invalid", response_model=CleanupLeadsResponse)
async def cleanup_invalid_leads(
    query: CleanupLeadsQuery = Depends(),
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Remove leads with invalid Telegram status (Restricted, Deleted, Error).
    This cleans up leads that can no longer be added as contacts.
    """
    # Only managers and admins can cleanup
    if current_user.role == StaffRole.STAFF:
        raise HTTPException(status_code=403, detail="Only managers can cleanup leads")

    if query.mode not in ["delete", "archive"]:
        raise HTTPException(status_code=400, detail="Mode must be 'delete' or 'archive'")

    service = LeadService(db)
    result = service.cleanup_invalid_leads(mode=query.mode)

    action = "Deleted" if query.mode == "delete" else "Archived"
    return CleanupLeadsResponse(
        success=True,
        message=f"{action} {result['cleaned_count']} invalid leads",
        cleaned_count=result["cleaned_count"],
        mode=query.mode
    )
