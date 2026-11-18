"""Create promotions and promotion_media tables

Revision ID: 011_promotions
Revises: 010_teams
Create Date: 2026-11-04

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID


# revision identifiers, used by Alembic.
revision: str = '011_promotions'
down_revision: Union[str, None] = '010_teams'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'promotions',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('staff_id', UUID(as_uuid=True),
                  sa.ForeignKey('staff.id', ondelete='SET NULL'), nullable=True),
        sa.Column('name', sa.String(255), nullable=False),
        sa.Column('caption', sa.Text(), nullable=True),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='true'),
        sa.Column('sent_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('created_at', sa.DateTime(timezone=True),
                  server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True),
                  server_default=sa.text('now()'), nullable=False),
    )
    op.create_index('ix_promotions_name', 'promotions', ['name'])
    op.create_index('ix_promotions_staff_id', 'promotions', ['staff_id'])

    op.create_table(
        'promotion_media',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('promotion_id', UUID(as_uuid=True),
                  sa.ForeignKey('promotions.id', ondelete='CASCADE'), nullable=False),
        sa.Column('file_path', sa.String(500), nullable=False),
        sa.Column('original_name', sa.String(255), nullable=False),
        sa.Column('mime_type', sa.String(100), nullable=False),
        sa.Column('file_size', sa.Integer(), nullable=True),
        sa.Column('media_type', sa.Enum(
            'image', 'audio', 'video', 'document',
            name='promotion_media_type', native_enum=False), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('created_at', sa.DateTime(timezone=True),
                  server_default=sa.text('now()'), nullable=False),
    )
    op.create_index('ix_promotion_media_promotion_id', 'promotion_media', ['promotion_id'])


def downgrade() -> None:
    op.drop_index('ix_promotion_media_promotion_id', table_name='promotion_media')
    op.drop_table('promotion_media')
    op.drop_index('ix_promotions_staff_id', table_name='promotions')
    op.drop_index('ix_promotions_name', table_name='promotions')
    op.drop_table('promotions')