"""Add telegram_account_id to leads for tracking which account imported them.

Revision ID: 005_leads_account_id
Revises: 004_anonymous_numbers
Create Date: 2026-08-24

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '005_leads_account_id'
down_revision: Union[str, None] = '004_anonymous_numbers'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add telegram_account_id column to leads table
    op.add_column('leads', sa.Column('telegram_account_id', sa.UUID(), sa.ForeignKey('telegram_accounts.id', ondelete='SET NULL'), nullable=True))


def downgrade() -> None:
    op.drop_column('leads', 'telegram_account_id')
