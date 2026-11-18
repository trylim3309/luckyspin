"""Groups API endpoints."""
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_client_ip, get_current_user, require_manager_or_admin
from app.models.group import GroupPurpose, TelegramGroup
from app.models.user import Staff, StaffRole
from app.models.telegram import TelegramAccount, TelegramAccountStatus
from app.schemas.group import (
    GroupUpdateRequest,
    LoadGroupsResponse,
    ResolveGroupRequest,
    ResolveGroupResponse,
    ResolvedGroupResponse,
    TelegramGroupDetailResponse,
    TelegramGroupListResponse,
    TelegramGroupResponse,
)
from app.schemas.group import ImportMembersResponse
from app.services.group import GroupService
from app.services.auth import AuthService
from app.database import get_db
from app.config import Settings as AppSettings
from app.core.fs import SESSION_DIR

settings = AppSettings()

router = APIRouter(prefix="/groups", tags=["Groups"])


@router.post("/{group_id}/refresh-member-count")
async def refresh_group_member_count(
    group_id: UUID,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Refresh the member count for a group from Telegram."""
    from app.services.telegram import TelegramService

    group_service = GroupService(db)
    group = group_service.get_group(group_id)

    if not group:
        raise HTTPException(status_code=404, detail="Group not found")

    telegram_service = TelegramService(db)
    account = telegram_service.get_account(group.telegram_account_id)

    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.status.value != "active":
        raise HTTPException(status_code=400, detail="Account is not active")

    if not account.session:
        raise HTTPException(status_code=400, detail="Account has no session")

    from telethon import TelegramClient
    client = TelegramClient(
        f"{SESSION_DIR}/{account.id}",
        settings.telegram_api_id,
        settings.telegram_api_hash
    )

    try:
        await client.start()
        await client.connect()

        entity = await client.get_entity(group.telegram_group_id)

        # Try multiple attributes as they may differ by entity type
        member_count = (
            getattr(entity, 'participants_count', None) or
            getattr(entity, 'participant_count', None) or
            getattr(entity, 'members_count', None) or
            getattr(entity, 'megagroup_member_count', None)
        )

        # If member_count is still None, try GetFullChannelRequest for supergroups/channels
        if member_count is None:
            from telethon.tl.functions.channels import GetFullChannelRequest
            try:
                full = await client(GetFullChannelRequest(channel=entity))
                if hasattr(full, 'full_chat') and full.full_chat:
                    member_count = getattr(full.full_chat, 'participants_count', None)
            except Exception:
                pass

        group.member_count = member_count
        group.last_fetched_at = datetime.now(timezone.utc)
        db.commit()

        return {
            "success": True,
            "member_count": member_count,
            "message": f"Member count: {member_count}"
        }
    except Exception as e:
        return {
            "success": False,
            "member_count": None,
            "message": f"Error: {str(e)[:100]}"
        }
    finally:
        await client.disconnect()


@router.post("/{group_id}/refresh-info")
async def refresh_group_info(
    group_id: UUID,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Refresh all group info from Telegram (name, username, member count, description)."""
    from app.services.telegram import TelegramService

    group_service = GroupService(db)
    group = group_service.get_group(group_id)

    if not group:
        raise HTTPException(status_code=404, detail="Group not found")

    telegram_service = TelegramService(db)
    account = telegram_service.get_account(group.telegram_account_id)

    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.status.value != "active":
        raise HTTPException(status_code=400, detail="Account is not active")

    if not account.session:
        raise HTTPException(status_code=400, detail="Account has no session")

    from telethon import TelegramClient
    client = TelegramClient(
        f"{SESSION_DIR}/{account.id}",
        settings.telegram_api_id,
        settings.telegram_api_hash
    )

    try:
        await client.start()
        await client.connect()

        entity = await client.get_entity(group.telegram_group_id)

        # Try multiple attributes as they may differ by entity type
        member_count = (
            getattr(entity, 'participants_count', None) or
            getattr(entity, 'participant_count', None) or
            getattr(entity, 'members_count', None) or
            getattr(entity, 'megagroup_member_count', None)
        )

        # If member_count is still None, try GetFullChannelRequest for supergroups/channels
        if member_count is None:
            from telethon.tl.functions.channels import GetFullChannelRequest
            try:
                full = await client(GetFullChannelRequest(channel=entity))
                if hasattr(full, 'full_chat') and full.full_chat:
                    member_count = getattr(full.full_chat, 'participants_count', None)
            except Exception:
                pass

        # Update all fields
        group.name = getattr(entity, 'title', group.name)
        group.username = getattr(entity, 'username', None)
        group.member_count = member_count
        group.description = getattr(entity, 'about', None)
        group.is_verified = getattr(entity, 'verified', False)
        group.last_fetched_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(group)

        return {
            "success": True,
            "message": f"Updated: {group.name}",
            "username": group.username,
            "member_count": group.member_count
        }
    except Exception as e:
        return {
            "success": False,
            "message": f"Error: {str(e)[:100]}"
        }
    finally:
        await client.disconnect()


@router.get("", response_model=TelegramGroupListResponse)
async def list_groups(
    page: int = 1,
    page_size: int = 20,
    purpose: GroupPurpose | None = None,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List all Telegram groups."""
    service = GroupService(db)

    if purpose == GroupPurpose.SOURCE:
        groups = service.get_source_groups()
    elif purpose == GroupPurpose.DESTINATION:
        groups = service.get_destination_groups()
    else:
        query = db.query(TelegramGroup)
        if current_user.role == StaffRole.STAFF:
            # Staff can only see groups from their own Telegram accounts
            query = query.join(TelegramGroup.telegram_account).filter(
                TelegramAccount.staff_id == current_user.id
            )
        groups = query.order_by(TelegramGroup.name).all()

    total = len(groups)
    pages = (total + page_size - 1) // page_size if total > 0 else 1
    start = (page - 1) * page_size
    end = start + page_size

    items = []
    for g in groups[start:end]:
        items.append(TelegramGroupDetailResponse(
            id=g.id,
            telegram_account_id=g.telegram_account_id,
            account_name=g.telegram_account.name if g.telegram_account else None,
            name=g.name,
            username=g.username,
            telegram_group_id=g.telegram_group_id,
            type=g.type,
            purpose=g.purpose,
            member_count=g.member_count,
            description=g.description,
            is_verified=g.is_verified,
            last_fetched_at=g.last_fetched_at,
            imported_count=g.imported_count,
            members_hidden=g.members_hidden,
            created_at=g.created_at
        ))

    return TelegramGroupListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        pages=pages
    )


@router.get("/company", response_model=TelegramGroupListResponse)
async def list_company_groups(
    page: int = 1,
    page_size: int = 100,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List company-owned groups only."""
    query = db.query(TelegramGroup).filter(TelegramGroup.company_owned == True)

    if current_user.role == StaffRole.STAFF:
        query = query.join(TelegramGroup.telegram_account).filter(
            TelegramGroup.telegram_account_id.in_(
                db.query(TelegramGroup.telegram_account_id).join(Staff).filter(
                    Staff.id == current_user.id
                )
            )
        )

    groups = query.order_by(TelegramGroup.created_at.desc()).all()

    total = len(groups)
    pages = (total + page_size - 1) // page_size if total > 0 else 1
    start = (page - 1) * page_size
    end = start + page_size

    items = []
    for g in groups[start:end]:
        items.append(TelegramGroupDetailResponse(
            id=g.id,
            telegram_account_id=g.telegram_account_id,
            account_name=g.telegram_account.name if g.telegram_account else None,
            name=g.name,
            username=g.username,
            telegram_group_id=g.telegram_group_id,
            type=g.type,
            purpose=g.purpose,
            member_count=g.member_count,
            description=g.description,
            is_verified=g.is_verified,
            last_fetched_at=g.last_fetched_at,
            imported_count=g.imported_count,
            members_hidden=g.members_hidden,
            created_at=g.created_at
        ))

    return TelegramGroupListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        pages=pages
    )


@router.get("/{group_id}", response_model=TelegramGroupDetailResponse)
async def get_group(
    group_id: UUID,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get a specific group."""
    service = GroupService(db)
    group = service.get_group(group_id)

    if not group:
        raise HTTPException(status_code=404, detail="Group not found")

    return TelegramGroupDetailResponse(
        id=group.id,
        telegram_account_id=group.telegram_account_id,
        account_name=group.telegram_account.name if group.telegram_account else None,
        name=group.name,
        username=group.username,
        telegram_group_id=group.telegram_group_id,
        type=group.type,
        purpose=group.purpose,
        member_count=group.member_count,
        description=group.description,
        is_verified=group.is_verified,
        last_fetched_at=group.last_fetched_at,
        imported_count=group.imported_count,
        created_at=group.created_at
    )


@router.get("/{group_id}/member-ids")
async def get_group_member_ids(
    group_id: UUID,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get IDs of leads that are already members of this group."""
    service = GroupService(db)
    group = service.get_group(group_id)

    if not group:
        raise HTTPException(status_code=404, detail="Group not found")

    member_ids = []
    return {"member_ids": member_ids}


@router.patch("/{group_id}", response_model=TelegramGroupResponse)
async def update_group(
    group_id: UUID,
    update_data: GroupUpdateRequest,
    request: Request,
    current_user: Staff = Depends(require_manager_or_admin),
    db: Session = Depends(get_db)
):
    """Update a group (purpose, name, description)."""
    service = GroupService(db)
    group = service.get_group(group_id)

    if not group:
        raise HTTPException(status_code=404, detail="Group not found")

    if update_data.name is not None:
        group.name = update_data.name
    if update_data.purpose is not None:
        group.purpose = update_data.purpose
    if update_data.description is not None:
        group.description = update_data.description
    if update_data.company_owned is not None:
        group.company_owned = update_data.company_owned

    db.commit()
    db.refresh(group)

    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="update_group",
        entity_type="telegram_group",
        entity_id=group.id,
        details={"name": group.name, "purpose": group.purpose.value},
        ip_address=get_client_ip(request)
    )

    return TelegramGroupResponse.model_validate(group)


@router.delete("/{group_id}")
async def delete_group(
    group_id: UUID,
    request: Request,
    current_user: Staff = Depends(require_manager_or_admin),
    db: Session = Depends(get_db)
):
    """Delete a group."""
    service = GroupService(db)
    group = service.get_group(group_id)

    if not group:
        raise HTTPException(status_code=404, detail="Group not found")

    db.delete(group)
    db.commit()

    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="delete_group",
        entity_type="telegram_group",
        entity_id=group_id,
        details={"name": group.name},
        ip_address=get_client_ip(request)
    )

    return {"message": "Group deleted successfully"}


