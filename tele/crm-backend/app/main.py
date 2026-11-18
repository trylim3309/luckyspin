"""FastAPI main application entry point."""
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.core.fs import SESSION_DIR
# Import all models first to ensure they're registered
from app.models.user import Staff
from app.models.team import Team
from app.models.promotion import Promotion, PromotionMedia
from app.models.telegram import TelegramAccount, TelegramSession
from app.models.group import TelegramGroup, GroupMember
from app.models.lead import Lead, LeadTag, Tag, LeadNote, LeadActivity, FollowUp
from app.models.job import Job, JobItem, TelegramContactAction, GroupInvite
from app.models.lead_account_contact import LeadAccountContact
from app.models.audit import AuditLog
from app.api import auth, telegram, groups, leads, contacts, jobs, analytics, activity_logs, teams, promotions

settings = get_settings()

# Telethon SQLite session files must live in a writable dir on serverless
import os as _os
_os.makedirs(SESSION_DIR, exist_ok=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan handler."""
    # Startup
    print(f"Starting {settings.app_name} v{settings.app_version}")
    yield
    # Shutdown
    print("Shutting down...")


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Telegram CRM & Lead Manager API",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Global exception handler
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Handle all unhandled exceptions."""
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "Internal server error"}
    )


# Include routers
app.include_router(auth.router, prefix="/api")
app.include_router(telegram.router, prefix="/api")
app.include_router(groups.router, prefix="/api")
app.include_router(leads.router, prefix="/api")
app.include_router(contacts.router, prefix="/api")
app.include_router(jobs.router, prefix="/api")
app.include_router(analytics.router, prefix="/api")
app.include_router(activity_logs.router, prefix="/api")
app.include_router(teams.router, prefix="/api")
app.include_router(promotions.router, prefix="/api")

# Serve uploaded promotion media (posters, voice notes...) at /api/files/**
from starlette.staticfiles import StaticFiles
from pathlib import Path as _Path

_UPLOAD_ROOT = _Path(settings.instance_upload_root)
_UPLOAD_ROOT.mkdir(parents=True, exist_ok=True)
app.mount("/api/files", StaticFiles(directory=str(_UPLOAD_ROOT)), name="uploads")


# Health check endpoint
@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy",
        "app": settings.app_name,
        "version": settings.app_version
    }


@app.get("/")
async def root():
    """Root endpoint."""
    return {
        "app": settings.app_name,
        "version": settings.app_version,
        "docs": "/docs"
    }
