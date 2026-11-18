"""Authentication API endpoints."""
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse
import sqlalchemy as sa

from app.api.deps import (
    get_client_ip,
    get_current_user,
    require_admin,
)
from app.config import get_settings
from app.core.security import jwt_service
from app.models.user import Staff, StaffRole
from app.schemas.user import (
    AuthStatusResponse,
    LoginRequest,
    LoginResponse,
    PasswordChange,
    RoleResponse,
    StaffCreate,
    StaffListResponse,
    StaffResponse,
    StaffUpdate,
    TokenResponse,
)
from app.services.auth import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])
settings = get_settings()


@router.post("/login", response_model=LoginResponse)
async def login(
    request: Request,
    login_data: LoginRequest,
    db=Depends(__import__("app.database", fromlist=["get_db"]).get_db)
):
    """Authenticate user and return JWT token."""
    auth_service = AuthService(db)

    user = auth_service.authenticate(login_data.username, login_data.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password"
        )

    # Update last login
    auth_service.update_last_login(user)

    # Create access token
    access_token = jwt_service.create_access_token(
        staff_id=str(user.id),
        email=user.email,
        role=user.role.value
    )

    # Create audit log
    auth_service.create_audit_log(
        staff_id=user.id,
        action="login",
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("User-Agent")
    )

    return LoginResponse(
        user=StaffResponse.model_validate(user),
        token=TokenResponse(
            access_token=access_token,
            token_type="bearer",
            expires_in=settings.jwt_access_token_expire_minutes * 60
        )
    )


@router.post("/logout")
async def logout(
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db=Depends(__import__("app.database", fromlist=["get_db"]).get_db)
):
    """Logout current user."""
    auth_service = AuthService(db)

    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="logout",
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("User-Agent")
    )

    return {"message": "Logged out successfully"}


@router.get("/me", response_model=StaffResponse)
async def get_current_user_info(current_user: Staff = Depends(get_current_user)):
    """Get current authenticated user information."""
    return StaffResponse.model_validate(current_user)


@router.get("/status", response_model=AuthStatusResponse)
async def get_auth_status(
    current_user: Staff | None = Depends(
        __import__("app.api.deps", fromlist=["get_current_user_optional"]).get_current_user_optional
    )
):
    """Check authentication status."""
    if current_user:
        return AuthStatusResponse(
            authenticated=True,
            user=StaffResponse.model_validate(current_user)
        )
    return AuthStatusResponse(authenticated=False, user=None)


@router.get("/roles", response_model=list[RoleResponse])
async def list_roles():
    """List available roles."""
    return [
        RoleResponse(value=role.value, label=role.value.title())
        for role in StaffRole
    ]


# ============ Staff Management (Admin Only) ============

@router.get("/staff", response_model=StaffListResponse)
async def list_staff(
    page: int = 1,
    page_size: int = 20,
    current_user: Staff = Depends(require_admin),
    db=Depends(__import__("app.database", fromlist=["get_db"]).get_db)
):
    """List all staff members (Admin only)."""
    query = db.query(Staff)

    total = query.count()
    pages = (total + page_size - 1) // page_size

    staff_list = query.offset((page - 1) * page_size).limit(page_size).all()

    return StaffListResponse(
        items=[StaffResponse.model_validate(s) for s in staff_list],
        total=total,
        page=page,
        page_size=page_size,
        pages=pages
    )


@router.post("/staff", response_model=StaffResponse)
async def create_staff(
    staff_data: StaffCreate,
    request: Request,
    current_user: Staff = Depends(require_admin),
    db=Depends(__import__("app.database", fromlist=["get_db"]).get_db)
):
    """Create a new staff member (Admin only)."""
    auth_service = AuthService(db)

    # Check if username or email already exists
    dup = db.query(Staff).filter(
        (sa.func.lower(Staff.email) == staff_data.email.lower())
        | (sa.func.lower(Staff.username) == staff_data.username.lower())
    ).first()
    if dup:
        field = "username" if dup.username.lower() == staff_data.username.lower() else "email"
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{field.capitalize()} already registered"
        )

    user = auth_service.create_user(staff_data)

    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="create_staff",
        entity_type="staff",
        entity_id=user.id,
        details={"email": user.email, "role": user.role.value},
        ip_address=get_client_ip(request)
    )

    return StaffResponse.model_validate(user)