@router.post("/resolve", response_model=ResolveGroupResponse)
async def resolve_group_by_link(
    request_data: ResolveGroupRequest,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Resolve a Telegram group by username or invite link and add it to source groups."""
    from app.services.telegram import TelegramService

    telegram_service = TelegramService(db)
    account = telegram_service.get_account(request_data.account_id)

    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.staff_id != current_user.id and current_user.role == StaffRole.STAFF:
        raise HTTPException(status_code=403, detail="Not authorized")

    if account.status.value != "active":
        raise HTTPException(status_code=400, detail="Account is not active")

    group_service = GroupService(db)
    result = await group_service.resolve_group_by_link(account, request_data.link)

    if result["success"]:
        group = result["group"]
        auth_service = AuthService(db)
        auth_service.create_audit_log(
            staff_id=current_user.id,
            action="resolve_group",
            entity_type="telegram_group",
            entity_id=group.id,
            details={"name": group.name, "link": request_data.link, "is_new": result["is_new"]},
            ip_address=get_client_ip(request)
        )

        return ResolveGroupResponse(
            success=True,
            message=result["message"],
            group=ResolvedGroupResponse(
                id=group.id,
                telegram_account_id=group.telegram_account_id,
                name=group.name,
                username=group.username,
                telegram_group_id=group.telegram_group_id,
                type=group.type,
                purpose=group.purpose,
                member_count=group.member_count,
                description=group.description,
                is_verified=group.is_verified,
                is_new=result["is_new"]
            ),
            errors=[]
        )

    return ResolveGroupResponse(
        success=False,
        message=result["message"],
        group=None,
        errors=result["errors"]
    )


@router.get("/accounts/{account_id}/preview")
async def preview_account_groups(
    account_id: UUID,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Count groups an account can access without loading (saving) anything.

    Returns total_groups (all accessible) and new_groups (not yet in the DB),
    so the UI can show how many groups are left to load.
    """
    from app.services.telegram import TelegramService

    telegram_service = TelegramService(db)
    account = telegram_service.get_account(account_id)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")
    if account.staff_id != current_user.id and current_user.role == StaffRole.STAFF:
        raise HTTPException(status_code=403, detail="Not authorized to use this account")

    group_service = GroupService(db)
    return await group_service.preview_groups_from_telegram(account)


class FindGroupsRequest(BaseModel):
    """Request to search Telegram's public directory for groups."""
    account_id: UUID
    keywords: list[str]
    limit: int = 20


@router.post("/find")
async def find_groups(
    request_data: FindGroupsRequest,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Search public Telegram groups by keywords (gaming, sport, ...).

    Returns candidate groups with member counts, ranked by size, ready to join.
    """
    from app.services.telegram import TelegramService

    telegram_service = TelegramService(db)
    account = telegram_service.get_account(request_data.account_id)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")
    if account.staff_id != current_user.id and current_user.role == StaffRole.STAFF:
        raise HTTPException(status_code=403, detail="Not authorized to use this account")
    if account.status.value != "active":
        raise HTTPException(status_code=400, detail="Account is not active")

    keywords = [k.strip() for k in request_data.keywords if k.strip()]
    if not keywords:
        raise HTTPException(status_code=400, detail="At least one keyword is required")

    group_service = GroupService(db)
    return await group_service.find_public_groups(
        account, keywords, max_results=max(5, min(request_data.limit, 50))
    )


class RefreshCountsRequest(BaseModel):
    """Request to refresh member counts, optionally scoped to one account."""
    account_id: UUID | None = None
    force: bool = False


class RefreshCountsResponse(BaseModel):
    success: bool
    message: str
    checked: int = 0
    updated: int = 0
    now_hidden: int = 0
    errors: list[str] = []


@router.post("/refresh-member-counts", response_model=RefreshCountsResponse)
async def refresh_member_counts(
    request_data: RefreshCountsRequest,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Fill in missing member counts from Telegram (optionally force all).

    Groups the accounts own are re-read (default: only those without a
    count); each is also probed for participant visibility so locked
    groups land in the Locked tab without a failed import attempt.
    Runs per account that owns matching groups.
    """
    from app.services.group import GroupService
    group_service = GroupService(db)

    query = db.query(TelegramAccount)
    if request_data.account_id:
        query = query.filter(TelegramAccount.id == request_data.account_id)
    accounts = query.filter(TelegramAccount.status == TelegramAccountStatus.ACTIVE).all()
    if request_data.account_id and not accounts:
        raise HTTPException(status_code=404, detail="Account not found")

    total_checked = total_updated = total_hidden = 0
    all_errors: list[str] = []
    messages: list[str] = []

    for account in accounts:
        if account.staff_id != current_user.id and current_user.role == StaffRole.STAFF:
            continue
        # Only touch accounts that actually own the groups in scope
        gq = db.query(TelegramGroup.id).filter(
            TelegramGroup.telegram_account_id == account.id
        )
        if not request_data.force:
            gq = gq.filter(TelegramGroup.member_count.is_(None))
        if gq.first() is None:
            continue

        result = await group_service.refresh_member_counts(account, force=request_data.force)
        total_checked += result.get("checked", 0)
        total_updated += result.get("updated", 0)
        total_hidden += result.get("now_hidden", 0)
        all_errors.extend(result.get("errors", []))
        messages.append(f"{account.name}: {result.get('message', '')}")

    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="refresh_member_counts",
        entity_type="telegram_group",
        entity_id=None,
        details={"checked": total_checked, "updated": total_updated, "locked": total_hidden},
        ip_address=get_client_ip(request)
    )

    success = True
    return RefreshCountsResponse(
        success=success,
        message=(
            "; ".join(messages)
            if messages
            else "Nothing to refresh — all groups already have counts"
        ),
        checked=total_checked,
        updated=total_updated,
        now_hidden=total_hidden,
        errors=all_errors,
    )


@router.post("/accounts/{account_id}/load", response_model=LoadGroupsResponse)
async def load_groups_from_account(
    account_id: UUID,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Load all groups from a Telegram account."""
    from app.services.telegram import TelegramService

    telegram_service = TelegramService(db)
    account = telegram_service.get_account(account_id)

    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.staff_id != current_user.id and current_user.role == StaffRole.STAFF:
        raise HTTPException(status_code=403, detail="Not authorized")

    if account.status.value != "active":
        raise HTTPException(status_code=400, detail="Account is not active")

    group_service = GroupService(db)
    result = await group_service.load_groups_from_telegram(account)

    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="load_groups",
        entity_type="telegram_account",
        entity_id=account_id,
        details={"groups_loaded": result.get("groups_loaded", 0)},
        ip_address=get_client_ip(request)
    )

    return LoadGroupsResponse(**result)


@router.post("/{group_id}/import")
async def import_members_from_group(
    group_id: UUID,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db),
    account_id: UUID | None = None
):
    """Import members from a Telegram group.

    Args:
        group_id: The ID of the group to import from.
        account_id: Optional. If provided, use this account instead of the group's original account.
    """
    from app.services.telegram import TelegramService

    group_service = GroupService(db)
    group = group_service.get_group(group_id)

    if not group:
        raise HTTPException(status_code=404, detail="Group not found")

    telegram_service = TelegramService(db)

    # Use specified account or fall back to group's original account
    if account_id:
        account = telegram_service.get_account(account_id)
        if not account:
            raise HTTPException(status_code=404, detail="Account not found")
        if account.staff_id != current_user.id and current_user.role == StaffRole.STAFF:
            raise HTTPException(status_code=403, detail="Not authorized to use this account")
    else:
        account = telegram_service.get_account(group.telegram_account_id)
        if not account:
            raise HTTPException(status_code=404, detail="Account not found")
        if account.staff_id != current_user.id and current_user.role == StaffRole.STAFF:
            raise HTTPException(status_code=403, detail="Not authorized")

    if account.status.value != "active":
        raise HTTPException(status_code=400, detail="Account is not active")

    result = await group_service.import_members_from_group(group, account)

    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="import_members",
        entity_type="telegram_group",
        entity_id=group_id,
        details={
            "new_leads": result.get("new_leads", 0),
            "existing_leads": result.get("existing_leads", 0)
        },
        ip_address=get_client_ip(request)
    )

    return result


class CreateGroupRequest(BaseModel):
    """Request to create a new group."""
    account_id: UUID
    name: str
    description: str | None = None


class CreateGroupResponse(BaseModel):
    """Response after creating a group."""
    success: bool
    message: str
    group_id: UUID | None = None
    errors: list[str] = []


class AddMembersRequest(BaseModel):
    """Request to add members to a group."""
    lead_ids: list[UUID]
    account_id: UUID | None = None


class AddMembersResponse(BaseModel):
    """Response after adding members."""
    success: bool
    message: str
    added: int = 0
    failed: int = 0
    already_member_count: int = 0
    errors: list[str] = []


@router.post("/create", response_model=CreateGroupResponse)
async def create_group(
    request_data: CreateGroupRequest,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Create a new Telegram group."""
    from app.services.telegram import TelegramService

    telegram_service = TelegramService(db)
    account = telegram_service.get_account(request_data.account_id)

    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.staff_id != current_user.id and current_user.role == StaffRole.STAFF:
        raise HTTPException(status_code=403, detail="Not authorized")

    if account.status.value != "active":
        raise HTTPException(status_code=400, detail="Account is not active")

    group_service = GroupService(db)
    result = await group_service.create_group(account, request_data.name, request_data.description)

    if result["success"]:
        auth_service = AuthService(db)
        auth_service.create_audit_log(
            staff_id=current_user.id,
            action="create_group",
            entity_type="telegram_group",
            entity_id=result["group"].id,
            details={"name": request_data.name},
            ip_address=get_client_ip(request)
        )

        return CreateGroupResponse(
            success=True,
            message=result["message"],
            group_id=result["group"].id,
            errors=[]
        )

    return CreateGroupResponse(
        success=False,
        message=result["message"],
        group_id=None,
        errors=result["errors"]
    )


@router.post("/{group_id}/add-members", response_model=AddMembersResponse)
async def add_members_to_group(
    group_id: UUID,
    request_data: AddMembersRequest,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Add leads to a Telegram group."""
    from app.services.telegram import TelegramService

    group_service = GroupService(db)
    group = group_service.get_group(group_id)

    if not group:
        raise HTTPException(status_code=404, detail="Group not found")

    telegram_service = TelegramService(db)
    # Use specified account or fall back to group's original account
    if request_data.account_id:
        account = telegram_service.get_account(request_data.account_id)
    else:
        account = telegram_service.get_account(group.telegram_account_id)

    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.status.value != "active":
        raise HTTPException(status_code=400, detail="Account is not active")

    result = await group_service.add_members_to_group(group, request_data.lead_ids, account)

    if result["success"]:
        auth_service = AuthService(db)
        auth_service.create_audit_log(
            staff_id=current_user.id,
            action="add_members_to_group",
            entity_type="telegram_group",
            entity_id=group_id,
            details={"added": result["added"], "failed": result["failed"]},
            ip_address=get_client_ip(request)
        )

    return AddMembersResponse(
        success=result["success"],
        message=result["message"],
        added=result["added"],
        failed=result["failed"],
        already_member_count=result.get("already_member_count", 0),
        errors=result["errors"]
    )


class JoinGroupRequest(BaseModel):
    """Request to join a group via invite link."""
    invite_link: str


class JoinGroupResponse(BaseModel):
    """Response after joining a group."""
    success: bool
    message: str
    group_id: int | None = None
    title: str | None = None
    errors: list[str] = []


class JoinGroupByUsernameRequest(BaseModel):
    """Request to join a group by username."""
    username: str


@router.post("/accounts/{account_id}/join-by-username", response_model=JoinGroupResponse)
async def join_group_by_username(
    account_id: UUID,
    request_data: JoinGroupByUsernameRequest,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Join a public Telegram group by username using an account."""
    from app.services.telegram import TelegramService

    telegram_service = TelegramService(db)
    account = telegram_service.get_account(account_id)

    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.staff_id != current_user.id and current_user.role == StaffRole.STAFF:
        raise HTTPException(status_code=403, detail="Not authorized")

    if account.status.value != "active":
        raise HTTPException(status_code=400, detail="Account is not active")

    group_service = GroupService(db)
    result = await group_service.join_group_by_username(request_data.username, account)

    if result["success"]:
        auth_service = AuthService(db)
        auth_service.create_audit_log(
            staff_id=current_user.id,
            action="join_group_by_username",
            entity_type="telegram_account",
            entity_id=account_id,
            details={"username": request_data.username, "group_id": result.get("group_id"), "title": result.get("title")},
            ip_address=get_client_ip(request)
        )

    return JoinGroupResponse(
        success=result["success"],
        message=result["message"],
        group_id=result.get("group_id"),
        title=result.get("title"),
        errors=result.get("errors", [])
    )


@router.post("/accounts/{account_id}/join", response_model=JoinGroupResponse)
async def join_group_by_link(
    account_id: UUID,
    request_data: JoinGroupRequest,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Join a Telegram group via invite link using an account."""
    from app.services.telegram import TelegramService

    telegram_service = TelegramService(db)
    account = telegram_service.get_account(account_id)

    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.staff_id != current_user.id and current_user.role == StaffRole.STAFF:
        raise HTTPException(status_code=403, detail="Not authorized")

    if account.status.value != "active":
        raise HTTPException(status_code=400, detail="Account is not active")

    group_service = GroupService(db)
    result = await group_service.join_group_by_link(request_data.invite_link, account)

    if result["success"]:
        auth_service = AuthService(db)
        auth_service.create_audit_log(
            staff_id=current_user.id,
            action="join_group_by_link",
            entity_type="telegram_account",
            entity_id=account_id,
            details={"invite_link": request_data.invite_link, "group_id": result.get("group_id"), "title": result.get("title")},
            ip_address=get_client_ip(request)
        )

    return JoinGroupResponse(
        success=result["success"],
        message=result["message"],
        group_id=result.get("group_id"),
        title=result.get("title"),
        errors=result.get("errors", [])
    )
