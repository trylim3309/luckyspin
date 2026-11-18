"""Filesystem location overrides for serverless hosting.

On Vercel the function bundle dir is read-only, so Telethon SQLite
session files must live under /tmp (env override). Locally the
default keeps the historical "sessions" directory behavior.
"""
import os

SESSION_DIR = os.environ.get("TELE_SESSIONS_DIR", "sessions")
