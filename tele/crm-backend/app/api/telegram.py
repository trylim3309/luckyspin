"""Telegram account management API endpoints."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_client_ip, get_current_user, require_manager_or_admin
from app.models.user import Staff, StaffRole
from app.models.telegram import TelegramAccount, TelegramAccountStatus
from app.schemas.telegram import (
    LogoutResponse,
    SendCodeRequest,
    SendCodeResponse,
    TelegramAccountCreate,
    TelegramAccountDetailResponse,
    TelegramAccountListResponse,
    TelegramAccountResponse,
    TelegramAccountUpdate,
    VerifyCodeRequest,
    VerifyCodeResponse,
)
from app.services.telegram import TelegramService
from app.services.auth import AuthService
from app.database import get_db

router = APIRouter(prefix="/telegram", tags=["Telegram Accounts"])


def mask_phone(encrypted_phone: str, service: TelegramService) -> str:
    """Helper to get masked phone."""
    from app.core.encryption import decrypt_data
    try:
        phone = decrypt_data(encrypted_phone)
        return service.mask_phone_number(phone)
    except Exception:
        return "****"


@router.get("/accounts", response_model=TelegramAccountListResponse)
async def list_telegram_accounts(
    page: int = 1,
    page_size: int = 20,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List all Telegram accounts the current user can access."""
    query = db.query(TelegramAccount)

    # Staff can only see their own accounts, managers/admins see all
    if current_user.role == StaffRole.STAFF:
        query = query.filter(TelegramAccount.staff_id == current_user.id)

    query = query.order_by(TelegramAccount.created_at.desc())

    total = query.count()
    pages = (total + page_size - 1) // page_size if total > 0 else 1

    accounts = query.offset((page - 1) * page_size).limit(page_size).all()

    service = TelegramService(db)

    return TelegramAccountListResponse(
        items=[
            TelegramAccountDetailResponse(
                id=acc.id,
                staff_id=acc.staff_id,
                name=acc.name,
                phone_masked=mask_phone(acc.phone_number_encrypted, service),
                username=acc.username,
                telegram_user_id=acc.telegram_user_id,
                status=acc.status,
                status_message=acc.status_message,
                flood_wait_until=acc.flood_wait_until,
                last_active_at=acc.last_active_at,
                connected_at=acc.connected_at,
                has_active_session=acc.session is not None,
                can_manage_groups=acc.can_manage_groups,
                created_at=acc.created_at,
                updated_at=acc.updated_at,
            )
            for acc in accounts
        ],
        total=total,
        page=page,
        page_size=page_size,
        pages=pages
    )


