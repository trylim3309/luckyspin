"""Contact service for Telegram contact management and group invitations."""
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy.orm import Session
from telethon.errors import (
    FloodWaitError,
    UserPrivacyRestrictedError,
    UserNotMutualContactError,
    UserAlreadyParticipantError,
    UserChannelsTooMuchError,
    ChatAdminRequiredError,
    InviteHashEmptyError,
    InviteHashExpiredError,
)

from app.config import get_settings
from app.core.encryption import decrypt_data
from app.models.job import (
    GroupInvite,
    Job,
    JobItem,
    JobStatus,
    JobType,
    TelegramContactAction,
)
from app.models.lead import Lead
from app.models.telegram import TelegramAccount, TelegramAccountStatus
from app.models.group import TelegramGroup
from app.core.fs import SESSION_DIR

settings = get_settings()


class ContactService:
    """Service for Telegram contact operations."""

    def __init__(self, db: Session):
        self.db = db

    async def add_contact(
        self,
        lead: Lead,
        account: TelegramAccount,
        staff_id: UUID | None = None
    ) -> TelegramContactAction:
        """Add a lead as Telegram contact."""
        # Check if flood wait has expired and reset status if so
        if account.status == TelegramAccountStatus.FLOOD_WAIT and account.flood_wait_until:
            if datetime.now(timezone.utc) >= account.flood_wait_until:
                account.status = TelegramAccountStatus.ACTIVE
                account.status_message = None
                account.flood_wait_until = None
                self.db.commit()

        if account.status != TelegramAccountStatus.ACTIVE:
            action = TelegramContactAction(
                lead_id=lead.id,
                telegram_account_id=account.id,
                staff_id=staff_id,
                status="failed",
                result="account_inactive",
                error_message="Telegram account is not active"
            )
            self.db.add(action)
            self.db.commit()
            return action

        session_string = decrypt_data(account.session.session_data_encrypted)

        from telethon import TelegramClient
        client = TelegramClient(
            f"{SESSION_DIR}/{account.id}",
            settings.telegram_api_id,
            settings.telegram_api_hash
        )

        action = TelegramContactAction(
            lead_id=lead.id,
            telegram_account_id=account.id,
            staff_id=staff_id,
            status="running"
        )
        self.db.add(action)
        self.db.commit()

        try:
            await client.start()
            await client.connect()

            # Use AddContactRequest
            from telethon.tl.functions.contacts import AddContactRequest
            from telethon.tl.types import InputUser

            if lead.username:
                entity = await client.get_entity(f"@{lead.username}")
                input_user = await client.get_input_entity(entity)
            else:
                entity = await client.get_entity(int(lead.telegram_user_id))
                input_user = await client.get_input_entity(entity)

            result = await client(AddContactRequest(
                id=input_user,
                first_name=lead.first_name or "Unknown",
                last_name=lead.last_name or "",
                phone=""
            ))

            # Update lead status
            lead.telegram_contact_status = "added"
            lead.telegram_contact_added_at = datetime.now(timezone.utc)

            action.status = "completed"
            action.result = "success"
            action.completed_at = datetime.now(timezone.utc)

        except UserPrivacyRestrictedError:
            action.status = "failed"
            action.result = "privacy_restricted"
            action.error_message = "User privacy settings prevent adding as contact"
            lead.telegram_contact_status = "privacy_restricted"

        except UserAlreadyParticipantError:
            action.status = "completed"
            action.result = "already_contact"
            action.completed_at = datetime.now(timezone.utc)
            lead.telegram_contact_status = "already_contact"

        except FloodWaitError as e:
            account.status = TelegramAccountStatus.FLOOD_WAIT
            account.flood_wait_until = datetime.now(timezone.utc).replace(
                microsecond=0
            ) + e.seconds
            account.status_message = f"Flood wait: {e.seconds}s"
            action.status = "failed"
            action.result = "flood_wait"
            action.error_message = f"Please wait {e.seconds} seconds"

        except Exception as e:
            action.status = "failed"
            action.result = "error"
            action.error_message = str(e)
            lead.telegram_contact_status = "error"
            print(f"[DEBUG add_contact] Error adding lead {lead.id}: {type(e).__name__}: {e}")

        finally:
            await client.disconnect()
            self.db.commit()
            self.db.refresh(action)

        return action

    async def invite_to_group(
        self,
        lead: Lead,
        group: TelegramGroup,
        account: TelegramAccount,
        staff_id: UUID | None = None
    ) -> GroupInvite:
        """Invite a lead to a Telegram group."""
        if account.status != TelegramAccountStatus.ACTIVE:
            invite = GroupInvite(
                lead_id=lead.id,
                telegram_group_id=group.id,
                telegram_account_id=account.id,
                staff_id=staff_id,
                status="failed",
                result="account_inactive",
                error_message="Telegram account is not active"
            )
            self.db.add(invite)
            self.db.commit()
            return invite

        session_string = decrypt_data(account.session.session_data_encrypted)

        from telethon import TelegramClient
        client = TelegramClient(
            f"{SESSION_DIR}/{account.id}",
            settings.telegram_api_id,
            settings.telegram_api_hash
        )

        invite = GroupInvite(
            lead_id=lead.id,
            telegram_group_id=group.id,
            telegram_account_id=account.id,
            staff_id=staff_id,
            status="running"
        )
        self.db.add(invite)
        self.db.commit()

        try:
            await client.start()
            await client.connect()

            # Use channels.inviteToChannel to invite user
            await client(
                lambda: client.channels.invite_to_channel(
                    channel=group.telegram_group_id,
                    users=[lead.telegram_user_id]
                )
            )

            invite.status = "completed"
            invite.result = "success"
            invite.completed_at = datetime.now(timezone.utc)
            lead.company_group_status = "member"

        except UserPrivacyRestrictedError:
            invite.status = "failed"
            invite.result = "privacy_restricted"
            invite.error_message = "User privacy settings prevent invitation"
            invite.invite_method = "link_fallback"

        except UserNotMutualContactError:
            invite.status = "failed"
            invite.result = "not_mutual_contact"
            invite.error_message = "User is not a mutual contact"
            invite.invite_method = "link_fallback"

        except UserAlreadyParticipantError:
            invite.status = "completed"
            invite.result = "already_member"
            invite.completed_at = datetime.now(timezone.utc)
            lead.company_group_status = "member"

        except UserChannelsTooMuchError:
            invite.status = "failed"
            invite.result = "user_channels_too_much"
            invite.error_message = "User has joined too many channels"
            invite.invite_method = "link_fallback"

        except (InviteHashEmptyError, InviteHashExpiredError):
            invite.status = "failed"
            invite.result = "invite_link_invalid"
            invite.error_message = "Group invite link is invalid or expired"

        except ChatAdminRequiredError:
            invite.status = "failed"
            invite.result = "admin_required"
            invite.error_message = "Bot doesn't have admin rights to invite"

        except FloodWaitError as e:
            account.status = TelegramAccountStatus.FLOOD_WAIT
            account.flood_wait_until = datetime.now(timezone.utc).replace(
                microsecond=0
            ) + e.seconds
            account.status_message = f"Flood wait: {e.seconds}s"
            invite.status = "failed"
            invite.result = "flood_wait"
            invite.error_message = f"Please wait {e.seconds} seconds"

        except Exception as e:
            invite.status = "failed"
            invite.result = "error"
            invite.error_message = str(e)

        finally:
            await client.disconnect()
            self.db.commit()
            self.db.refresh(invite)

        return invite

    def create_job(
        self,
        job_type: JobType,
        account_id: UUID,
        staff_id: UUID,
        params: dict | None = None
    ) -> Job:
        """Create a background job."""
        job = Job(
            job_type=job_type,
            telegram_account_id=account_id,
            staff_id=staff_id,
            status=JobStatus.QUEUED,
            params=params
        )
        self.db.add(job)
        self.db.commit()
        return job

    def get_job(self, job_id: UUID) -> Job | None:
        """Get a job by ID."""
        return self.db.query(Job).filter(Job.id == job_id).first()

    def get_jobs(
        self,
        page: int = 1,
        page_size: int = 20,
        status: JobStatus | None = None
    ) -> tuple[list[Job], int]:
        """Get paginated jobs."""
        query = self.db.query(Job)

        if status:
            query = query.filter(Job.status == status)

        total = query.count()
        jobs = query.order_by(Job.created_at.desc()).offset(
            (page - 1) * page_size
        ).limit(page_size).all()

        return jobs, total

    def update_job_progress(
        self,
        job: Job,
        processed: int,
        successful: int = 0,
        failed: int = 0,
        skipped: int = 0
    ) -> None:
        """Update job progress."""
        job.processed_items = processed
        job.successful_items = successful
        job.failed_items = failed
        job.skipped_items = skipped
        job.progress_percent = int((processed / job.total_items * 100)) if job.total_items > 0 else 0
        self.db.commit()

    def complete_job(self, job: Job, status: JobStatus = JobStatus.COMPLETED) -> None:
        """Mark a job as completed."""
        job.status = status
        job.completed_at = datetime.now(timezone.utc)
        job.progress_percent = 100
        self.db.commit()

    def pause_job(self, job: Job) -> None:
        """Pause a running job."""
        job.status = JobStatus.PAUSED
        self.db.commit()

    def resume_job(self, job: Job) -> None:
        """Resume a paused job."""
        job.status = JobStatus.QUEUED
        self.db.commit()
