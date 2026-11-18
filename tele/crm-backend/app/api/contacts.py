"""Contacts API endpoints for lead contact management."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_client_ip, get_current_user
from app.models.user import Staff, StaffRole
from app.models.telegram import TelegramAccount, TelegramAccountStatus
from app.models.lead import Lead
from app.models.group import TelegramGroup
from app.schemas.lead import LeadResponse
from app.services.contact import ContactService
from app.services.auth import AuthService
from app.database import get_db

router = APIRouter(prefix="/contacts", tags=["Contacts"])


@router.post("/leads/{lead_id}/add")
async def add_telegram_contact(
    lead_id: UUID,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Add a lead as Telegram contact."""
    from app.services.lead import LeadService

    lead_service = LeadService(db)
    lead = lead_service.get_lead(lead_id)

    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    # Get the first active Telegram account for this user
    account = db.query(TelegramAccount).filter(
        TelegramAccount.staff_id == current_user.id,
        TelegramAccount.status == "active"
    ).first()

    if not account:
        # Try any active account
        account = db.query(TelegramAccount).filter(
            TelegramAccount.status == "active"
        ).first()

    if not account:
        raise HTTPException(status_code=400, detail="No active Telegram account available")

    contact_service = ContactService(db)
    action = await contact_service.add_contact(lead, account, current_user.id)

    # Log activity
    lead_service.log_activity(
        lead=lead,
        action="contact_added",
        staff=current_user,
        details={"result": action.result}
    )

    # Audit log
    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="add_telegram_contact",
        entity_type="lead",
        entity_id=lead_id,
        details={"result": action.result, "account_id": str(account.id)},
        ip_address=get_client_ip(request)
    )

    return {
        "success": action.status == "completed",
        "result": action.result,
        "message": action.error_message or action.result
    }


class BulkAddContactsRequest(BaseModel):
    """Request to add multiple leads as contacts."""
    lead_ids: list[UUID]
    account_id: UUID | None = None


class BulkAddContactsResponse(BaseModel):
    """Response for bulk add contacts."""
    success: bool
    message: str
    total: int
    added: int
    already_contact: int
    failed: int
    results: list[dict]


@router.post("/leads/bulk-add", response_model=BulkAddContactsResponse)
async def bulk_add_telegram_contacts(
    request_data: BulkAddContactsRequest,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Add multiple leads as Telegram contacts with rate limiting protection."""
    from app.services.lead import LeadService
    import asyncio

    lead_service = LeadService(db)

    # Get account
    account_id = request_data.account_id
    if account_id:
        account = db.query(TelegramAccount).filter(
            TelegramAccount.id == account_id,
            TelegramAccount.status == "active"
        ).first()
    else:
        # Try to find any active account
        account = db.query(TelegramAccount).filter(
            TelegramAccount.status == "active"
        ).first()

    if not account:
        raise HTTPException(status_code=400, detail="No active Telegram account available")

    # Check if account is in flood wait
    if account.status == TelegramAccountStatus.FLOOD_WAIT:
        raise HTTPException(status_code=429, detail="Account is in flood wait. Please wait and try again later.")

    contact_service = ContactService(db)

    total = len(request_data.lead_ids)
    added = 0
    already_contact = 0
    failed = 0
    results = []

    for lead_id in request_data.lead_ids:
        lead = lead_service.get_lead(lead_id)
        if not lead:
            failed += 1
            results.append({"lead_id": str(lead_id), "result": "not_found"})
            continue

        action = await contact_service.add_contact(lead, account, current_user.id)

        # Check for flood wait - stop processing if triggered
        if action.result == "flood_wait":
            results.append({"lead_id": str(lead_id), "result": "flood_wait", "message": action.error_message})
            failed += 1
            break

        if action.status == "completed":
            if action.result == "success":
                added += 1
            elif action.result == "already_contact":
                already_contact += 1
            else:
                failed += 1
            results.append({"lead_id": str(lead_id), "result": action.result, "message": action.error_message})
        else:
            failed += 1
            results.append({"lead_id": str(lead_id), "result": "failed", "message": action.error_message})

        # Safety: delay between each contact add to avoid rate limits (1 second)
        await asyncio.sleep(1)

    # Audit log
    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="bulk_add_contacts",
        entity_type="leads",
        entity_id=None,
        details={"total": total, "added": added, "already_contact": already_contact, "failed": failed, "account_id": str(account.id)},
        ip_address=get_client_ip(request)
    )

    return BulkAddContactsResponse(
        success=(added + already_contact) > 0,
        message=f"Added {added}, already contact {already_contact}, failed {failed}",
        total=total,
        added=added,
        already_contact=already_contact,
        failed=failed,
        results=results
    )


@router.post("/leads/{lead_id}/invite/{group_id}")
async def invite_to_group(
    lead_id: UUID,
    group_id: UUID,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Invite a lead to a Telegram group."""
    from app.services.lead import LeadService

    lead_service = LeadService(db)
    lead = lead_service.get_lead(lead_id)

    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    group_service = None
    from app.services.group import GroupService
    group_service = GroupService(db)
    group = group_service.get_group(group_id)

    if not group:
        raise HTTPException(status_code=404, detail="Group not found")

    # Get an active Telegram account
    account = db.query(TelegramAccount).filter(
        TelegramAccount.status == "active"
    ).first()

    if not account:
        raise HTTPException(status_code=400, detail="No active Telegram account available")

    contact_service = ContactService(db)
    invite = await contact_service.invite_to_group(lead, group, account, current_user.id)

    # Log activity
    lead_service.log_activity(
        lead=lead,
        action="invited_to_group",
        staff=current_user,
        details={"result": invite.result, "group": group.name}
    )

    # Audit log
    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="invite_to_group",
        entity_type="lead",
        entity_id=lead_id,
        details={"result": invite.result, "group_id": str(group_id)},
        ip_address=get_client_ip(request)
    )

    return {
        "success": invite.status == "completed",
        "result": invite.result,
        "invite_method": invite.invite_method,
        "message": invite.error_message or invite.result
    }


@router.post("/leads/bulk-add")
async def bulk_add_contacts(
    lead_ids: list[UUID],
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Add multiple leads as Telegram contacts."""
    from app.services.lead import LeadService

    if len(lead_ids) > 100:
        raise HTTPException(status_code=400, detail="Maximum 100 leads per batch")

    lead_service = LeadService(db)
    contact_service = ContactService(db)

    # Get an active Telegram account
    account = db.query(TelegramAccount).filter(
        TelegramAccount.status == "active"
    ).first()

    if not account:
        raise HTTPException(status_code=400, detail="No active Telegram account available")

    results = []
    for lead_id in lead_ids:
        lead = lead_service.get_lead(lead_id)
        if lead:
            action = await contact_service.add_contact(lead, account, current_user.id)
            results.append({
                "lead_id": str(lead_id),
                "result": action.result,
                "success": action.status == "completed"
            })

    return {"results": results}