@router.patch("/staff/{staff_id}", response_model=StaffResponse)
async def update_staff(
    staff_id: str,
    staff_data: StaffUpdate,
    request: Request,
    current_user: Staff = Depends(require_admin),
    db=Depends(__import__("app.database", fromlist=["get_db"]).get_db)
):
    """Update a staff member (Admin only)."""
    from uuid import UUID
    auth_service = AuthService(db)

    try:
        uid = UUID(staff_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid staff ID")

    user = db.query(Staff).filter(Staff.id == uid).first()
    if not user:
        raise HTTPException(status_code=404, detail="Staff not found")

    update_data = staff_data.model_dump(exclude_unset=True)

    # Uniqueness checks for username/email (excluding this user)
    for field, column in (("email", Staff.email), ("username", Staff.username)):
        if field in update_data and update_data[field]:
            dup = db.query(Staff).filter(
                sa.func.lower(column) == str(update_data[field]).lower(),
                Staff.id != uid,
            ).first()
            if dup:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"{field.capitalize()} already registered",
                )

    # If demoting the last active admin, block it
    demote = update_data.get("role") and update_data["role"] != StaffRole.ADMIN \
        and user.role == StaffRole.ADMIN
    deactivate = update_data.get("is_active") is False and user.role == StaffRole.ADMIN
    if (demote or deactivate) and user.is_active:
        active_admins = db.query(Staff).filter(
            Staff.role == StaffRole.ADMIN, Staff.is_active == True  # noqa: E712
        ).count()
        if active_admins <= 1:
            raise HTTPException(
                status_code=400,
                detail="Cannot demote or disable the last active admin"
            )

    # Hash password if provided (admin reset)
    password = update_data.pop("password", None)
    if password:
        from app.core.security import password_service
        user.password_hash = password_service.hash_password(password)

    for field, value in update_data.items():
        setattr(user, field, value)

    db.commit()
    db.refresh(user)

    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="update_staff",
        entity_type="staff",
        entity_id=user.id,
        details=update_data,
        ip_address=get_client_ip(request)
    )

    return StaffResponse.model_validate(user)


@router.delete("/staff/{staff_id}", response_model=dict)
async def delete_staff(
    staff_id: str,
    request: Request,
    current_user: Staff = Depends(require_admin),
    db=Depends(__import__("app.database", fromlist=["get_db"]).get_db)
):
    """Delete a staff member (Admin only). Historical data is kept via
    SET NULL foreign keys; Telegram accounts are removed with the user."""
    from uuid import UUID
    auth_service = AuthService(db)

    try:
        uid = UUID(staff_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid staff ID")

    user = db.query(Staff).filter(Staff.id == uid).first()
    if not user:
        raise HTTPException(status_code=404, detail="Staff not found")

    # Cannot delete yourself
    if user.id == current_user.id:
        raise HTTPException(
            status_code=400,
            detail="You cannot delete your own account"
        )

    # Cannot delete the last active admin
    if user.role == StaffRole.ADMIN and user.is_active:
        active_admins = db.query(Staff).filter(
            Staff.role == StaffRole.ADMIN, Staff.is_active == True  # noqa: E712
        ).count()
        if active_admins <= 1:
            raise HTTPException(
                status_code=400,
                detail="Cannot delete the last active admin"
            )

    deleted_name = user.full_name
    db.delete(user)
    db.commit()

    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="delete_staff",
        entity_type="staff",
        entity_id=uid,
        details={"deleted_full_name": deleted_name},
        ip_address=get_client_ip(request)
    )

    return {"message": f"Staff '{deleted_name}' deleted"}


@router.post("/staff/{staff_id}/change-password", response_model=dict)
async def change_password(
    staff_id: str,
    password_data: PasswordChange,
    request: Request,
    current_user: Staff = Depends(get_current_user),
    db=Depends(__import__("app.database", fromlist=["get_db"]).get_db)
):
    """Change password for self or admin can change any."""
    from uuid import UUID
    from app.core.security import password_service

    try:
        uid = UUID(staff_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid staff ID")

    # Only admin or self can change password
    if current_user.id != uid and current_user.role != StaffRole.ADMIN:
        raise HTTPException(status_code=403, detail="Not authorized")

    user = db.query(Staff).filter(Staff.id == uid).first()
    if not user:
        raise HTTPException(status_code=404, detail="Staff not found")

    # Verify current password for self
    if current_user.id == uid:
        if not password_service.verify_password(
            password_data.current_password, user.password_hash
        ):
            raise HTTPException(status_code=400, detail="Current password is incorrect")

    # Set new password
    user.password_hash = password_service.hash_password(password_data.new_password)
    db.commit()

    return {"message": "Password changed successfully"}
