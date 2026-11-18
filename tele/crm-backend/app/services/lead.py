"""Lead service for CRM operations."""
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import or_, and_, func
from sqlalchemy.orm import Session, joinedload

# Import all models to ensure they're registered with SQLAlchemy
from app.models.user import Staff
from app.models.telegram import TelegramAccount, TelegramSession
from app.models.group import TelegramGroup, GroupMember
from app.models.job import Job, JobItem, TelegramContactAction, GroupInvite
from app.models.audit import AuditLog
from app.models.lead import (
    FollowUp,
    Lead,
    LeadActivity,
    LeadNote,
    LeadStatus,
    LeadTag,
    Tag,
)
from app.models.lead_account_contact import LeadAccountContact


class LeadService:
    """Service for lead operations."""

    def __init__(self, db: Session):
        self.db = db

    def get_lead(self, lead_id: UUID) -> Lead | None:
        """Get a lead by ID."""
        return self.db.query(Lead).options(
            joinedload(Lead.tags).joinedload(LeadTag.tag),
            joinedload(Lead.group_memberships).joinedload(GroupMember.group)
        ).filter(Lead.id == lead_id).first()

    def get_lead_by_telegram_id(self, telegram_user_id: int) -> Lead | None:
        """Get a lead by Telegram user ID."""
        return self.db.query(Lead).filter(
            Lead.telegram_user_id == telegram_user_id
        ).first()

    def get_leads(
        self,
        page: int = 1,
        page_size: int = 20,
        search: str | None = None,
        status: LeadStatus | None = None,
        staff_id: UUID | None = None,
        has_username: bool | None = None,
        has_phone: bool | None = None,
        is_telegram_contact: bool | None = None,
        is_company_group_member: bool | None = None,
        tag_ids: list[UUID] | None = None,
        telegram_filter: str | None = None,
        source_group_id: UUID | None = None,
        last_active: str | None = None,
        account_id: UUID | None = None,
        exclude_group_id: UUID | None = None,
    ) -> tuple[list[Lead], int]:
        """Get paginated leads with filters."""
        query = self.db.query(Lead)

        # Apply filters
        if search:
            search_term = f"%{search}%"
            query = query.filter(
                or_(
                    Lead.first_name.ilike(search_term),
                    Lead.last_name.ilike(search_term),
                    Lead.username.ilike(search_term),
                    Lead.phone.ilike(search_term),
                )
            )

        if status:
            query = query.filter(Lead.status == status)

        if staff_id:
            # Show leads assigned to this staff OR leads with no staff assigned
            query = query.filter(
                or_(Lead.staff_id == staff_id, Lead.staff_id.is_(None))
            )
        # If staff_id is None, show all leads (no filter applied)

        if has_username is True:
            query = query.filter(Lead.username.isnot(None))
        elif has_username is False:
            query = query.filter(Lead.username.is_(None))

        if has_phone is True:
            query = query.filter(Lead.has_phone == True)
        elif has_phone is False:
            query = query.filter(Lead.has_phone == False)

        if is_telegram_contact is True:
            query = query.filter(Lead.telegram_contact_status != "not_added")
        elif is_telegram_contact is False:
            query = query.filter(Lead.telegram_contact_status == "not_added")

        # Telegram status filter
        if telegram_filter:
            if telegram_filter == "active":
                query = query.filter(Lead.telegram_contact_status.in_(["added", "already_contact"]))
            elif telegram_filter == "not_added":
                query = query.filter(Lead.telegram_contact_status == "not_added")
            elif telegram_filter == "restricted":
                query = query.filter(Lead.telegram_contact_status == "privacy_restricted")
            elif telegram_filter == "invalid":
                query = query.filter(Lead.telegram_contact_status == "invalid_user")
            elif telegram_filter == "error":
                query = query.filter(Lead.telegram_contact_status == "error")

        if tag_ids:
            query = query.join(LeadTag).filter(LeadTag.tag_id.in_(tag_ids))

        if source_group_id:
            query = query.join(
                GroupMember, GroupMember.lead_id == Lead.id
            ).filter(GroupMember.group_id == source_group_id)

        if last_active:
            if last_active == "active":
                query = query.filter(Lead.last_active.in_(["online", "recently", "last_week"]))
            elif last_active != "all":
                query = query.filter(Lead.last_active == last_active)

        if account_id:
            query = query.filter(Lead.telegram_account_id == account_id)

        if exclude_group_id:
            # Hide leads that already joined/consumed an invite to this group
            query = query.outerjoin(
                GroupInvite,
                and_(
                    GroupInvite.lead_id == Lead.id,
                    GroupInvite.telegram_group_id == exclude_group_id,
                    GroupInvite.status == "completed",
                ),
            ).filter(GroupInvite.id.is_(None))

        total = query.count()

        leads = query.order_by(Lead.created_at.desc()).offset(
            (page - 1) * page_size
        ).limit(page_size).all()

        return leads, total

    def update_lead_status(self, lead: Lead, status: LeadStatus) -> Lead:
        """Update lead status."""
        lead.status = status
        if status == LeadStatus.CONTACTED:
            lead.last_contacted_at = datetime.now(timezone.utc)
        lead.last_interaction_at = datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(lead)
        return lead

    def assign_lead_to_staff(self, lead: Lead, staff_id: UUID | None) -> Lead:
        """Assign lead to staff member."""
        lead.staff_id = staff_id
        self.db.commit()
        self.db.refresh(lead)
        return lead

    def add_note(self, lead: Lead, staff: Staff, content: str) -> LeadNote:
        """Add a note to a lead."""
        note = LeadNote(
            lead_id=lead.id,
            staff_id=staff.id,
            content=content
        )
        self.db.add(note)

        # Log activity
        activity = LeadActivity(
            lead_id=lead.id,
            staff_id=staff.id,
            action="note_added",
            details={"note_preview": content[:100]}
        )
        self.db.add(activity)

        self.db.commit()
        self.db.refresh(note)
        return note

    def get_lead_notes(self, lead_id: UUID) -> list[LeadNote]:
        """Get all notes for a lead."""
        return self.db.query(LeadNote).filter(
            LeadNote.lead_id == lead_id
        ).order_by(LeadNote.created_at.desc()).all()

    def get_lead_activities(
        self,
        lead_id: UUID,
        limit: int = 50
    ) -> list[LeadActivity]:
        """Get activity timeline for a lead."""
        return self.db.query(LeadActivity).filter(
            LeadActivity.lead_id == lead_id
        ).order_by(LeadActivity.created_at.desc()).limit(limit).all()

    def log_activity(
        self,
        lead: Lead,
        action: str,
        staff: Staff | None = None,
        details: dict | None = None
    ) -> LeadActivity:
        """Log an activity for a lead."""
        activity = LeadActivity(
            lead_id=lead.id,
            staff_id=staff.id if staff else None,
            action=action,
            details=details
        )
        self.db.add(activity)
        self.db.commit()
        return activity

    def add_tag(self, lead: Lead, tag_id: UUID) -> LeadTag:
        """Add a tag to a lead."""
        existing = self.db.query(LeadTag).filter(
            LeadTag.lead_id == lead.id,
            LeadTag.tag_id == tag_id
        ).first()

        if existing:
            return existing

        lead_tag = LeadTag(lead_id=lead.id, tag_id=tag_id)
        self.db.add(lead_tag)
        self.db.commit()
        return lead_tag

    def remove_tag(self, lead: Lead, tag_id: UUID) -> bool:
        """Remove a tag from a lead."""
        result = self.db.query(LeadTag).filter(
            LeadTag.lead_id == lead.id,
            LeadTag.tag_id == tag_id
        ).delete()
        self.db.commit()
        return result > 0

    def get_all_tags(self) -> list[Tag]:
        """Get all available tags."""
        return self.db.query(Tag).order_by(Tag.name).all()

    def create_tag(self, name: str, color: str, description: str | None = None) -> Tag:
        """Create a new tag."""
        tag = Tag(name=name, color=color, description=description)
        self.db.add(tag)
        self.db.commit()
        self.db.refresh(tag)
        return tag

    # Follow-up methods
    def create_follow_up(
        self,
        lead: Lead,
        staff: Staff,
        scheduled_at: datetime,
        reason: str
    ) -> FollowUp:
        """Create a follow-up task."""
        follow_up = FollowUp(
            lead_id=lead.id,
            staff_id=staff.id,
            scheduled_at=scheduled_at,
            reason=reason,
            status="upcoming"
        )
        self.db.add(follow_up)

        # Log activity
        self.log_activity(
            lead=lead,
            action="follow_up_scheduled",
            staff=staff,
            details={"scheduled_at": scheduled_at.isoformat(), "reason": reason}
        )

        self.db.commit()
        self.db.refresh(follow_up)
        return follow_up

    def get_follow_ups(
        self,
        staff_id: UUID | None = None,
        status: str | None = None,
        upcoming: bool = False
    ) -> list[FollowUp]:
        """Get follow-ups with optional filters."""
        query = self.db.query(FollowUp).options(
            joinedload(FollowUp.lead),
            joinedload(FollowUp.staff)
        )

        if staff_id:
            query = query.filter(FollowUp.staff_id == staff_id)

        if status:
            query = query.filter(FollowUp.status == status)

        if upcoming:
            query = query.filter(
                FollowUp.status.in_(["upcoming", "due_today"]),
                FollowUp.scheduled_at >= datetime.now(timezone.utc)
            )

        return query.order_by(FollowUp.scheduled_at).all()

    def complete_follow_up(self, follow_up: FollowUp, notes: str | None = None) -> FollowUp:
        """Mark a follow-up as completed."""
        follow_up.status = "completed"
        follow_up.completed_at = datetime.now(timezone.utc)
        if notes:
            follow_up.notes = notes

        self.db.commit()
        self.db.refresh(follow_up)
        return follow_up

    def cancel_follow_up(self, follow_up: FollowUp) -> FollowUp:
        """Cancel a follow-up."""
        follow_up.status = "cancelled"
        self.db.commit()
        self.db.refresh(follow_up)
        return follow_up

    def get_dashboard_stats(self) -> dict:
        """Get dashboard statistics."""
        total_leads = self.db.query(Lead).count()
        new_leads = self.db.query(Lead).filter(
            Lead.status == LeadStatus.NEW
        ).count()
        contacted = self.db.query(Lead).filter(
            Lead.status == LeadStatus.CONTACTED
        ).count()
        interested = self.db.query(Lead).filter(
            Lead.status == LeadStatus.INTERESTED
        ).count()
        customers = self.db.query(Lead).filter(
            Lead.status == LeadStatus.CUSTOMER
        ).count()

        # Telegram contacts
        telegram_contacts = self.db.query(Lead).filter(
            Lead.telegram_contact_status == "added"
        ).count()

        return {
            "total_leads": total_leads,
            "new_leads": new_leads,
            "contacted": contacted,
            "interested": interested,
            "customers": customers,
            "telegram_contacts": telegram_contacts
        }

    def cleanup_invalid_leads(self, mode: str = "delete") -> dict:
        """
        Remove leads that are Restricted, Deleted, or have errors.
        mode: 'delete' (remove from DB) or 'archive' (move to archived status)
        Returns count of cleaned leads.
        """
        # Leads with invalid telegram status
        invalid_statuses = ["privacy_restricted", "invalid_user", "error"]

        query = self.db.query(Lead).filter(
            Lead.telegram_contact_status.in_(invalid_statuses)
        )

        leads_to_clean = query.all()
        count = len(leads_to_clean)

        if mode == "delete":
            for lead in leads_to_clean:
                self.db.delete(lead)
        elif mode == "archive":
            for lead in leads_to_clean:
                # Keep the factual contact status — the column is a Telegram
                # enum and has no "cleaned" value; archiving marks the CRM
                # status only.
                lead.status = LeadStatus.ARCHIVED

        self.db.commit()

        # Deleted (or archived) leads change each group's real member count —
        # keep imported_count in sync so filters that rely on it stay correct.
        if count > 0:
            member_counts = dict(
                self.db.query(GroupMember.group_id, func.count(GroupMember.lead_id))
                .group_by(GroupMember.group_id)
                .all()
            )
            for g in self.db.query(TelegramGroup).all():
                g.imported_count = member_counts.get(g.id, 0)
            self.db.commit()

        return {
            "cleaned_count": count,
            "mode": mode,
            "statuses_cleaned": invalid_statuses
        }
