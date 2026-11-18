"""Add lead_account_contacts table.

Revision ID: 006
Revises: 005
Create Date: 2026-08-26

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

# revision identifiers
revision = '006_lead_account_contacts'
down_revision = '005_leads_account_id'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'lead_account_contacts',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('lead_id', UUID(as_uuid=True), nullable=False),
        sa.Column('telegram_account_id', UUID(as_uuid=True), nullable=False),
        sa.Column('status', sa.String(), nullable=False, server_default='added'),
        sa.Column('error_message', sa.String(), nullable=True),
        sa.Column('added_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['lead_id'], ['leads.id'], ),
        sa.ForeignKeyConstraint(['telegram_account_id'], ['telegram_accounts.id'], ),
        sa.PrimaryKeyConstraint('id')
    )


def downgrade():
    op.drop_table('lead_account_contacts')
