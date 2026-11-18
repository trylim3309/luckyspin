"""drop fragment/anonymous number tables (feature removed)

Revision ID: 009_drop_fragment
Revises: 008_staff_username
Create Date: 2026-11-04

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '009_drop_fragment'
down_revision: Union[str, None] = '008_staff_username'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = [
    'account_status_history',
    'security_checklist',
    'fragment_accounts',
    'anonymous_numbers',
]


def upgrade() -> None:
    for t in TABLES:
        op.execute(f"DROP TABLE IF EXISTS {t} CASCADE")


def downgrade() -> None:
    pass  # feature removed; recreating requires the old anonymous models