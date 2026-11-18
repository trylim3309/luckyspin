"""Jobs API endpoints for background task management."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.api.deps import get_client_ip, get_current_user, require_manager_or_admin
from app.models.user import Staff, StaffRole
from app.models.job import Job, JobStatus
from app.schemas.lead import LeadResponse
from app.services.contact import ContactService
from app.services.auth import AuthService
from app.database import get_db

router = APIRouter(prefix="/jobs", tags=["Jobs"])


@router.get("")
async def list_jobs(
    page: int = 1,
    page_size: int = 20,
    status: str | None = None,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List all jobs."""
    contact_service = ContactService(db)

    status_enum = None
    if status:
        try:
            status_enum = JobStatus(status)
        except ValueError:
            pass

    jobs, total = contact_service.get_jobs(page, page_size, status_enum)
    pages = (total + page_size - 1) // page_size if total > 0 else 1

    return {
        "items": [
            {
                "id": str(job.id),
                "job_type": job.job_type.value,
                "status": job.status.value,
                "total_items": job.total_items,
                "processed_items": job.processed_items,
                "successful_items": job.successful_items,
                "failed_items": job.failed_items,
                "skipped_items": job.skipped_items,
                "progress_percent": job.progress_percent,
                "error_message": job.error_message,
                "started_at": job.started_at.isoformat() if job.started_at else None,
                "completed_at": job.completed_at.isoformat() if job.completed_at else None,
                "created_at": job.created_at.isoformat(),
            }
            for job in jobs
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": pages
    }


@router.get("/{job_id}")
async def get_job(
    job_id: UUID,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get job details."""
    contact_service = ContactService(db)
    job = contact_service.get_job(job_id)

    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    return {
        "id": str(job.id),
        "job_type": job.job_type.value,
        "status": job.status.value,
        "total_items": job.total_items,
        "processed_items": job.processed_items,
        "successful_items": job.successful_items,
        "failed_items": job.failed_items,
        "skipped_items": job.skipped_items,
        "progress_percent": job.progress_percent,
        "error_message": job.error_message,
        "params": job.params,
        "started_at": job.started_at.isoformat() if job.started_at else None,
        "completed_at": job.completed_at.isoformat() if job.completed_at else None,
        "created_at": job.created_at.isoformat(),
    }


@router.post("/{job_id}/pause")
async def pause_job(
    job_id: UUID,
    request: Request,
    current_user: Staff = Depends(require_manager_or_admin),
    db: Session = Depends(get_db)
):
    """Pause a running job."""
    contact_service = ContactService(db)
    job = contact_service.get_job(job_id)

    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if job.status != JobStatus.RUNNING and job.status != JobStatus.QUEUED:
        raise HTTPException(status_code=400, detail="Job cannot be paused")

    contact_service.pause_job(job)

    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="pause_job",
        entity_type="job",
        entity_id=job_id,
        ip_address=get_client_ip(request)
    )

    return {"message": "Job paused"}


@router.post("/{job_id}/resume")
async def resume_job(
    job_id: UUID,
    request: Request,
    current_user: Staff = Depends(require_manager_or_admin),
    db: Session = Depends(get_db)
):
    """Resume a paused job."""
    contact_service = ContactService(db)
    job = contact_service.get_job(job_id)

    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if job.status != JobStatus.PAUSED:
        raise HTTPException(status_code=400, detail="Job is not paused")

    contact_service.resume_job(job)

    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="resume_job",
        entity_type="job",
        entity_id=job_id,
        ip_address=get_client_ip(request)
    )

    return {"message": "Job resumed"}


@router.post("/{job_id}/stop")
async def stop_job(
    job_id: UUID,
    request: Request,
    current_user: Staff = Depends(require_manager_or_admin),
    db: Session = Depends(get_db)
):
    """Stop/cancel a job."""
    contact_service = ContactService(db)
    job = contact_service.get_job(job_id)

    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if job.status in [JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED]:
        raise HTTPException(status_code=400, detail="Job is already terminated")

    contact_service.complete_job(job, JobStatus.CANCELLED)

    auth_service = AuthService(db)
    auth_service.create_audit_log(
        staff_id=current_user.id,
        action="stop_job",
        entity_type="job",
        entity_id=job_id,
        ip_address=get_client_ip(request)
    )

    return {"message": "Job stopped"}
