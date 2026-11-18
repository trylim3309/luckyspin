"""Filesystem location overrides for serverless hosting.

On Vercel the function bundle dir is read-only, so Telethon SQLite
session files must live under /tmp (env override). Locally the
default keeps the historical "sessions" directory behavior.
"""
import os

# On the shared Vercel project the env arrives as CRM_TELE_SESSIONS_DIR
# (project-wide CRM_ prefix); locally the plain name applies.
SESSION_DIR = (
    os.environ.get("TELE_SESSIONS_DIR")
    or os.environ.get("CRM_TELE_SESSIONS_DIR")
    or "sessions"
)
