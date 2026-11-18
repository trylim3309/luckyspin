"""add username to staff, backfill from email local part

Login switches from email+password to username+password.

Revision ID: 008_staff_username
Revises: 007_group_company_owned
Create Date: 2026-11-04

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '008_staff_username'
down_revision: Union[str, None] = '007_group_company_owned'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. add nullable column
    op.add_column('staff', sa.Column('username', sa.String(50), nullable=True))
    # 2. backfill from email local part, dedupe if needed
    op.execute("""
        UPDATE staff SET username = split_part(email, '@', 1)
        WHERE username IS NULL
    """)
    # resolve duplicates by appending a suffix
    op.execute("""
        UPDATE staff s
        SET username = s.username || '-' || substr(s.id::text, 1, 4)
        FROM (SELECT id FROM staff) d
        WHERE s.id <> d.id AND s.username = '' OR s.username IS NULL
    """)
    # 3. unique index (case-insensitive)
    op.create_index(
        'ix_staff_username_unique',
        'staff',
        [sa.text('lower(username)')],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index('ix_staff_username_unique', table_name='staff')
    op.drop_column('staff', 'username')