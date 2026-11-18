"""Group service for managing Telegram groups and imports."""
import asyncio
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from telethon.errors import FloodWaitError, UserPrivacyRestrictedError

from app.config import get_settings
from app.core.encryption import decrypt_data
from app.models.group import GroupMember, GroupPurpose, GroupType, TelegramGroup
from app.models.lead import Lead
from app.models.job import GroupInvite
from app.models.telegram import TelegramAccount, TelegramAccountStatus
from app.core.fs import SESSION_DIR

settings = get_settings()


def presence_category(status) -> str:
    """Map a Telethon user status to a coarse presence bucket.

    Buckets: online, recently, last_week, last_month, long_ago, hidden.
    Used for the leads list "Last Active" column/filter so the team can
    prioritize active Telegram users.
    """
    from datetime import timedelta
    if status is None:
        return "hidden"
    name = type(status).__name__
    if name == "UserStatusOnline":
        return "online"
    if name == "UserStatusRecently":
        return "recently"
    if name == "UserStatusLastWeek":
        return "last_week"
    if name == "UserStatusLastMonth":
        return "last_month"
    if name == "UserStatusLongAgo":
        return "long_ago"
    if name == "UserStatusOffline":
        seen = getattr(status, "was_online", None) or getattr(status, "last_time", None)
        if seen:
            if seen.tzinfo is None:
                seen = seen.replace(tzinfo=timezone.utc)
            delta = datetime.now(timezone.utc) - seen
            if delta < timedelta(days=3):
                return "recently"
            if delta < timedelta(days=8):
                return "last_week"
            if delta < timedelta(days=31):
                return "last_month"
        return "long_ago"
    return "hidden"


