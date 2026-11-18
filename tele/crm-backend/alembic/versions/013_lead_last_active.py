"""add last_active to leads

Revision ID: 013_lead_last_active
Revises: 012_members_hidden
Create Date: 2026-11-13
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '013_lead_last_active'
down_revision: Union[str, None] = '012_members_hidden'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'leads',
        sa.Column('last_active', sa.String(20), nullable=True),
    )
    op.create_index('ix_leads_last_active', 'leads', ['last_active'])


def downgrade() -> None:
    op.drop_index('ix_leads_last_active', table_name='leads')
    op.drop_column('leads', 'last_active')
