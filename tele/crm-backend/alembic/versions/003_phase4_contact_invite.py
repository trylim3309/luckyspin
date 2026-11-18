"""Phase 4 migration - create jobs, contact_actions, group_invites tables

Revision ID: 003_phase4
Revises: 002_phase2
Create Date: 2026-08-21

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '003_phase4'
down_revision: Union[str, None] = '002_phase2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create enums
    job_type = postgresql.ENUM('import_members', 'add_contacts', 'invite_to_group', 'send_messages', name='job_type', create_type=False)
    job_type.create(op.get_bind(), checkfirst=True)

    job_status = postgresql.ENUM('queued', 'running', 'completed', 'failed', 'paused', 'cancelled', name='job_status', create_type=False)
    job_status.create(op.get_bind(), checkfirst=True)

    # Create telegram_contact_actions table
    op.create_table(
        'telegram_contact_actions',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('lead_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('telegram_account_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('staff_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('status', sa.String(50), nullable=False, server_default='pending'),
        sa.Column('result', sa.String(100), nullable=True),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['lead_id'], ['leads.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['telegram_account_id'], ['telegram_accounts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['staff_id'], ['staff.id'], ondelete='SET NULL')
    )
    op.create_index('ix_telegram_contact_actions_id', 'telegram_contact_actions', ['id'])
    op.create_index('ix_telegram_contact_actions_lead_id', 'telegram_contact_actions', ['lead_id'])
    op.create_index('ix_telegram_contact_actions_telegram_account_id', 'telegram_contact_actions', ['telegram_account_id'])

    # Create group_invites table
    op.create_table(
        'group_invites',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('lead_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('telegram_group_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('telegram_account_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('staff_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('invite_method', sa.String(50), nullable=False, server_default='direct_invite'),
        sa.Column('status', sa.String(50), nullable=False, server_default='pending'),
        sa.Column('result', sa.String(100), nullable=True),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('invite_link_sent', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['lead_id'], ['leads.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['telegram_group_id'], ['telegram_groups.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['telegram_account_id'], ['telegram_accounts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['staff_id'], ['staff.id'], ondelete='SET NULL')
    )
    op.create_index('ix_group_invites_id', 'group_invites', ['id'])
    op.create_index('ix_group_invites_lead_id', 'group_invites', ['lead_id'])
    op.create_index('ix_group_invites_telegram_group_id', 'group_invites', ['telegram_group_id'])
    op.create_index('ix_group_invites_telegram_account_id', 'group_invites', ['telegram_account_id'])

    # Create jobs table
    op.create_table(
        'jobs',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('job_type', postgresql.ENUM('import_members', 'add_contacts', 'invite_to_group', 'send_messages', name='job_type', create_type=False), nullable=False),
        sa.Column('status', postgresql.ENUM('queued', 'running', 'completed', 'failed', 'paused', 'cancelled', name='job_status', create_type=False), nullable=False, server_default='queued'),
        sa.Column('telegram_account_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('staff_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('total_items', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('processed_items', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('successful_items', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('failed_items', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('skipped_items', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('progress_percent', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('params', postgresql.JSONB(), nullable=True),
        sa.Column('started_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['telegram_account_id'], ['telegram_accounts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['staff_id'], ['staff.id'], ondelete='SET NULL')
    )
    op.create_index('ix_jobs_id', 'jobs', ['id'])
    op.create_index('ix_jobs_telegram_account_id', 'jobs', ['telegram_account_id'])
    op.create_index('ix_jobs_staff_id', 'jobs', ['staff_id'])
    op.create_index('ix_jobs_status', 'jobs', ['status'])

    # Create job_items table
    op.create_table(
        'job_items',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('job_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('entity_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('entity_type', sa.String(50), nullable=False),
        sa.Column('status', sa.String(50), nullable=False, server_default='pending'),
        sa.Column('result', sa.String(100), nullable=True),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['job_id'], ['jobs.id'], ondelete='CASCADE')
    )
    op.create_index('ix_job_items_id', 'job_items', ['id'])
    op.create_index('ix_job_items_job_id', 'job_items', ['job_id'])


def downgrade() -> None:
    op.drop_table('job_items')
    op.drop_table('jobs')
    op.drop_table('group_invites')
    op.drop_table('telegram_contact_actions')

    op.execute('DROP TYPE IF EXISTS job_status')
    op.execute('DROP TYPE IF EXISTS job_type')
