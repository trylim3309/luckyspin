"""Teams API: CRUD and staff assignment (admin only for writes)."""
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_admin
from app.database import get_db
from app.models.user import Staff, StaffRole
from app.models.team import Team
from app.schemas.team import (
    TeamCreate,
    TeamListResponse,
    TeamResponse,
    TeamUpdate,
)
from app.services.auth import AuthService

router = APIRouter(prefix="/teams", tags=["Teams"])


def to_response(db: Session, team: Team) -> TeamResponse:
    members = db.query(Staff).filter(Staff.team_id == team.id).all()
    return TeamResponse(
        id=team.id,
        name=team.name,
        description=team.description,
        members=[
            {
                "id": m.id,
                "full_name": m.full_name,
                "username": m.username,
                "role": m.role.value,
                "is_active": m.is_active,
            }
            for m in members
        ],
        member_count=len(members),
        created_at=team.created_at,
        updated_at=team.updated_at,
    )


@router.get("", response_model=TeamListResponse)
async def list_teams(
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List all teams with their members."""
    teams = db.query(Team).order_by(Team.name).all()
    items = [to_response(db, t) for t in teams]
    return TeamListResponse(items=items, total=len(items))


@router.post("", response_model=TeamResponse)
async def create_team(
    data: TeamCreate,
    request: Request,
    current_user: Staff = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Create a new team (Admin only)."""
    existing = db.query(Team).filter(Team.name.ilike(data.name.strip())).first()
    if existing:
        raise HTTPException(status_code=400, detail="Team name already exists")

    team = Team(id=uuid4(), name=data.name.strip(), description=data.description)
    db.add(team)
    db.commit()
    db.refresh(team)

    AuthService(db).create_audit_log(
        staff_id=current_user.id,
        action="create_team",
        entity_type="team",
        entity_id=team.id,
        details={"name": team.name},
        ip_address=request.client.host if request.client else None,
    )

    return to_response(db, team)


@router.patch("/{team_id}", response_model=TeamResponse)
async def update_team(
    team_id: str,
    data: TeamUpdate,
    request: Request,
    current_user: Staff = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Rename / edit a team (Admin only)."""
    try:
        uid = UUID(team_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid team ID")

    team = db.query(Team).filter(Team.id == uid).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    update = data.model_dump(exclude_unset=True)
    new_name = update.get("name")
    if new_name and new_name.strip() != team.name:
        dup = db.query(Team).filter(Team.name.ilike(new_name.strip()), Team.id != uid).first()
        if dup:
            raise HTTPException(status_code=400, detail="Team name already exists")

    for field, value in update.items():
        setattr(team, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    db.refresh(team)

    AuthService(db).create_audit_log(
        staff_id=current_user.id,
        action="update_team",
        entity_type="team",
        entity_id=team.id,
        details=update,
        ip_address=request.client.host if request.client else None,
    )

    return to_response(db, team)


@router.delete("/{team_id}", response_model=dict)
async def delete_team(
    team_id: str,
    request: Request,
    current_user: Staff = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Delete a team (Admin only). Its staff become unassigned."""
    try:
        uid = UUID(team_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid team ID")

    team = db.query(Team).filter(Team.id == uid).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    unassigned = db.query(Staff).filter(Staff.team_id == uid).count()
    db.query(Staff).filter(Staff.team_id == uid).update({"team_id": None}, synchronize_session=False)
    db.delete(team)
    db.commit()

    AuthService(db).create_audit_log(
        staff_id=current_user.id,
        action="delete_team",
        entity_type="team",
        entity_id=uid,
        details={"deleted_name": team.name, "unassigned_members": unassigned},
        ip_address=request.client.host if request.client else None,
    )

    return {"message": f"Team '{team.name}' deleted", "unassigned_members": unassigned}


@router.post("/{team_id}/assign/{staff_id}", response_model=TeamResponse)
async def assign_staff(
    team_id: str,
    staff_id: str,
    request: Request,
    current_user: Staff = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Assign a staff member to a team (Admin only). Replaces their previous team."""
    try:
        tid, sid = UUID(team_id), UUID(staff_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid ID")

    team = db.query(Team).filter(Team.id == tid).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    member = db.query(Staff).filter(Staff.id == sid).first()
    if not member:
        raise HTTPException(status_code=404, detail="Staff not found")

    member.team_id = tid
    db.commit()

    AuthService(db).create_audit_log(
        staff_id=current_user.id,
        action="assign_staff_team",
        entity_type="staff",
        entity_id=member.id,
        details={"team": team.name},
        ip_address=request.client.host if request.client else None,
    )

    return to_response(db, team)


@router.post("/{team_id}/unassign/{staff_id}", response_model=TeamResponse)
async def unassign_staff(
    team_id: str,
    staff_id: str,
    request: Request,
    current_user: Staff = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Remove a staff member from a team (Admin only)."""
    try:
        tid, sid = UUID(team_id), UUID(staff_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid ID")

    team = db.query(Team).filter(Team.id == tid).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    member = db.query(Staff).filter(Staff.id == sid, Staff.team_id == tid).first()
    if member:
        member.team_id = None
        db.commit()

    return to_response(db, team)