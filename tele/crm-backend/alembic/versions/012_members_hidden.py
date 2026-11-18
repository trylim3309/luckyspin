"""add members_hidden to telegram_groups

Revision ID: 012_members_hidden
Revises: 011_promotions
Create Date: 2026-11-13
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '012_members_hidden'
down_revision: Union[str, None] = '011_promotions'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'telegram_groups',
        sa.Column('members_hidden', sa.Boolean(), nullable=False, server_default=sa.text('false')),
    )
    op.create_index('ix_telegram_groups_members_hidden', 'telegram_groups', ['members_hidden'])


def downgrade() -> None:
    op.drop_index('ix_telegram_groups_members_hidden', table_name='telegram_groups')
    op.drop_column('telegram_groups', 'members_hidden')
