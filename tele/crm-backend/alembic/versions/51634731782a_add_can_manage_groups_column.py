"""add can_manage_groups column

Revision ID: 51634731782a
Revises: 006_lead_account_contacts
Create Date: 2026-09-02 09:59:31.688864

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '51634731782a'
down_revision: Union[str, None] = '006_lead_account_contacts'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('telegram_accounts', sa.Column('can_manage_groups', sa.Boolean(), nullable=False, server_default='false'))


def downgrade() -> None:
    op.drop_column('telegram_accounts', 'can_manage_groups')
