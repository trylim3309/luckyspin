"""Promotions API: CRUD with media upload (posters, voice notes, etc.)"""
import mimetypes
import shutil
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Request,
    UploadFile,
    status,
)
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_admin
from app.config import get_settings
from app.database import get_db
from app.models.promotion import MediaType, Promotion, PromotionMedia
from app.models.lead import Lead
from app.models.telegram import TelegramAccount
from app.models.user import Staff
from app.services.auth import AuthService
from app.core.fs import SESSION_DIR

router = APIRouter(prefix="/promotions", tags=["Promotions"])

settings = get_settings()

UPLOAD_DIR = Path("uploads/promotions")

MAX_FILE_SIZE = 20 * 1024 * 1024  # 20MB
ALLOWED_MEDIA = {
    "image/jpeg": MediaType.IMAGE,
    "image/png": MediaType.IMAGE,
    "image/webp": MediaType.IMAGE,
    "image/gif": MediaType.IMAGE,
    "audio/mpeg": MediaType.AUDIO,
    "audio/mp4": MediaType.AUDIO,
    "audio/ogg": MediaType.AUDIO,
    "audio/wav": MediaType.AUDIO,
    "audio/x-wav": MediaType.AUDIO,
    "audio/webm": MediaType.AUDIO,
    "video/mp4": MediaType.VIDEO,
    "application/pdf": MediaType.DOCUMENT,
}


def detect_media_type(upload: UploadFile) -> MediaType:
    mime = upload.content_type or ""
    if mime in ALLOWED_MEDIA:
        return ALLOWED_MEDIA[mime]
    guessed, _ = mimetypes.guess_type(upload.filename or "")
    if guessed in ALLOWED_MEDIA:
        return ALLOWED_MEDIA[guessed]
    # audio/* and image/* generally allowed
    if mime.startswith("audio/"):
        return MediaType.AUDIO
    if mime.startswith("image/"):
        return MediaType.IMAGE
    if mime.startswith("video/"):
        return MediaType.VIDEO
    raise HTTPException(400, f"Unsupported file type: {upload.filename} ({mime or 'unknown'})")


def save_upload(upload: UploadFile) -> PromotionMedia:
    mt = detect_media_type(upload)
    ext = Path(upload.filename or "file").suffix.lower() or mimetypes.guess_extension(mime_safe(upload))
    dest_rel = f"promotions/{uuid4().hex}{ext}"
    dest = Path(settings.instance_upload_root) / dest_rel
    dest.parent.mkdir(parents=True, exist_ok=True)

    size = 0
    with dest.open("wb") as out:
        while chunk := upload.file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_FILE_SIZE:
                out.close()
                dest.unlink(missing_ok=True)
                raise HTTPException(400, f"File too large (max {MAX_FILE_SIZE // 1024 // 1024}MB): {upload.filename}")
            out.write(chunk)

    return PromotionMedia(
        id=uuid4(),
        file_path=dest_rel,
        original_name=(upload.filename or "file")[:255],
        mime_type=upload.content_type or "application/octet-stream",
        file_size=size,
        media_type=mt,
    )


def mime_safe(upload: UploadFile) -> str:
    return upload.content_type or "application/octet-stream"


def media_response(m: PromotionMedia) -> dict:
    return {
        "id": m.id,
        "url": m.url,
        "original_name": m.original_name,
        "mime_type": m.mime_type,
        "file_size": m.file_size,
        "media_type": m.media_type.value,
        "position": m.position,
    }


def to_response(p: Promotion) -> dict:
    return {
        "id": p.id,
        "name": p.name,
        "caption": p.caption,
        "is_active": p.is_active,
        "sent_count": p.sent_count,
        "created_at": p.created_at,
        "updated_at": p.updated_at,
        "media": [media_response(m) for m in sorted(p.media, key=lambda m: m.position)],
    }


