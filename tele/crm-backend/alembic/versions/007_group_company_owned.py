"""add company_owned column to telegram_groups

The model gained company_owned after the 51634731782a migration was autogened,
so it only covered telegram_accounts.can_manage_groups. Until now this column
only existed when seed.py's create_all built the schema; make alembic match.

Revision ID: 007_group_company_owned
Revises: 51634731782a
Create Date: 2026-11-04

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '007_group_company_owned'
down_revision: Union[str, None] = '51634731782a'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('telegram_groups', sa.Column('company_owned', sa.Boolean(), nullable=False, server_default='false'))


def downgrade() -> None:
    op.drop_column('telegram_groups', 'company_owned')