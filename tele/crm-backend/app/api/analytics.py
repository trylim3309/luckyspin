"""Analytics API endpoints."""
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func, text

# Import all models to ensure relationships are resolved
from app.models.user import Staff, StaffRole
from app.models.telegram import TelegramAccount, TelegramSession
from app.models.group import TelegramGroup
from app.models.lead import Lead, LeadNote, LeadActivity, FollowUp, Tag
from app.models.job import Job, JobItem, TelegramContactAction, GroupInvite
from app.models.audit import AuditLog

from app.api.deps import get_current_user
from app.database import get_db

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/dashboard")
async def get_dashboard_stats(
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get dashboard statistics."""
    # Total leads
    total_leads = db.execute(text("SELECT COUNT(*) FROM leads")).scalar() or 0

    # Leads by status - use raw SQL to avoid enum issues
    leads_by_status = {}
    status_values = ["new", "contacted", "interested", "follow_up", "customer", "not_interested", "blocked", "archived"]
    for status_val in status_values:
        count = db.execute(
            text("SELECT COUNT(*) FROM leads WHERE status = :status"),
            {"status": status_val}
        ).scalar() or 0
        leads_by_status[status_val] = count

    # Leads by source group - use raw SQL (telegram_contact_status indicates source)
    result = db.execute(text("""
        SELECT telegram_contact_status, COUNT(*) as cnt
        FROM leads
        WHERE telegram_contact_status IS NOT NULL
        GROUP BY telegram_contact_status
    """)).fetchall()
    leads_by_source = [{"source": r[0], "count": r[1]} for r in result]

    # Recent leads (last 7 days)
    seven_days_ago = datetime.utcnow() - timedelta(days=7)
    recent_leads = db.execute(
        text("SELECT COUNT(*) FROM leads WHERE created_at >= :cutoff"),
        {"cutoff": seven_days_ago}
    ).scalar() or 0

    # Hot leads (score >= 70)
    hot_leads = db.execute(
        text("SELECT COUNT(*) FROM leads WHERE lead_score >= 70")
    ).scalar() or 0

    # Leads with phone
    leads_with_phone = db.execute(
        text("SELECT COUNT(*) FROM leads WHERE has_phone = true")
    ).scalar() or 0

    # Conversion funnel - counts by progression
    new_leads = leads_by_status.get("new", 0)
    contacted_leads = leads_by_status.get("contacted", 0)
    interested_leads = leads_by_status.get("interested", 0)
    customers = leads_by_status.get("customer", 0)

    return {
        "total_leads": total_leads,
        "leads_by_status": leads_by_status,
        "leads_by_source": leads_by_source,
        "recent_leads": recent_leads,
        "hot_leads": hot_leads,
        "leads_with_phone": leads_with_phone,
        "conversion_funnel": {
            "new": new_leads,
            "contacted": contacted_leads,
            "interested": interested_leads,
            "customer": customers,
        },
        "conversion_rates": {
            "contacted_pct": round((contacted_leads / total_leads * 100), 1) if total_leads > 0 else 0,
            "interested_pct": round((interested_leads / total_leads * 100), 1) if total_leads > 0 else 0,
            "customer_pct": round((customers / total_leads * 100), 1) if total_leads > 0 else 0,
        }
    }


@router.get("/staff-performance")
async def get_staff_performance(
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get staff performance metrics."""
    # For managers/admins, show all staff. For staff, show only self.
    if current_user.role == StaffRole.STAFF:
        staff_ids = [current_user.id]
    else:
        staff_ids = [s.id for s in db.query(Staff).filter(Staff.is_active == True).all()]

    staff_metrics = []
    for staff_id in staff_ids:
        staff = db.query(Staff).filter(Staff.id == staff_id).first()
        if not staff:
            continue

        # Leads assigned to this staff - use raw SQL
        total_assigned = db.execute(
            text("SELECT COUNT(*) FROM leads WHERE staff_id = :staff_id"),
            {"staff_id": str(staff_id)}
        ).scalar() or 0

        # Leads contacted - use raw SQL
        contacted = db.execute(
            text("""
                SELECT COUNT(*) FROM leads
                WHERE staff_id = :staff_id
                AND status IN ('contacted', 'interested', 'customer')
            """),
            {"staff_id": str(staff_id)}
        ).scalar() or 0

        # Customers (converted) - use raw SQL
        customers = db.execute(
            text("SELECT COUNT(*) FROM leads WHERE staff_id = :staff_id AND status = 'customer'"),
            {"staff_id": str(staff_id)}
        ).scalar() or 0

        # Follow-ups completed - use raw SQL
        completed_followups = db.execute(
            text("SELECT COUNT(*) FROM follow_ups WHERE staff_id = :staff_id AND status = 'completed'"),
            {"staff_id": str(staff_id)}
        ).scalar() or 0

        staff_metrics.append({
            "staff_id": str(staff_id),
            "staff_name": staff.full_name,
            "role": staff.role.value,
            "total_leads": total_assigned,
            "contacted_leads": contacted,
            "converted_leads": customers,
            "completed_followups": completed_followups,
            "conversion_rate": round((customers / total_assigned * 100), 1) if total_assigned > 0 else 0,
        })

    return {"staff_metrics": staff_metrics}


@router.get("/jobs-summary")
async def get_jobs_summary(
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get background jobs summary."""
    # Jobs by status - use raw SQL
    jobs_by_status = {}
    for status in ["queued", "running", "completed", "failed", "paused", "cancelled"]:
        count = db.execute(
            text("SELECT COUNT(*) FROM jobs WHERE status = :status"),
            {"status": status}
        ).scalar() or 0
        jobs_by_status[status] = count

    total_jobs = sum(jobs_by_status.values())

    # Recent jobs (last 7 days)
    seven_days_ago = datetime.utcnow() - timedelta(days=7)
    recent_jobs = db.execute(
        text("SELECT COUNT(*) FROM jobs WHERE created_at >= :cutoff"),
        {"cutoff": seven_days_ago}
    ).scalar() or 0

    return {
        "total_jobs": total_jobs,
        "jobs_by_status": jobs_by_status,
        "recent_jobs": recent_jobs,
        "success_rate": round(
            (jobs_by_status.get("completed", 0) / total_jobs * 100), 1
        ) if total_jobs > 0 else 0,
    }