class GroupService:
    """Service for group operations."""

    # In-memory preview cache: {account_id: (computed_at, result)}. Telethon
    # walks the account's *entire* chat list to count groups (can take tens of
    # seconds on busy accounts), so we cache results and only rescan after a
    # TTL — or when a real load changes anything.
    _preview_cache: dict = {}
    _preview_ttl_seconds = 180
    # One Telethon client per account: concurrent access to the same session
    # file raises "sqlite3.OperationalError: database is locked", so previews
    # for the same account are serialized.
    _preview_locks: dict = {}

    def __init__(self, db: Session):
        self.db = db

    def get_group(self, group_id: UUID) -> TelegramGroup | None:
        """Get a group by ID."""
        return self.db.query(TelegramGroup).filter(
            TelegramGroup.id == group_id
        ).first()

    def get_group_by_telegram_id(
        self,
        telegram_group_id: int,
        account_id: UUID
    ) -> TelegramGroup | None:
        """Get a group by Telegram group ID."""
        return self.db.query(TelegramGroup).filter(
            TelegramGroup.telegram_group_id == telegram_group_id,
            TelegramGroup.telegram_account_id == account_id
        ).first()

    def get_groups_by_account(
        self,
        account_id: UUID,
        purpose: GroupPurpose | None = None
    ) -> list[TelegramGroup]:
        """Get all groups for an account."""
        query = self.db.query(TelegramGroup).filter(
            TelegramGroup.telegram_account_id == account_id
        )
        if purpose:
            query = query.filter(TelegramGroup.purpose == purpose)
        return query.order_by(TelegramGroup.name).all()

    def get_source_groups(self) -> list[TelegramGroup]:
        """Get all source groups."""
        return self.db.query(TelegramGroup).filter(
            TelegramGroup.purpose.in_([GroupPurpose.SOURCE, GroupPurpose.BOTH])
        ).order_by(TelegramGroup.name).all()

    def get_destination_groups(self) -> list[TelegramGroup]:
        """Get all destination groups."""
        return self.db.query(TelegramGroup).filter(
            TelegramGroup.purpose.in_([GroupPurpose.DESTINATION, GroupPurpose.BOTH])
        ).order_by(TelegramGroup.name).all()

    async def load_groups_from_telegram(
        self,
        account: TelegramAccount
    ) -> dict:
        """Load all groups accessible by the Telegram account."""
        from app.services.telegram import TelegramService

        if account.status != TelegramAccountStatus.ACTIVE:
            return {
                "success": False,
                "message": "Account is not active",
                "groups_loaded": 0,
                "errors": ["Account status is not active"]
            }

        telegram_service = TelegramService(self.db)

        # Get decrypted session
        if not account.session:
            return {
                "success": False,
                "message": "No session found",
                "groups_loaded": 0,
                "errors": ["No active session"]
            }

        session_string = decrypt_data(account.session.session_data_encrypted)

        from telethon import TelegramClient
        client = TelegramClient(
            f"{SESSION_DIR}/{account.id}",
            settings.telegram_api_id,
            settings.telegram_api_hash
        )

        errors = []
        groups_loaded = 0

        try:
            await client.start()
            await client.connect()

            # Get all dialogs (conversations)
            dialogs = await client.get_dialogs()

            for dialog in dialogs:
                entity = dialog.entity

                # Skip users and bots
                if hasattr(entity, 'phone'):
                    continue

                # Check if it's a group, supergroup, or channel
                if hasattr(entity, 'title') and (
                    isinstance(entity, type(None)) or
                    hasattr(entity, 'megagroup') or
                    hasattr(entity, 'broadcast') or
                    hasattr(entity, 'gigagroup')
                ):
                    # Determine group type
                    if hasattr(entity, 'broadcast') and entity.broadcast:
                        group_type = GroupType.CHANNEL
                    elif hasattr(entity, 'megagroup') and entity.megagroup:
                        group_type = GroupType.SUPERGROUP
                    else:
                        group_type = GroupType.GROUP

                    # Check if group already exists
                    existing = self.get_group_by_telegram_id(entity.id, account.id)

                    if existing:
                        # Update existing group
                        existing.name = entity.title
                        existing.username = getattr(entity, 'username', None)
                        # Dialog entities usually carry no participant count
                        # (None). Never wipe a known value with None; true
                        # counts are fetched by the full-info pass below.
                        if getattr(entity, 'participant_count', None):
                            existing.member_count = entity.participant_count
                        existing.last_fetched_at = datetime.now(timezone.utc)
                    else:
                        # Create new group
                        access_hash = getattr(entity, 'access_hash', '0')
                        group = TelegramGroup(
                            telegram_account_id=account.id,
                            name=entity.title,
                            username=getattr(entity, 'username', None),
                            telegram_group_id=entity.id,
                            access_hash=str(access_hash),
                            type=group_type,
                            purpose=GroupPurpose.SOURCE,  # Default to source
                            member_count=getattr(entity, 'participant_count', None),
                            description=getattr(entity, 'about', None),
                            is_verified=getattr(entity, 'verified', False),
                            last_fetched_at=datetime.now(timezone.utc)
                        )
                        self.db.add(group)
                        groups_loaded += 1

            # The dialog list never includes member counts — fetch them via
            # full-channel info for every group that is missing one, using the
            # same client connection.
            from telethon.tl.functions.channels import GetFullChannelRequest
            groups_missing_count = self.db.query(TelegramGroup).filter(
                TelegramGroup.telegram_account_id == account.id,
                TelegramGroup.member_count.is_(None),
                TelegramGroup.type.in_([GroupType.SUPERGROUP, GroupType.CHANNEL])
            ).all()
            for g in groups_missing_count:
                try:
                    entity = await client.get_entity(g.telegram_group_id)
                    full = await client(GetFullChannelRequest(channel=entity))
                    g.member_count = full.full_chat.participants_count
                except Exception:
                    continue  # leave count empty; refresh-info can fill it later
                await asyncio.sleep(0.05)  # gentle on the rate limits

            # Download group profile photos so the UI can show real avatars.
            # Stored under uploads/groups/g_<telegram_group_id>.jpg and served
            # unauthenticated via the static /api/files mount (same as promos).
            from pathlib import Path as _Path
            _photo_dir = _Path(settings.instance_upload_root) / "groups"
            _photo_dir.mkdir(parents=True, exist_ok=True)
            for g in self.db.query(TelegramGroup).filter(
                TelegramGroup.telegram_account_id == account.id
            ).all():
                photo_path = _photo_dir / f"g_{g.telegram_group_id}.jpg"
                if photo_path.exists():
                    continue  # already downloaded
                try:
                    entity = await client.get_entity(g.telegram_group_id)
                    # Note: entity.photo is a ChatPhoto which download_media
                    # rejects, and this Telethon build has no
                    # download_profile_photos — get_profile_photos returns real
                    # Photo objects that download_media accepts.
                    photos = await client.get_profile_photos(entity, limit=1)
                    if not photos:
                        continue  # group has no photo — initials fallback
                    await client.download_media(photos[0], file=str(photo_path))
                except Exception:
                    continue
                await asyncio.sleep(0.05)  # gentle on the rate limits

            self.db.commit()

            # A real load just changed the account's saved groups, so any
            # cached preview is stale — force a fresh scan next time.
            self._preview_cache.pop(str(account.id), None)

            return {
                "success": True,
                "message": f"Loaded {groups_loaded} new groups",
                "groups_loaded": groups_loaded,
                "errors": errors
            }

        except FloodWaitError as e:
            account.status = TelegramAccountStatus.FLOOD_WAIT
            account.flood_wait_until = datetime.now(timezone.utc).replace(
                microsecond=0
            ) + e.seconds
            account.status_message = f"Flood wait: {e.seconds}s"
            self.db.commit()
            return {
                "success": False,
                "message": f"Flood wait error: try again in {e.seconds} seconds",
                "groups_loaded": 0,
                "errors": [f"FloodWait: {e.seconds}s"]
            }
        except Exception as e:
            errors.append(str(e))
            return {
                "success": False,
                "message": f"Error loading groups: {str(e)}",
                "groups_loaded": groups_loaded,
                "errors": errors
            }
        finally:
            await client.disconnect()

    async def preview_groups_from_telegram(
        self,
        account: TelegramAccount
    ) -> dict:
        """Count groups accessible by an account without saving anything.

        Used to show "X groups left to load" before the user commits to loading.
        Mirrors load_groups_from_telegram's entity filter so the numbers match.
        """
        if account.status != TelegramAccountStatus.ACTIVE or not account.session:
            return {
                "success": False,
                "message": "Account is not active",
                "total_groups": 0,
                "new_groups": 0,
            }

        # Serve cached result when fresh enough
        cached = self._preview_cache.get(str(account.id))
        if cached:
            computed_at, result = cached
            age = (datetime.now(timezone.utc) - computed_at).total_seconds()
            if age < self._preview_ttl_seconds:
                return result

        lock = self._preview_locks.setdefault(str(account.id), asyncio.Lock())
        async with lock:
            # Re-check cache: another call may have just finished the scan
            cached = self._preview_cache.get(str(account.id))
            if cached:
                computed_at, result = cached
                age = (datetime.now(timezone.utc) - computed_at).total_seconds()
                if age < self._preview_ttl_seconds:
                    return result

            from telethon import TelegramClient
            client = TelegramClient(
                f"{SESSION_DIR}/{account.id}",
                settings.telegram_api_id,
                settings.telegram_api_hash
            )

            total_groups = 0
            new_groups = 0
            try:
                await client.start()
                await client.connect()

                dialogs = await client.get_dialogs()

                for dialog in dialogs:
                    entity = dialog.entity

                    # Skip users and bots (same filter as load)
                    if hasattr(entity, 'phone'):
                        continue

                    if hasattr(entity, 'title') and (
                        hasattr(entity, 'megagroup') or
                        hasattr(entity, 'broadcast') or
                        hasattr(entity, 'gigagroup')
                    ):
                        total_groups += 1
                        if not self.get_group_by_telegram_id(entity.id, account.id):
                            new_groups += 1

                result = {
                    "success": True,
                    "total_groups": total_groups,
                    "new_groups": new_groups,
                }
                self._preview_cache[str(account.id)] = (datetime.now(timezone.utc), result)
                return result

            except FloodWaitError as e:
                return {
                    "success": False,
                    "message": f"Flood wait: try again in {e.seconds} seconds",
                    "total_groups": 0,
                    "new_groups": 0,
                }
            except Exception as e:
                return {
                    "success": False,
                    "message": f"Error: {str(e)[:100]}",
                    "total_groups": total_groups,
                    "new_groups": new_groups,
                }
            finally:
                await client.disconnect()

    async def resolve_group_by_link(
        self,
        account: TelegramAccount,
        link: str
    ) -> dict:
        """Resolve a Telegram group by username or invite link."""
        from app.services.telegram import TelegramService

        if account.status != TelegramAccountStatus.ACTIVE:
            return {
                "success": False,
                "message": "Account is not active",
                "group": None,
                "errors": ["Account status is not active"]
            }

        if not account.session:
            return {
                "success": False,
                "message": "No session found",
                "group": None,
                "errors": ["No active session"]
            }

        session_string = decrypt_data(account.session.session_data_encrypted)

        from telethon import TelegramClient
        client = TelegramClient(
            f"{SESSION_DIR}/{account.id}",
            settings.telegram_api_id,
            settings.telegram_api_hash
        )

        try:
            await client.start()
            await client.connect()

            # Use get_entity to resolve username or invite link
            entity = await client.get_entity(link)

            # Validate this is a group/channel, not a user
            # Users have phone numbers and no participant_count
            is_channel = getattr(entity, 'broadcast', False)
            is_group = getattr(entity, 'megagroup', False) or getattr(entity, 'gigagroup', False)
            has_participants = hasattr(entity, 'participant_count') or hasattr(entity, 'participants_count')

            if not (is_channel or is_group or has_participants):
                return {
                    "success": False,
                    "message": "The resolved entity is a user, not a group. Please provide a group username or link.",
                    "group": None,
                    "errors": ["Resolved entity is a user"]
                }

            # Determine group type
            if hasattr(entity, 'broadcast') and entity.broadcast:
                group_type = GroupType.CHANNEL
            elif hasattr(entity, 'megagroup') and entity.megagroup:
                group_type = GroupType.SUPERGROUP
            else:
                group_type = GroupType.GROUP

            # Check if group already exists
            existing = self.get_group_by_telegram_id(entity.id, account.id)
            is_new = existing is None

            if existing:
                # Update existing group
                existing.name = entity.title
                existing.username = getattr(entity, 'username', None)
                if getattr(entity, 'participant_count', None):
                    existing.member_count = entity.participant_count
                existing.last_fetched_at = datetime.now(timezone.utc)
                group = existing
            else:
                # Create new group
                access_hash = getattr(entity, 'access_hash', '0')
                group = TelegramGroup(
                    telegram_account_id=account.id,
                    name=entity.title,
                    username=getattr(entity, 'username', None),
                    telegram_group_id=entity.id,
                    access_hash=str(access_hash),
                    type=group_type,
                    purpose=GroupPurpose.SOURCE,  # Default to source
                    member_count=getattr(entity, 'participant_count', None),
                    description=getattr(entity, 'about', None),
                    is_verified=getattr(entity, 'verified', False),
                    last_fetched_at=datetime.now(timezone.utc)
                )
                self.db.add(group)

            self.db.commit()
            self.db.refresh(group)

            return {
                "success": True,
                "message": f"Found group: {group.name}",
                "group": group,
                "is_new": is_new,
                "errors": []
            }

        except FloodWaitError as e:
            account.status = TelegramAccountStatus.FLOOD_WAIT
            account.flood_wait_until = datetime.now(timezone.utc).replace(
                microsecond=0
            ) + e.seconds
            account.status_message = f"Flood wait: {e.seconds}s"
            self.db.commit()
            return {
                "success": False,
                "message": f"Flood wait error: try again in {e.seconds} seconds",
                "group": None,
                "errors": [f"FloodWait: {e.seconds}s"]
            }
        except ValueError as e:
            return {
                "success": False,
                "message": f"Could not resolve group: {str(e)}",
                "group": None,
                "errors": [str(e)]
            }
        except Exception as e:
            return {
                "success": False,
                "message": f"Error resolving group: {str(e)}",
                "group": None,
                "errors": [str(e)]
            }
        finally:
            await client.disconnect()

    async def join_group_by_link(
        self,
        invite_link: str,
        account: TelegramAccount
    ) -> dict:
        """Join a group via invite link."""
        if account.status != TelegramAccountStatus.ACTIVE:
            return {
                "success": False,
                "message": "Account is not active",
                "group": None
            }

        if not account.session:
            return {
                "success": False,
                "message": "No session found",
                "group": None
            }

        from telethon import TelegramClient
        from telethon.tl.functions.messages import ImportChatInviteRequest, JoinChannelRequest
        client = TelegramClient(
            f"{SESSION_DIR}/{account.id}",
            settings.telegram_api_id,
            settings.telegram_api_hash
        )

        try:
            await client.start()
            await client.connect()

            # Check if it's a public group link (https://t.me/username)
            if "/joinchat/" not in invite_link:
                # Public group - use JoinChannelRequest
                # Extract username from link
                username = invite_link.rstrip("/").split("/")[-1]
                entity = await client.get_entity(username)
                result = await client(JoinChannelRequest(entity))
                return {
                    "success": True,
                    "message": f"Joined {username}",
                    "group_id": entity.id,
                    "title": getattr(entity, 'title', username)
                }
            else:
                # Private group - use ImportChatInviteRequest
                result = await client(ImportChatInviteRequest(invite_link))

                # Get the chat info
                if hasattr(result, 'chats') and result.chats:
                    chat = result.chats[0]
                    return {
                        "success": True,
                        "message": f"Joined {chat.title}",
                        "group_id": chat.id,
                        "title": chat.title
                    }
                else:
                    return {
                        "success": True,
                        "message": "Joined group",
                        "group_id": None,
                        "title": None
                    }

        except FloodWaitError as e:
            account.status = TelegramAccountStatus.FLOOD_WAIT
            account.flood_wait_until = datetime.now(timezone.utc).replace(
                microsecond=0
            ) + e.seconds
            account.status_message = f"Flood wait: {e.seconds}s"
            self.db.commit()
            return {
                "success": False,
                "message": f"Flood wait: try again in {e.seconds} seconds",
                "group": None
            }
        except Exception as e:
            error_msg = str(e)
            # Check for specific errors
            if "expired" in error_msg.lower() or "not valid" in error_msg.lower():
                return {
                    "success": False,
                    "message": "Invite link has expired. Please get a new invite link from the group and try again.",
                    "group": None
                }
            elif "already" in error_msg.lower() and "member" in error_msg.lower():
                return {
                    "success": False,
                    "message": "Already a member of this group.",
                    "group": None
                }
            elif "username not" in error_msg.lower() or "not found" in error_msg.lower():
                return {
                    "success": False,
                    "message": "Group not found. Please check the link.",
                    "group": None
                }
            else:
                return {
                    "success": False,
                    "message": f"Error joining group: {error_msg}",
                    "group": None
                }
        finally:
            await client.disconnect()

    async def join_group_by_username(
        self,
        username: str,
        account: TelegramAccount
    ) -> dict:
        """Join a public group by username."""
        if account.status != TelegramAccountStatus.ACTIVE:
            return {
                "success": False,
                "message": "Account is not active",
                "group": None
            }

        if not account.session:
            return {
                "success": False,
                "message": "No session found",
                "group": None
            }

        from telethon import TelegramClient
        from telethon.tl.functions.channels import JoinChannelRequest
        client = TelegramClient(
            f"{SESSION_DIR}/{account.id}",
            settings.telegram_api_id,
            settings.telegram_api_hash
        )

        try:
            await client.start()
            await client.connect()

            # Clean username (remove @ if present)
            username = username.lstrip("@")

            # Get entity and join
            entity = await client.get_entity(username)
            await client(JoinChannelRequest(entity))

            # Record the group so it shows up in Source Groups (loadable/
            # importable immediately) instead of requiring a fresh scan.
            existing = self.get_group_by_telegram_id(entity.id, account.id)
            if not existing:
                group_type = GroupType.CHANNEL if getattr(entity, 'broadcast', False) else GroupType.SUPERGROUP
                self.db.add(TelegramGroup(
                    telegram_account_id=account.id,
                    name=getattr(entity, 'title', username),
                    username=getattr(entity, 'username', None) or username,
                    telegram_group_id=entity.id,
                    access_hash=str(getattr(entity, 'access_hash', '0')),
                    type=group_type,
                    purpose=GroupPurpose.SOURCE,
                    member_count=getattr(entity, 'participant_count', None),
                    last_fetched_at=datetime.now(timezone.utc),
                ))
                self.db.commit()

            return {
                "success": True,
                "message": f"Joined {username}",
                "group_id": entity.id,
                "title": getattr(entity, 'title', username)
            }

        except FloodWaitError as e:
            account.status = TelegramAccountStatus.FLOOD_WAIT
            account.flood_wait_until = datetime.now(timezone.utc).replace(
                microsecond=0
            ) + e.seconds
            account.status_message = f"Flood wait: {e.seconds}s"
            self.db.commit()
            return {
                "success": False,
                "message": f"Flood wait: try again in {e.seconds} seconds",
                "group": None
            }
        except Exception as e:
            error_msg = str(e)
            if "already" in error_msg.lower() and "member" in error_msg.lower():
                return {
                    "success": False,
                    "message": "Already a member of this group.",
                    "group": None
                }
            elif "username not" in error_msg.lower() or "not found" in error_msg.lower():
                return {
                    "success": False,
                    "message": "Group not found. Please check the username.",
                    "group": None
                }
            else:
                return {
                    "success": False,
                    "message": f"Error joining group: {error_msg}",
                    "group": None
                }
        finally:
            await client.disconnect()

    async def import_members_from_group(
        self,
        group: TelegramGroup,
        account: TelegramAccount
    ) -> dict:
        """Import members from a Telegram group."""
        if account.status != TelegramAccountStatus.ACTIVE:
            return {
                "success": False,
                "message": "Account is not active",
                "total_members": 0,
                "new_leads": 0,
                "existing_leads": 0,
                "skipped": 0,
                "errors": ["Account is not active"]
            }

        session_string = decrypt_data(account.session.session_data_encrypted)

        from telethon import TelegramClient
        client = TelegramClient(
            f"{SESSION_DIR}/{account.id}",
            settings.telegram_api_id,
            settings.telegram_api_hash
        )

        errors = []
        total_members = 0
        new_leads = 0
        existing_leads = 0
        skipped = 0
        # Lead photos are downloaded after the participant loop (concurrently)
        photo_users = []

        try:
            await client.start()
            await client.connect()

            # Get participants
            try:
                participants = await client.get_participants(
                    group.telegram_group_id,
                    limit=None
                )
            except UserPrivacyRestrictedError:
                return {
                    "success": False,
                    "message": "Privacy restricted: cannot fetch members",
                    "total_members": 0,
                    "new_leads": 0,
                    "existing_leads": 0,
                    "skipped": 0,
                    "errors": ["UserPrivacyRestrictedError"]
                }

            # Iterate with error handling for problematic users
            try:
                # Handle both async iterator and regular list
                if hasattr(participants, '__aiter__'):
                    # It's an async iterator - use async for
                    async for user in participants:
                        try:
                            total_members += 1

                            # Skip bots
                            if user.bot:
                                skipped += 1
                                continue

                            photo_users.append(user)

                            # Check if lead already exists
                            existing_lead = self.db.query(Lead).filter(
                                Lead.telegram_user_id == user.id
                            ).first()

                            if existing_lead:
                                existing_leads += 1

                                # Update telegram_account_id if not set
                                if not existing_lead.telegram_account_id:
                                    existing_lead.telegram_account_id = account.id

                                # Refresh presence — it changes over time
                                existing_lead.last_active = presence_category(
                                    getattr(user, "status", None)
                                )

                                # Check if this group is already recorded
                                existing_membership = self.db.query(GroupMember).filter(
                                    GroupMember.lead_id == existing_lead.id,
                                    GroupMember.group_id == group.id
                                ).first()

                                if not existing_membership:
                                    membership = GroupMember(
                                        group_id=group.id,
                                        lead_id=existing_lead.id
                                    )
                                    self.db.add(membership)
                            else:
                                # Create new lead
                                lead = Lead(
                                    telegram_user_id=user.id,
                                    access_hash=str(user.access_hash) if hasattr(user, 'access_hash') else '0',
                                    first_name=user.first_name,
                                    last_name=user.last_name,
                                    username=user.username,
                                    phone=user.phone if hasattr(user, 'phone') else None,
                                    has_phone=bool(user.phone) if hasattr(user, 'phone') else False,
                                    is_bot=user.bot if hasattr(user, 'bot') else False,
                                    is_verified=user.verified if hasattr(user, 'verified') else False,
                                    is_premium=user.premium if hasattr(user, 'premium') else False,
                                    telegram_account_id=account.id,
                                    last_active=presence_category(getattr(user, "status", None)),
                                )

                                score = 0
                                factors = {}
                                if user.username:
                                    score += 10
                                    factors["has_username"] = 10
                                if user.phone:
                                    score += 20
                                    factors["has_phone"] = 20
                                if user.premium:
                                    score += 15
                                    factors["is_premium"] = 15
                                lead.lead_score = score
                                lead.score_factors = factors

                                self.db.add(lead)
                                self.db.flush()

                                membership = GroupMember(
                                    group_id=group.id,
                                    lead_id=lead.id
                                )
                                self.db.add(membership)

                                new_leads += 1
                        except Exception as e:
                            skipped += 1
                            continue
                else:
                    # It's a regular list - use regular for
                    for user in participants:
                        try:
                            total_members += 1

                            if user.bot:
                                skipped += 1
                                continue

                            photo_users.append(user)

                            existing_lead = self.db.query(Lead).filter(
                                Lead.telegram_user_id == user.id
                            ).first()

                            if existing_lead:
                                existing_leads += 1

                                if not existing_lead.telegram_account_id:
                                    existing_lead.telegram_account_id = account.id

                                # Refresh presence — it changes over time
                                existing_lead.last_active = presence_category(
                                    getattr(user, "status", None)
                                )

                                existing_membership = self.db.query(GroupMember).filter(
                                    GroupMember.lead_id == existing_lead.id,
                                    GroupMember.group_id == group.id
                                ).first()

                                if not existing_membership:
                                    membership = GroupMember(
                                        group_id=group.id,
                                        lead_id=existing_lead.id
                                    )
                                    self.db.add(membership)
                            else:
                                lead = Lead(
                                    telegram_user_id=user.id,
                                    access_hash=str(user.access_hash) if hasattr(user, 'access_hash') else '0',
                                    first_name=user.first_name,
                                    last_name=user.last_name,
                                    username=user.username,
                                    phone=user.phone if hasattr(user, 'phone') else None,
                                    has_phone=bool(user.phone) if hasattr(user, 'phone') else False,
                                    is_bot=user.bot if hasattr(user, 'bot') else False,
                                    is_verified=user.verified if hasattr(user, 'verified') else False,
                                    is_premium=user.premium if hasattr(user, 'premium') else False,
                                    telegram_account_id=account.id,
                                    last_active=presence_category(getattr(user, "status", None)),
                                )

                                score = 0
                                factors = {}
                                if user.username:
                                    score += 10
                                    factors["has_username"] = 10
                                if user.phone:
                                    score += 20
                                    factors["has_phone"] = 20
                                if user.premium:
                                    score += 15
                                    factors["is_premium"] = 15
                                lead.lead_score = score
                                lead.score_factors = factors

                                self.db.add(lead)
                                self.db.flush()

                                membership = GroupMember(
                                    group_id=group.id,
                                    lead_id=lead.id
                                )
                                self.db.add(membership)

                                new_leads += 1
                        except Exception as e:
                            skipped += 1
                            continue
            except Exception as e:
                # Error during iteration - log it but continue with what we have
                if total_members > 0 and (new_leads > 0 or existing_leads > 0):
                    # We processed some users before the error - that's OK, continue
                    pass
                else:
                    # No users processed - return error
                    return {
                        "success": False,
                        "message": f"Error fetching members: {str(e)[:100]}",
                        "total_members": total_members,
                        "new_leads": new_leads,
                        "existing_leads": existing_leads,
                        "skipped": skipped,
                        "errors": [str(e)[:100]]
                    }

            # Update group imported count
            group.imported_count = self.db.query(Lead).join(
                GroupMember,
                Lead.id == GroupMember.lead_id
            ).filter(
                GroupMember.group_id == group.id
            ).count()

            self.db.commit()

            # Download lead profile photos (best effort, concurrent) so the UI
            # can show real avatars. Stored as uploads/leads/u_<user_id>.jpg,
            # served via the static /api/files mount.
            from pathlib import Path as _Path
            _lead_photo_dir = _Path(settings.instance_upload_root) / "leads"
            _lead_photo_dir.mkdir(parents=True, exist_ok=True)
            sem = asyncio.Semaphore(10)

            async def _download_lead_photo(u):
                photo_path = _lead_photo_dir / f"u_{u.id}.jpg"
                if photo_path.exists():
                    return
                async with sem:
                    try:
                        photos = await client.get_profile_photos(u, limit=1)
                        if photos:
                            await client.download_media(photos[0], file=str(photo_path))
                    except Exception:
                        pass  # photo is optional — initials fallback covers it

            _BATCH = 50
            for i in range(0, len(photo_users), _BATCH):
                await asyncio.gather(*(
                    _download_lead_photo(u) for u in photo_users[i:i + _BATCH]
                ))
                await asyncio.sleep(0.3)  # gentle on the rate limits

            # Detect hidden member list: Telegram returned nothing usable while
            # the group itself reports many members. Telegram hides a group's
            # member list from normal accounts when the admin enables it (or in
            # "gigagroup"-style groups) -> importing is simply not possible.
            if (
                new_leads == 0
                and existing_leads == 0
                and (group.member_count or 0) > 5
                and (total_members - skipped) < 5
            ):
                # Remember the lock so the UI can flag this group up front
                group.members_hidden = True
                self.db.commit()
                return {
                    "success": False,
                    "members_hidden": True,
                    "message": (
                        f"🔒 This group hides its member list from Telegram "
                        f"(admin-restricted). {group.member_count} members exist, "
                        f"but none are visible or importable with this account. "
                        f"Try another source group."
                    ),
                    "total_members": total_members,
                    "new_leads": new_leads,
                    "existing_leads": existing_leads,
                    "skipped": skipped,
                    "errors": ["members_hidden"]
                }

            # Members actually arrived — a previous lock marking no longer applies
            if group.members_hidden:
                group.members_hidden = False

            return {
                "success": True,
                "message": f"Imported {new_leads} new leads from {total_members} members",
                "total_members": total_members,
                "new_leads": new_leads,
                "existing_leads": existing_leads,
                "skipped": skipped,
                "errors": errors
            }

        except FloodWaitError as e:
            account.status = TelegramAccountStatus.FLOOD_WAIT
            account.flood_wait_until = datetime.now(timezone.utc).replace(
                microsecond=0
            ) + e.seconds
            account.status_message = f"Flood wait: {e.seconds}s"
            self.db.commit()
            return {
                "success": False,
                "message": f"Flood wait: try again in {e.seconds} seconds",
                "total_members": total_members,
                "new_leads": new_leads,
                "existing_leads": existing_leads,
                "skipped": skipped,
                "errors": [f"FloodWait: {e.seconds}s"]
            }
        except Exception as e:
            self.db.rollback()
            return {
                "success": False,
                "message": f"Error importing: {str(e)}",
                "total_members": total_members,
                "new_leads": new_leads,
                "existing_leads": existing_leads,
                "skipped": skipped,
                "errors": errors + [str(e)]
            }
        finally:
            await client.disconnect()

    async def refresh_member_counts(
        self,
        account: TelegramAccount,
        force: bool = False,
    ) -> dict:
        """Re-read member counts from Telegram for this account's groups.

        By default only groups that have no member_count yet are refreshed;
        pass force=True to re-read every group. Each group is also probed
        once for participant visibility: when Telegram refuses the read
        (admin hides the member list) the group is marked members_hidden so
        it lands in the Locked tab without waiting for a failed import.
        """
        from telethon import TelegramClient
        from telethon.errors import ChatAdminRequiredError, ChannelPrivateError
        from telethon.tl.functions.channels import (
            GetFullChannelRequest,
            GetParticipantsRequest,
        )
        from telethon.tl.functions.messages import GetFullChatRequest
        from telethon.tl.types import (
            ChannelParticipantsSearch,
            ChatParticipantsForbidden,
            InputPeerChannel,
            InputPeerChat,
        )

        if account.status != TelegramAccountStatus.ACTIVE:
            return {
                "success": False,
                "message": "Account is not active",
                "checked": 0,
                "updated": 0,
                "now_hidden": 0,
                "errors": ["Account is not active"],
            }

        if not account.session:
            return {
                "success": False,
                "message": "No session found",
                "checked": 0,
                "updated": 0,
                "now_hidden": 0,
                "errors": ["No active session"],
            }

        query = self.db.query(TelegramGroup).filter(
            TelegramGroup.telegram_account_id == account.id
        )
        if not force:
            query = query.filter(TelegramGroup.member_count.is_(None))
        groups = query.all()

        if not groups:
            return {
                "success": True,
                "message": "Nothing to refresh",
                "checked": 0,
                "updated": 0,
                "now_hidden": 0,
                "errors": [],
            }

        client = TelegramClient(
            f"{SESSION_DIR}/{account.id}",
            settings.telegram_api_id,
            settings.telegram_api_hash,
        )

        checked = 0
        updated = 0
        now_hidden = 0
        errors: list[str] = []

        try:
            await client.start()
            await client.connect()

            for group in groups:
                try:
                    count = None
                    hidden = None
                    if group.type == GroupType.GROUP:
                        # plain chat: full-chat response carries the
                        # participants (or a forbidden marker) directly
                        full = await client(GetFullChatRequest(
                            chat_id=group.telegram_group_id
                        ))
                        count = getattr(full.full_chat, "participants_count", None)
                        participants = getattr(
                            getattr(full, "full_chat", None), "participants", None
                        )
                        hidden = isinstance(participants, ChatParticipantsForbidden)
                    else:
                        peer = InputPeerChannel(
                            group.telegram_group_id,
                            int(getattr(group, "access_hash", "0") or 0),
                        )
                        full = await client(GetFullChannelRequest(channel=peer))
                        count = getattr(full.full_chat, "participants_count", None)
                        try:
                            # Read one real page of participants (not just an
                            # OK/failed call). Two hidden behaviors:
                            #  1) Telegram refuses outright (ChatAdminRequired)
                            #  2) it answers OK but reveals only a handful of
                            #     members (the admins) while the group claims
                            #     many more — verified live on KB4: count 2218,
                            #     only 3 returned. Mirror the import heuristic:
                            #     big claimed count + tiny returned list => locked.
                            page = await client(GetParticipantsRequest(
                                channel=peer,
                                filter=ChannelParticipantsSearch(""),
                                offset=0,
                                limit=50,
                                hash=0,
                            ))
                            visible = len(getattr(page, "participants", []) or [])
                            hidden = (
                                (count is None or count > 5)
                                and visible < 5
                            )
                        except ChatAdminRequiredError:
                            hidden = True

                    checked += 1
                    if count is not None:
                        group.member_count = count
                        updated += 1
                    if hidden is not None and hidden != group.members_hidden:
                        group.members_hidden = hidden
                        if hidden:
                            now_hidden += 1
                    group.last_fetched_at = datetime.now(timezone.utc)
                    self.db.commit()
                except ChatAdminRequiredError:
                    errors.append(f"{group.name}: chat admin required")
                except ChannelPrivateError:
                    errors.append(f"{group.name}: group no longer accessible")
                    # This account can no longer see the group at all, so it
                    # cannot import from it — mark the row locked (the merged
                    # UI view only stays open if some other account still can).
                    group.members_hidden = True
                    group.last_fetched_at = datetime.now(timezone.utc)
                    self.db.commit()
                    continue
                except FloodWaitError:
                    raise
                except Exception as e:
                    errors.append(f"{group.name}: {str(e)[:80]}")

                await asyncio.sleep(0.3)  # gentle on the rate limits

        except FloodWaitError as e:
            self.db.commit()
            return {
                "success": False,
                "message": f"Flood wait: try again in {e.seconds} seconds",
                "checked": checked,
                "updated": updated,
                "now_hidden": now_hidden,
                "errors": errors + [f"Flood wait: {e.seconds}s"],
            }
        finally:
            await client.disconnect()
            self.db.commit()

        return {
            "success": True,
            "message": (
                f"Refreshed {checked} groups: {updated} counts updated, "
                f"{now_hidden} newly locked"
            ),
            "checked": checked,
            "updated": updated,
            "now_hidden": now_hidden,
            "errors": errors,
        }

    async def find_public_groups(
        self,
        account: TelegramAccount,
        keywords: list[str],
        max_results: int = 20,
    ) -> dict:
        """Search Telegram's public directory for groups matching keywords.

        Telegram has no category browse API — discovery works via
        contacts.search over public usernames. Results are enriched with
        member counts (one full-request each, gently paced) so the UI can
        rank by size.
        """
        from telethon import TelegramClient
        from telethon.tl.functions.contacts import SearchRequest
        from telethon.tl.functions.channels import GetFullChannelRequest
        from telethon.tl.types import InputPeerChannel

        client = TelegramClient(
            f"{SESSION_DIR}/{account.id}",
            settings.telegram_api_id,
            settings.telegram_api_hash
        )

        found: dict[int, dict] = {}
        errors: list[str] = []
        try:
            await client.start()
            await client.connect()

            existing_ids = {
                g.telegram_group_id for g in self.db.query(TelegramGroup.telegram_group_id).all()
            }

            # Topic expansion: one user keyword becomes several related
            # search terms (EN + Khmer + slang) so results cover the topic,
            # not only groups whose name equals the keyword. See topics.py.
            from app.services.topics import expand_topics, guess_country
            topics = expand_topics(keywords)

            for parent_kw, term in topics:
                try:
                    res = await client(SearchRequest(q=term, limit=30))
                    for chat in res.chats:
                        uname = getattr(chat, "username", None)
                        if not uname:
                            continue  # private groups can't be searched/joined
                        is_broadcast = getattr(chat, "broadcast", False)
                        title = getattr(chat, "title", uname)
                        if chat.id not in found:
                            found[chat.id] = {
                                "telegram_group_id": chat.id,
                                "name": title,
                                "username": uname,
                                "type": "channel" if is_broadcast else "supergroup",
                                "access_hash": str(getattr(chat, "access_hash", "0")),
                                "matched_keyword": parent_kw,
                                "matched_term": term,
                                "member_count": getattr(chat, "participants_count", None),
                                "country": guess_country(title, uname),
                                "already_known": chat.id in existing_ids,
                            }
                except FloodWaitError as e:
                    errors.append(f"Flood wait during search: {e.seconds}s")
                    break
                except Exception as e:
                    errors.append(f"'{term}': {str(e)[:60]}")
                await asyncio.sleep(0.5)  # gentle on the rate limits

            # Enrich with member counts for the top candidates
            ranked = list(found.values())
            for entry in ranked[:max_results]:
                if entry["member_count"]:
                    continue
                try:
                    peer = InputPeerChannel(
                        channel_id=entry["telegram_group_id"],
                        access_hash=int(entry["access_hash"]),
                    )
                    full = await client(GetFullChannelRequest(peer))
                    entry["member_count"] = full.full_chat.participants_count
                except Exception:
                    pass
                await asyncio.sleep(0.05)

            # Rank: real groups (importable members) first, then biggest
            ranked.sort(
                key=lambda e: (
                    e["type"] != "supergroup",   # channels sink below groups
                    -(e["member_count"] or 0),
                )
            )

            return {
                "success": True,
                "keywords": keywords,
                "groups": ranked[:max_results],
                "errors": errors,
            }
        except FloodWaitError as e:
            return {
                "success": False,
                "message": f"Flood wait: try again in {e.seconds} seconds",
                "groups": [],
                "errors": [f"FloodWait: {e.seconds}s"],
            }
        except Exception as e:
            return {
                "success": False,
                "message": f"Error searching: {str(e)[:100]}",
                "groups": [],
                "errors": [str(e)[:100]],
            }
        finally:
            await client.disconnect()

    async def create_group(
        self,
        account: TelegramAccount,
        name: str,
        description: str | None = None
    ) -> dict:
        """Create a new Telegram group."""
        if account.status != TelegramAccountStatus.ACTIVE:
            return {
                "success": False,
                "message": "Account is not active",
                "group": None,
                "errors": ["Account status is not active"]
            }

        if not account.session:
            return {
                "success": False,
                "message": "No session found",
                "group": None,
                "errors": ["No active session"]
            }

        from telethon import TelegramClient
        client = TelegramClient(
            f"{SESSION_DIR}/{account.id}",
            settings.telegram_api_id,
            settings.telegram_api_hash
        )

        try:
            await client.start()
            await client.connect()

            # Create the group using CreateChatRequest
            from telethon.tl.functions.messages import CreateChatRequest
            result = await client(CreateChatRequest(
                title=name,
                users=[]  # Start with no participants
            ))

            # CreateChatRequest returns InvitedUsers with an 'updates' Updates object
            # The Updates object has 'chats' list containing the created chat
            if hasattr(result, 'updates') and result.updates and hasattr(result.updates, 'chats'):
                created_chat = result.updates.chats[0]
            else:
                # Fallback: search dialogs by name
                created_chat = None
                dialogs = await client.get_dialogs()
                for dialog in dialogs:
                    if dialog.title == name and not hasattr(dialog.entity, 'phone'):
                        created_chat = dialog.entity
                        break

            if not created_chat:
                return {
                    "success": False,
                    "message": "Could not find created group",
                    "group": None,
                    "errors": ["Group created but could not be located"]
                }

            entity = created_chat

            # Determine group type
            if hasattr(entity, 'broadcast') and entity.broadcast:
                group_type = GroupType.CHANNEL
            elif hasattr(entity, 'megagroup') and entity.megagroup:
                group_type = GroupType.SUPERGROUP
            else:
                group_type = GroupType.GROUP

            # Save to database as destination group
            # Chat objects don't have access_hash, only Channel ones do
            access_hash = getattr(entity, 'access_hash', None) or '0'
            group = TelegramGroup(
                telegram_account_id=account.id,
                name=entity.title,
                username=getattr(entity, 'username', None),
                telegram_group_id=entity.id,
                access_hash=str(access_hash),
                type=group_type,
                purpose=GroupPurpose.DESTINATION,  # Default to destination
                member_count=getattr(entity, 'participant_count', None),
                description=description,
                last_fetched_at=datetime.now(timezone.utc),
                company_owned=True  # Mark as company-owned
            )
            self.db.add(group)
            self.db.commit()
            self.db.refresh(group)

            return {
                "success": True,
                "message": f"Created group: {group.name}",
                "group": group,
                "errors": []
            }

        except FloodWaitError as e:
            account.status = TelegramAccountStatus.FLOOD_WAIT
            account.flood_wait_until = datetime.now(timezone.utc).replace(
                microsecond=0
            ) + e.seconds
            account.status_message = f"Flood wait: {e.seconds}s"
            self.db.commit()
            return {
                "success": False,
                "message": f"Flood wait error: try again in {e.seconds} seconds",
                "group": None,
                "errors": [f"FloodWait: {e.seconds}s"]
            }
        except Exception as e:
            return {
                "success": False,
                "message": f"Error creating group: {str(e)}",
                "group": None,
                "errors": [str(e)]
            }
        finally:
            await client.disconnect()


    async def add_members_to_group(
        self,
        group: TelegramGroup,
        lead_ids: list[UUID],
        account: TelegramAccount
    ) -> dict:
        """Add leads to a Telegram group using the account that imported them."""
        from telethon import TelegramClient
        from telethon.tl.functions.channels import InviteToChannelRequest
        from telethon.tl.functions.messages import AddChatUserRequest
        from telethon.tl.types import InputUser

        added = 0
        failed = 0
        newly_added_ids = []
        already_member_ids = []
        errors = []

        # Inviting to a destination group requires the inviter to have admin
        # rights on THAT group — so every invite uses the selected account
        # (the one that owns/manages the company group), falling back to the
        # group's creator account. Group leads by which account imported them,
        # but invites always go through the manager account.
        for lead_id in lead_ids:
            lead = self.db.query(Lead).filter(Lead.id == lead_id).first()
            if not lead:
                failed += 1
                errors.append("Lead not found")
                continue

            if not lead.telegram_user_id:
                failed += 1
                errors.append("Lead has no telegram_user_id")
                continue

            invite = GroupInvite(
                lead_id=lead.id,
                telegram_group_id=group.id,
                telegram_account_id=account.id,
                invite_method="direct_invite",
                status="pending",
            )
            self.db.add(invite)
            self.db.flush()

            client = TelegramClient(
                f"{SESSION_DIR}/{account.id}",
                settings.telegram_api_id,
                settings.telegram_api_hash
            )

            try:
                await client.start()
                await client.connect()

                # Resolve the destination group. Bare ints are ambiguous to
                # Telethon (a positive id can look like a user) — use the
                # stored access_hash directly, with dialogs as fallback.
                from telethon.tl.types import InputPeerChannel
                try:
                    entity = await client.get_entity(group.telegram_group_id)
                except ValueError:
                    try:
                        entity = await client.get_entity(InputPeerChannel(
                            channel_id=group.telegram_group_id,
                            access_hash=int(group.access_hash),
                        ))
                    except Exception:
                        # Populate the session cache from recent dialogs
                        await client.get_dialogs(limit=100)
                        entity = await client.get_entity(group.telegram_group_id)
                is_channel = hasattr(entity, 'megagroup') or hasattr(entity, 'broadcast')
                is_supergroup = getattr(entity, 'megagroup', False)
                try:
                    user_id = int(lead.telegram_user_id)
                    access_hash = int(lead.access_hash) if lead.access_hash else 0

                    # Telegram only accepts user references *the inviting
                    # account knows*. A stored access_hash may have been
                    # captured by a different account → USER_ID_INVALID.
                    # Resolution ladder, cheapest/strongest first:
                    #  1) public username (global resolve)
                    #  2) this account's session cache (shared history)
                    #  3) the stored hash (last resort)
                    from telethon.tl.types import PeerUser
                    input_user = None
                    if lead.username:
                        try:
                            resolved = await client.get_entity(lead.username)
                            input_user = await client.get_input_entity(resolved)
                        except Exception:
                            pass
                    if input_user is None:
                        try:
                            input_user = await client.get_input_entity(PeerUser(user_id=user_id))
                        except Exception:
                            pass
                    if input_user is None:
                        input_user = InputUser(user_id=user_id, access_hash=access_hash)

                    if is_channel or is_supergroup:
                        input_chat = await client.get_input_entity(entity)
                        await client(InviteToChannelRequest(input_chat, [input_user]))
                    else:
                        await client(AddChatUserRequest(
                            chat_id=entity.id,
                            user_id=input_user,
                            fwd_limit=100
                        ))
                    added += 1
                    newly_added_ids.append(str(lead.id))
                    invite.status = "completed"
                    invite.result = "success"
                    invite.completed_at = datetime.now(timezone.utc)
                    lead.company_group_status = "member"
                except Exception as e:
                    error_msg = str(e)
                    if "UserAlreadyParticipantError" in error_msg or "already a participant" in error_msg.lower():
                        failed += 1
                        already_member_ids.append(str(lead.id))
                        errors.append(f"{lead.first_name}: already a member")
                        invite.status = "completed"
                        invite.result = "already_member"
                        invite.completed_at = datetime.now(timezone.utc)
                        lead.company_group_status = "member"
                    elif "UserPrivacyRestrictedError" in error_msg or "privacy" in error_msg.lower():
                        failed += 1
                        errors.append(f"{lead.first_name}: privacy settings prevent invite")
                        invite.status = "failed"
                        invite.result = "privacy_restricted"
                        invite.invite_method = "link_fallback"
                    elif "user_id_invalid" in error_msg.lower() or "invalid object id" in error_msg.lower():
                        failed += 1
                        reason = (
                            "has a username — should be resolvable"
                            if lead.username
                            else "no username and not known to this account"
                        )
                        errors.append(
                            f"{lead.first_name}: Telegram refuses this ID from this account ({reason})"
                        )
                        invite.status = "failed"
                        invite.result = "unknown_user"
                    elif "Cannot resolve" in error_msg:
                        failed += 1
                        errors.append(f"{lead.first_name}: Cannot use with this account")
                        invite.status = "failed"
                        invite.result = "unknown_user"
                    elif "CHAT_ADMIN_REQUIRED" in error_msg.upper() or "admin privileges" in error_msg.lower():
                        failed += 1
                        errors.append(f"{lead.first_name}: Account needs to be admin of the group")
                        invite.status = "failed"
                        invite.result = "not_group_admin"
                    else:
                        failed += 1
                        errors.append(f"Failed {lead.first_name}: {error_msg[:40]}")
                        invite.status = "failed"
                        invite.result = "error"
                        invite.error_message = error_msg[:100]
                        # Flood waits during invites: record the cooldown on
                        # the account (the Add dialog warns from it) and stop
                        # the rest of the batch — continuing just fails more.
                        import re as _re
                        m = _re.search(r"A wait of (\d+) seconds", error_msg)
                        if m:
                            _secs = int(m.group(1))
                            from datetime import timedelta as _timedelta
                            _until = datetime.now(timezone.utc) + _timedelta(seconds=_secs)
                            if not account.flood_wait_until or account.flood_wait_until < _until:
                                account.flood_wait_until = _until.replace(microsecond=0)
                            self.db.commit()
                            errors.append(
                                f"Invite flood wait: stopping for {_secs // 60} minutes"
                            )
                            break
                finally:
                    self.db.commit()

            except FloodWaitError as e:
                account.status = TelegramAccountStatus.FLOOD_WAIT
                account.flood_wait_until = datetime.now(timezone.utc).replace(microsecond=0) + e.seconds
                account.status_message = f"Flood wait: {e.seconds}s"
                invite.status = "failed"
                invite.error_message = f"flood_wait_{e.seconds}"
                self.db.commit()
                errors.append(f"Flood wait: {e.seconds}s")
            except Exception as e:
                invite.status = "failed"
                invite.error_message = str(e)[:100]
                self.db.commit()
                errors.append(f"Account error: {str(e)[:40]}")
            finally:
                await client.disconnect()

        return {
            "success": added > 0,
            "message": f"Added {added} members, {failed} failed",
            "added": added,
            "failed": failed,
            "already_member_count": len(already_member_ids),
            "errors": errors
        }