@router.post("/accounts", response_model=TelegramAccountResponse)
async def create_telegram_account(
    account_data: TelegramAccountCreate,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Create a new Telegram account record."""
    service = TelegramService(db)
    auth_service = AuthService(db)

    account = service.create_account(
        staff_id=current_user.id,
        name=account_data.name,
        phone_number=account_data.phone_number
    )

    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="create_telegram_account",
        entity_type="telegram_account",
        entity_id=account.id,
        details={"name": account.name},
        ip_address=get_client_ip(request)
    )

    return TelegramAccountResponse.model_validate(account)


@router.get("/accounts/{account_id}", response_model=TelegramAccountDetailResponse)
async def get_telegram_account(
    account_id: UUID,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get a specific Telegram account."""
    service = TelegramService(db)

    account = service.get_account(account_id)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    # Check access
    if current_user.role == StaffRole.STAFF and account.staff_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    return TelegramAccountDetailResponse(
        id=account.id,
        staff_id=account.staff_id,
        name=account.name,
        phone_masked=mask_phone(account.phone_number_encrypted, service),
        username=account.username,
        telegram_user_id=account.telegram_user_id,
        status=account.status,
        status_message=account.status_message,
        flood_wait_until=account.flood_wait_until,
        last_active_at=account.last_active_at,
        connected_at=account.connected_at,
        has_active_session=account.session is not None,
        can_manage_groups=account.can_manage_groups,
        created_at=account.created_at,
        updated_at=account.updated_at,
    )


@router.patch("/accounts/{account_id}", response_model=TelegramAccountDetailResponse)
async def update_telegram_account(
    account_id: UUID,
    update: TelegramAccountUpdate,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update a Telegram account."""
    service = TelegramService(db)

    account = service.get_account(account_id)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    # Check access - only managers/admins can update can_manage_groups
    if current_user.role == StaffRole.STAFF:
        raise HTTPException(status_code=403, detail="Only managers can update account permissions")

    if update.name is not None:
        account.name = update.name
    if update.can_manage_groups is not None:
        account.can_manage_groups = update.can_manage_groups

    db.commit()
    db.refresh(account)

    return TelegramAccountDetailResponse(
        id=account.id,
        staff_id=account.staff_id,
        name=account.name,
        phone_masked=mask_phone(account.phone_number_encrypted, service),
        username=account.username,
        telegram_user_id=account.telegram_user_id,
        status=account.status,
        status_message=account.status_message,
        flood_wait_until=account.flood_wait_until,
        last_active_at=account.last_active_at,
        connected_at=account.connected_at,
        has_active_session=account.session is not None,
        can_manage_groups=account.can_manage_groups,
        created_at=account.created_at,
        updated_at=account.updated_at,
    )


@router.delete("/accounts/{account_id}")
async def delete_telegram_account(
    account_id: UUID,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Delete a Telegram account and its session."""
    auth_service = AuthService(db)
    service = TelegramService(db)

    account = service.get_account(account_id)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    # Check access
    if current_user.role == StaffRole.STAFF and account.staff_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    # Delete the account (cascade deletes session)
    db.delete(account)
    db.commit()

    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="delete_telegram_account",
        entity_type="telegram_account",
        entity_id=account_id,
        details={"name": account.name},
        ip_address=get_client_ip(request)
    )

    return {"message": "Account deleted successfully"}


@router.post("/accounts/{account_id}/send-code", response_model=SendCodeResponse)
async def send_otp_code(
    account_id: UUID,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Send OTP code to Telegram account phone number."""
    service = TelegramService(db)

    account = service.get_account(account_id)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.staff_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    if account.status == TelegramAccountStatus.ACTIVE:
        return SendCodeResponse(
            success=False,
            message="Account is already active"
        )

    result = await service.send_code(account)
    return result


@router.post("/accounts/{account_id}/verify", response_model=VerifyCodeResponse)
async def verify_otp_code(
    account_id: UUID,
    verify_data: VerifyCodeRequest,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Verify OTP code and complete Telegram login."""
    service = TelegramService(db)
    auth_service = AuthService(db)

    account = service.get_account(account_id)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.staff_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    result = await service.verify_code(
        account=account,
        code=verify_data.code,
        two_factor_password=verify_data.password
    )

    if result.success:
        auth_service.create_audit_log(
            staff_id=current_user.id,
            action="telegram_verified",
            entity_type="telegram_account",
            entity_id=account.id,
            ip_address=get_client_ip(request)
        )

    return result


@router.post("/accounts/{account_id}/logout", response_model=LogoutResponse)
async def logout_telegram_account(
    account_id: UUID,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Logout from Telegram account."""
    service = TelegramService(db)
    auth_service = AuthService(db)

    account = service.get_account(account_id)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.staff_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    success = await service.logout_account(account)

    if success:
        auth_service.create_audit_log(
            staff_id=current_user.id,
            action="telegram_logout",
            entity_type="telegram_account",
            entity_id=account.id,
            ip_address=get_client_ip(request)
        )
        return LogoutResponse(success=True, message="Logged out successfully")
    else:
        return LogoutResponse(success=False, message="Logout failed")


class GetContactsResponse(BaseModel):
    """Response for getting contacts."""
    success: bool
    message: str
    contacts: list[dict] = []
    errors: list[str] = []


@router.post("/accounts/{account_id}/contacts", response_model=GetContactsResponse)
async def get_telegram_contacts(
    account_id: UUID,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get contacts from a Telegram account."""
    service = TelegramService(db)

    account = service.get_account(account_id)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.staff_id != current_user.id and current_user.role == StaffRole.STAFF:
        raise HTTPException(status_code=403, detail="Not authorized")

    if account.status.value != "active":
        raise HTTPException(status_code=400, detail="Account is not active")

    result = await service.get_contacts(account)

    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="get_contacts",
        entity_type="telegram_account",
        entity_id=account_id,
        details={"contacts_count": len(result.get("contacts", []))},
        ip_address=get_client_ip(request)
    )

    return GetContactsResponse(**result)


class TestConnectionResponse(BaseModel):
    """Response for testing connection."""
    success: bool
    message: str
    connected: bool
    user_id: int | None = None
    username: str | None = None
    first_name: str | None = None


@router.post("/accounts/{account_id}/test-connection", response_model=TestConnectionResponse)
async def test_telegram_connection(
    account_id: UUID,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Test if a Telegram account session is still valid."""
    service = TelegramService(db)

    account = service.get_account(account_id)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.staff_id != current_user.id and current_user.role == StaffRole.STAFF:
        raise HTTPException(status_code=403, detail="Not authorized")

    if account.status.value != "active":
        return TestConnectionResponse(
            success=False,
            message="Account is not active",
            connected=False
        )

    if not account.session:
        return TestConnectionResponse(
            success=False,
            message="No session found - please login again",
            connected=False
        )

    result = await service.test_connection(account)

    return TestConnectionResponse(
        success=result["success"],
        message=result["message"],
        connected=result["connected"],
        user_id=result.get("user_id"),
        username=result.get("username"),
        first_name=result.get("first_name")
    )
