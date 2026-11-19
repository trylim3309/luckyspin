"""Telegram account service for managing connections."""
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy.orm import Session
from telethon import TelegramClient
from telethon.errors import (
    FloodWaitError,
    PhoneCodeExpiredError,
    PhoneCodeInvalidError,
    SessionPasswordNeededError,
)

from app.config import get_settings
from app.core.client import build_client
from app.core.encryption import encrypt_data, decrypt_data
from app.models.telegram import TelegramAccount, TelegramAccountStatus, TelegramSession
from app.core.fs import SESSION_DIR
from app.schemas.telegram import (
    SendCodeResponse,
    VerifyCodeResponse,
)

settings = get_settings()


class TelegramService:
    """Service for Telegram account operations."""

    def __init__(self, db: Session):
        self.db = db

    def create_account(
        self,
        staff_id: UUID,
        name: str,
        phone_number: str
    ) -> TelegramAccount:
        """Create a new Telegram account record."""
        encrypted_phone = encrypt_data(phone_number)
        account = TelegramAccount(
            staff_id=staff_id,
            name=name,
            phone_number_encrypted=encrypted_phone,
            status=TelegramAccountStatus.ERROR,
        )
        self.db.add(account)
        self.db.commit()
        self.db.refresh(account)
        return account

    def get_account(self, account_id: UUID) -> TelegramAccount | None:
        """Get a Telegram account by ID."""
        return self.db.query(TelegramAccount).filter(
            TelegramAccount.id == account_id
        ).first()

    def get_accounts_by_staff(self, staff_id: UUID) -> list[TelegramAccount]:
        """Get all Telegram accounts for a staff member."""
        return self.db.query(TelegramAccount).filter(
            TelegramAccount.staff_id == staff_id
        ).all()

    def mask_phone_number(self, phone: str) -> str:
        """Mask phone number for display (show only last 4 digits)."""
        if len(phone) <= 4:
            return "****"
        return "*" * (len(phone) - 4) + phone[-4:]

    async def send_code(self, account: TelegramAccount) -> SendCodeResponse:
        """Send OTP code to the phone number."""
        try:
            phone = decrypt_data(account.phone_number_encrypted)

            # Fresh, in-memory session: nothing on disk is needed here, and the
            # partial session string is persisted to the DB so verify_code can
            # restore it even if this request ran on a different instance.
            from telethon.sessions import StringSession
            client = TelegramClient(StringSession(), settings.telegram_api_id, settings.telegram_api_hash)

            await client.connect()

            # Send code request
            sent_code = await client.send_code_request(phone)
            phone_code_hash = sent_code.phone_code_hash

            # Store hash in status_message temporarily
            account.status_message = phone_code_hash
            account.status = TelegramAccountStatus.ERROR

            # Persist the partial (pre-auth) session so verify_code can resume
            partial_session = client.session.save()
            encrypted_partial = encrypt_data(partial_session)
            session_row = self.db.query(TelegramSession).filter(
                TelegramSession.telegram_account_id == account.id
            ).first()
            if session_row:
                session_row.session_data_encrypted = encrypted_partial
            else:
                session_row = TelegramSession(
                    telegram_account_id=account.id,
                    session_data_encrypted=encrypted_partial
                )
                self.db.add(session_row)
            self.db.commit()

            await client.disconnect()

            return SendCodeResponse(
                success=True,
                message="Verification code sent to your Telegram",
                phone_code_hash=phone_code_hash
            )

        except FloodWaitError as e:
            account.status = TelegramAccountStatus.FLOOD_WAIT
            account.flood_wait_until = datetime.now(timezone.utc).replace(
                microsecond=0
            ) + e.seconds
            account.status_message = f"Flood wait: try again in {e.seconds} seconds"
            self.db.commit()
            return SendCodeResponse(
                success=False,
                message=f"Please wait {e.seconds} seconds before trying again",
                phone_code_hash=None
            )
        except Exception as e:
            account.status = TelegramAccountStatus.ERROR
            account.status_message = str(e)
            self.db.commit()
            return SendCodeResponse(
                success=False,
                message=f"Failed to send code: {str(e)}",
                phone_code_hash=None
            )

    async def verify_code(
        self,
        account: TelegramAccount,
        code: str,
        two_factor_password: str | None = None
    ) -> VerifyCodeResponse:
        """Verify the OTP code and complete login."""
        try:
            phone = decrypt_data(account.phone_number_encrypted)
            phone_code_hash = account.status_message

            if not phone_code_hash:
                return VerifyCodeResponse(
                    success=False,
                    message="Please request a new code first"
                )

            # Restore the partial session persisted by send_code so sign_in
            # works regardless of which instance served the previous request.
            client = build_client(account)

            await client.connect()

            # Try to sign in
            try:
                user = await client.sign_in(
                    phone=phone,
                    code=code,
                    phone_code_hash=phone_code_hash,
                    password=two_factor_password
                )
            except SessionPasswordNeededError:
                if two_factor_password:
                    return VerifyCodeResponse(
                        success=False,
                        message="Invalid 2FA password"
                    )
                await client.disconnect()
                return VerifyCodeResponse(
                    success=False,
                    message="2FA password required",
                    requires_2fa=True
                )
            except PhoneCodeExpiredError:
                await client.disconnect()
                return VerifyCodeResponse(
                    success=False,
                    message="Code has expired, please request a new one"
                )
            except PhoneCodeInvalidError:
                await client.disconnect()
                return VerifyCodeResponse(
                    success=False,
                    message="Invalid code, please try again"
                )

            # Get session string and encrypt it
            session_string = client.session.save()
            encrypted_session = encrypt_data(session_string)

            # Save or update session
            session = self.db.query(TelegramSession).filter(
                TelegramSession.telegram_account_id == account.id
            ).first()

            if session:
                session.session_data_encrypted = encrypted_session
            else:
                session = TelegramSession(
                    telegram_account_id=account.id,
                    session_data_encrypted=encrypted_session
                )
                self.db.add(session)

            # Update account status
            account.status = TelegramAccountStatus.ACTIVE
            account.telegram_user_id = user.id
            account.username = user.username
            account.last_active_at = datetime.now(timezone.utc)
            account.status_message = None
            self.db.commit()

            await client.disconnect()

            return VerifyCodeResponse(
                success=True,
                message="Successfully connected to Telegram",
                telegram_user_id=user.id,
                username=user.username
            )

        except FloodWaitError as e:
            account.status = TelegramAccountStatus.FLOOD_WAIT
            account.flood_wait_until = datetime.now(timezone.utc).replace(
                microsecond=0
            ) + e.seconds
            account.status_message = f"Flood wait: try again in {e.seconds} seconds"
            self.db.commit()
            return VerifyCodeResponse(
                success=False,
                message=f"Please wait {e.seconds} seconds"
            )
        except Exception as e:
            account.status = TelegramAccountStatus.ERROR
            account.status_message = str(e)
            self.db.commit()
            return VerifyCodeResponse(
                success=False,
                message=f"Verification failed: {str(e)}"
            )

    async def get_contacts(self, account: TelegramAccount) -> dict:
        """Get contacts from Telegram account."""
        if account.status != TelegramAccountStatus.ACTIVE:
            return {
                "success": False,
                "message": "Account is not active",
                "contacts": [],
                "errors": ["Account status is not active"]
            }

        if not account.session:
            return {
                "success": False,
                "message": "No session found",
                "contacts": [],
                "errors": ["No active session"]
            }

        from telethon import TelegramClient
        client = build_client(account)

        try:
            await client.start()
            await client.connect()

            # Get all dialogs and filter for users (contacts)
            contacts = []
            dialogs = await client.get_dialogs()

            for dialog in dialogs:
                entity = dialog.entity
                # Filter for users only (not groups/channels)
                if hasattr(entity, 'phone') and entity.phone:
                    contacts.append({
                        "telegram_user_id": entity.id,
                        "access_hash": str(getattr(entity, 'access_hash', '0')),
                        "first_name": getattr(entity, 'first_name', None),
                        "last_name": getattr(entity, 'last_name', None),
                        "username": getattr(entity, 'username', None),
                        "phone": entity.phone if hasattr(entity, 'phone') else None,
                        "is_bot": getattr(entity, 'bot', False),
                        "is_verified": getattr(entity, 'verified', False),
                        "is_premium": getattr(entity, 'premium', False),
                        "dialog_title": dialog.title if hasattr(dialog, 'title') else None,
                    })

            await client.disconnect()

            return {
                "success": True,
                "message": f"Found {len(contacts)} contacts",
                "contacts": contacts,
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
                "contacts": [],
                "errors": [f"FloodWait: {e.seconds}s"]
            }
        except Exception as e:
            return {
                "success": False,
                "message": f"Error getting contacts: {str(e)}",
                "contacts": [],
                "errors": [str(e)]
            }

    async def logout_account(self, account: TelegramAccount) -> bool:
        """Logout from Telegram account."""
        try:
            # Get session
            session = self.db.query(TelegramSession).filter(
                TelegramSession.telegram_account_id == account.id
            ).first()

            if session:
                # Build from the stored session and log out remotely
                client = build_client(account)
                await client.connect()
                try:
                    await client.log_out()
                except Exception:
                    pass

                # Remove session from DB
                self.db.delete(session)

            # Update account status
            account.status = TelegramAccountStatus.LOGGED_OUT
            account.telegram_user_id = None
            account.username = None
            account.status_message = None
            self.db.commit()

            return True

        except Exception as e:
            account.status = TelegramAccountStatus.ERROR
            account.status_message = str(e)
            self.db.commit()
            return False

    async def test_connection(self, account: TelegramAccount) -> dict:
        """Test if a Telegram account session is still valid."""
        if not account.session:
            return {
                "success": False,
                "message": "No session found - please login again",
                "connected": False
            }

        from telethon import TelegramClient
        client = build_client(account)

        try:
            await client.start()
            await client.connect()

            # Try to get the own user to verify session is valid
            me = await client.get_me()

            account.last_active_at = datetime.now(timezone.utc)
            self.db.commit()

            return {
                "success": True,
                "message": f"Connected as {me.first_name} (@{me.username})",
                "connected": True,
                "user_id": me.id,
                "username": me.username,
                "first_name": me.first_name
            }

        except Exception as e:
            error_msg = str(e)
            if "session" in error_msg.lower() or "auth" in error_msg.lower():
                return {
                    "success": False,
                    "message": "Session expired - please login again",
                    "connected": False
                }
            return {
                "success": False,
                "message": f"Connection failed: {error_msg}",
                "connected": False
            }
        finally:
            await client.disconnect()