def get_promotion(db: Session, promotion_id: str) -> Promotion:
    try:
        uid = UUID(promotion_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid promotion ID")
    promo = db.query(Promotion).filter(Promotion.id == uid).first()
    if not promo:
        raise HTTPException(status_code=404, detail="Promotion not found")
    return promo


def remove_file(m: PromotionMedia) -> None:
    path = Path(settings.instance_upload_root) / m.file_path
    try:
        path.unlink(missing_ok=True)
    except OSError:
        pass


@router.get("")
async def list_promotions(
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List all promotions with their media."""
    promos = db.query(Promotion).order_by(Promotion.created_at.desc()).all()
    return {"items": [to_response(p) for p in promos], "total": len(promos)}


@router.get("/{promotion_id}")
async def get_promotion_detail(
    promotion_id: str,
    current_user: Staff = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return to_response(get_promotion(db, promotion_id))


@router.post("")
async def create_promotion(
    request: Request,
    name: str = Form(...),
    caption: str = Form(""),
    media: list[UploadFile] = File(default=[]),
    current_user: Staff = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Create a promotion, optionally uploading poster images / voice files."""
    if not name.strip():
        raise HTTPException(400, "Name is required")

    promo = Promotion(
        id=uuid4(),
        staff_id=current_user.id,
        name=name.strip(),
        caption=caption or None,
    )
    db.add(promo)
    db.flush()

    for i, upload in enumerate(media or []):
        m = save_upload(upload)
        m.promotion_id = promo.id
        m.position = i
        db.add(m)

    db.commit()
    db.refresh(promo)

    AuthService(db).create_audit_log(
        staff_id=current_user.id,
        action="create_promotion",
        entity_type="promotion",
        entity_id=promo.id,
        details={"name": promo.name, "media_count": len(media or [])},
        ip_address=request.client.host if request.client else None,
    )

    return to_response(promo)


@router.patch("/{promotion_id}")
async def update_promotion(
    promotion_id: str,
    request: Request,
    name: str | None = Form(None),
    caption: str | None = Form(None),
    current_user: Staff = Depends(require_admin),
    db: Session = Depends(get_db),
):
    promo = get_promotion(db, promotion_id)

    if name is not None:
        if not name.strip():
            raise HTTPException(400, "Name cannot be empty")
        promo.name = name.strip()
    if caption is not None:
        promo.caption = caption or None

    db.commit()
    db.refresh(promo)

    AuthService(db).create_audit_log(
        staff_id=current_user.id,
        action="update_promotion",
        entity_type="promotion",
        entity_id=promo.id,
        ip_address=request.client.host if request.client else None,
    )

    return to_response(promo)


@router.delete("/{promotion_id}", response_model=dict)
async def delete_promotion(
    promotion_id: str,
    request: Request,
    current_user: Staff = Depends(require_admin),
    db: Session = Depends(get_db),
):
    promo = get_promotion(db, promotion_id)

    for m in promo.media:
        remove_file(m)
    name = promo.name
    db.delete(promo)
    db.commit()

    AuthService(db).create_audit_log(
        staff_id=current_user.id,
        action="delete_promotion",
        entity_type="promotion",
        entity_id=UUID(promotion_id),
        details={"deleted_name": name},
        ip_address=request.client.host if request.client else None,
    )

    return {"message": f"Promotion '{name}' deleted"}


@router.delete("/{promotion_id}/media/{media_id}", response_model=dict)
async def delete_promotion_media(
    promotion_id: str,
    media_id: str,
    request: Request,
    current_user: Staff = Depends(require_admin),
    db: Session = Depends(get_db),
):
    promo = get_promotion(db, promotion_id)
    try:
        mid = UUID(media_id)
    except ValueError:
        raise HTTPException(400, "Invalid media ID")

    media = next((m for m in promo.media if m.id == mid), None)
    if not media:
        raise HTTPException(404, "Media not found")

    remove_file(media)
    db.delete(media)
    db.commit()

    return {"message": "Media removed"}


@router.post("/{promotion_id}/media")
async def add_promotion_media(
    promotion_id: str,
    request: Request,
    media: list[UploadFile] = File(default=[]),
    current_user: Staff = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Attach more files to an existing promotion."""
    promo = get_promotion(db, promotion_id)

    start = len(promo.media)
    for i, upload in enumerate(media or []):
        m = save_upload(upload)
        m.promotion_id = promo.id
        m.position = start + i
        db.add(m)

    db.commit()
    db.refresh(promo)
    return to_response(promo)

# ============ Send to Leads ============

class SendPromotionRequest(BaseModel):
    """Send promotion to leads request."""
    lead_ids: list[UUID]
    telegram_account_id: UUID


@router.post("/{promotion_id}/send")
async def send_promotion_to_leads(
    promotion_id: str,
    data: SendPromotionRequest,
    request: Request,
    current_user: Staff = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Send a promotion (caption + media) to the selected leads via one
    Telegram account. Sends sequentially with a 1s anti-flood delay."""
    import asyncio
    from telethon import TelegramClient
    from telethon.errors import FloodWaitError

    promo = get_promotion(db, promotion_id)

    try:
        account_id = UUID(str(data.telegram_account_id))
    except ValueError:
        raise HTTPException(400, "Invalid account ID")
    account = db.query(TelegramAccount).filter(TelegramAccount.id == account_id).first()
    if not account:
        raise HTTPException(404, "Telegram account not found")

    session_file = Path(SESSION_DIR) / str(account.id)
    if not session_file.with_suffix(".session").exists():
        raise HTTPException(400, "Account session missing — connect the account first")

    leads = db.query(Lead).filter(Lead.id.in_(data.lead_ids)).all()
    if not leads:
        raise HTTPException(400, "No valid leads selected")

    client = TelegramClient(
        str(session_file),
        settings.telegram_api_id,
        settings.telegram_api_hash,
    )
    await client.connect()

    sent, failed, errors = 0, 0, []
    try:
        for lead in leads:
            try:
                if lead.username:
                    entity = await client.get_entity(f"@{lead.username}")
                else:
                    entity = await client.get_entity(int(lead.telegram_user_id))

                media_items = [Path(settings.instance_upload_root) / m.file_path for m in promo.media]
                existing = [p for p in media_items if p.exists()]

                if existing:
                    audio = [p for p in existing if p.suffix.lower() in (".mp3", ".m4a", ".ogg", ".wav", ".oga", ".opus")]
                    visuals = [p for p in existing if p not in audio]
                    if visuals:
                        await client.send_file(
                            entity, visuals,
                            caption=promo.caption or "",
                        )
                    for voice in audio:
                        await client.send_file(
                            entity, voice,
                            voice_note=True,
                            caption=promo.caption or "" if not visuals else "",
                        )
                    if not visuals and not audio:
                        # non-media files (e.g. pdf)
                        await client.send_file(entity, existing[0], caption=promo.caption or "")
                else:
                    await client.send_message(entity, promo.caption or "")

                sent += 1
            except FloodWaitError as e:
                account.status = "flood_wait"
                account.status_message = f"Flood wait: {e.seconds}s"
                db.commit()
                errors.append(f"{lead.first_name or lead.telegram_user_id}: flood wait {e.seconds}s")
                failed += 1
                break  # stop hammering while limited
            except asyncio.CancelledError:
                raise
            except Exception as e:  # noqa: BLE001
                failed += 1
                errors.append(f"{lead.first_name or lead.telegram_user_id}: {type(e).__name__}: {e}")
            await asyncio.sleep(1)
    finally:
        try:
            await client.disconnect()
        except Exception:  # noqa: BLE001
            pass

    if sent > 0:
        promo.sent_count = (promo.sent_count or 0) + sent
        db.commit()

    AuthService(db).create_audit_log(
        staff_id=current_user.id,
        action="send_promotion",
        entity_type="promotion",
        entity_id=promo.id,
        details={"promotion": promo.name, "sent": sent, "failed": failed, "account": account.name},
        ip_address=request.client.host if request.client else None,
    )

    return {"sent": sent, "failed": failed, "errors": errors}
