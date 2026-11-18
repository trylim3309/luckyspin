"""Phase 2 migration - create leads, groups, tags, notes, activities, follow_ups tables

Revision ID: 002_phase2
Revises: 001_initial
Create Date: 2026-08-21

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '002_phase2'
down_revision: Union[str, None] = '001_initial'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create enums
    group_type = postgresql.ENUM('group', 'supergroup', 'channel', name='group_type', create_type=False)
    group_type.create(op.get_bind(), checkfirst=True)

    group_purpose = postgresql.ENUM('source', 'destination', 'both', name='group_purpose', create_type=False)
    group_purpose.create(op.get_bind(), checkfirst=True)

    lead_status = postgresql.ENUM('new', 'contacted', 'interested', 'follow_up', 'customer', 'not_interested', 'blocked', 'archived', name='lead_status', create_type=False)
    lead_status.create(op.get_bind(), checkfirst=True)

    telegram_contact_status = postgresql.ENUM('not_added', 'added', 'already_contact', 'privacy_restricted', 'invalid_user', 'error', name='telegram_contact_status', create_type=False)
    telegram_contact_status.create(op.get_bind(), checkfirst=True)

    company_group_status = postgresql.ENUM('not_member', 'invited', 'member', 'left', name='company_group_status', create_type=False)
    company_group_status.create(op.get_bind(), checkfirst=True)

    # Create telegram_groups table
    op.create_table(
        'telegram_groups',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('telegram_account_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('name', sa.String(255), nullable=False),
        sa.Column('username', sa.String(255), nullable=True),
        sa.Column('telegram_group_id', sa.BigInteger(), nullable=False),
        sa.Column('access_hash', sa.String(255), nullable=False),
        sa.Column('type', postgresql.ENUM('group', 'supergroup', 'channel', name='group_type', create_type=False), nullable=False),
        sa.Column('purpose', postgresql.ENUM('source', 'destination', 'both', name='group_purpose', create_type=False), nullable=False),
        sa.Column('member_count', sa.Integer(), nullable=True),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('is_verified', sa.Boolean(), nullable=False, default=False),
        sa.Column('last_fetched_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('imported_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['telegram_account_id'], ['telegram_accounts.id'], ondelete='CASCADE')
    )
    op.create_index('ix_telegram_groups_id', 'telegram_groups', ['id'])
    op.create_index('ix_telegram_groups_telegram_account_id', 'telegram_groups', ['telegram_account_id'])
    op.create_index('ix_telegram_groups_username', 'telegram_groups', ['username'])
    op.create_index('ix_telegram_groups_telegram_group_id', 'telegram_groups', ['telegram_group_id'])

    # Create leads table
    op.create_table(
        'leads',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('staff_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('telegram_user_id', sa.BigInteger(), nullable=False),
        sa.Column('access_hash', sa.String(255), nullable=False),
        sa.Column('first_name', sa.String(255), nullable=True),
        sa.Column('last_name', sa.String(255), nullable=True),
        sa.Column('username', sa.String(255), nullable=True),
        sa.Column('phone', sa.String(50), nullable=True),
        sa.Column('has_phone', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('is_bot', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('is_verified', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('is_premium', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('photo_id', sa.String(255), nullable=True),
        sa.Column('status', postgresql.ENUM('new', 'contacted', 'interested', 'follow_up', 'customer', 'not_interested', 'blocked', 'archived', name='lead_status', create_type=False), nullable=False, server_default='new'),
        sa.Column('lead_score', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('last_contacted_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_interaction_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('telegram_contact_status', postgresql.ENUM('not_added', 'added', 'already_contact', 'privacy_restricted', 'invalid_user', 'error', name='telegram_contact_status', create_type=False), nullable=False, server_default='not_added'),
        sa.Column('telegram_contact_added_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('company_group_status', postgresql.ENUM('not_member', 'invited', 'member', 'left', name='company_group_status', create_type=False), nullable=False, server_default='not_member'),
        sa.Column('score_factors', postgresql.JSONB(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['staff_id'], ['staff.id'], ondelete='SET NULL')
    )
    op.create_index('ix_leads_id', 'leads', ['id'])
    op.create_index('ix_leads_staff_id', 'leads', ['staff_id'])
    op.create_index('ix_leads_telegram_user_id', 'leads', ['telegram_user_id'])
    op.create_index('ix_leads_username', 'leads', ['username'])
    op.create_index('ix_leads_phone', 'leads', ['phone'])
    op.create_index('ix_leads_status', 'leads', ['status'])
    op.create_index('ix_leads_telegram_user_id_unique', 'leads', ['telegram_user_id'], unique=True)

    # Create tags table
    op.create_table(
        'tags',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('name', sa.String(100), nullable=False),
        sa.Column('color', sa.String(7), nullable=False, server_default='#64748b'),
        sa.Column('description', sa.String(255), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('name')
    )
    op.create_index('ix_tags_id', 'tags', ['id'])
    op.create_index('ix_tags_name', 'tags', ['name'])

    # Create lead_tags table
    op.create_table(
        'lead_tags',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('lead_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('tag_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['lead_id'], ['leads.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['tag_id'], ['tags.id'], ondelete='CASCADE')
    )
    op.create_index('ix_lead_tags_id', 'lead_tags', ['id'])
    op.create_index('ix_lead_tags_lead_id', 'lead_tags', ['lead_id'])
    op.create_index('ix_lead_tags_tag_id', 'lead_tags', ['tag_id'])

    # Create lead_notes table
    op.create_table(
        'lead_notes',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('lead_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('staff_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['lead_id'], ['leads.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['staff_id'], ['staff.id'], ondelete='CASCADE')
    )
    op.create_index('ix_lead_notes_id', 'lead_notes', ['id'])
    op.create_index('ix_lead_notes_lead_id', 'lead_notes', ['lead_id'])
    op.create_index('ix_lead_notes_staff_id', 'lead_notes', ['staff_id'])

    # Create lead_activities table
    op.create_table(
        'lead_activities',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('lead_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('staff_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('action', sa.String(100), nullable=False),
        sa.Column('details', postgresql.JSONB(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['lead_id'], ['leads.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['staff_id'], ['staff.id'], ondelete='SET NULL')
    )
    op.create_index('ix_lead_activities_id', 'lead_activities', ['id'])
    op.create_index('ix_lead_activities_lead_id', 'lead_activities', ['lead_id'])
    op.create_index('ix_lead_activities_staff_id', 'lead_activities', ['staff_id'])
    op.create_index('ix_lead_activities_action', 'lead_activities', ['action'])
    op.create_index('ix_lead_activities_created_at', 'lead_activities', ['created_at'])

    # Create follow_ups table
    op.create_table(
        'follow_ups',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('lead_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('staff_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('scheduled_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.Column('status', sa.String(50), nullable=False, server_default='upcoming'),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['lead_id'], ['leads.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['staff_id'], ['staff.id'], ondelete='CASCADE')
    )
    op.create_index('ix_follow_ups_id', 'follow_ups', ['id'])
    op.create_index('ix_follow_ups_lead_id', 'follow_ups', ['lead_id'])
    op.create_index('ix_follow_ups_staff_id', 'follow_ups', ['staff_id'])
    op.create_index('ix_follow_ups_scheduled_at', 'follow_ups', ['scheduled_at'])
    op.create_index('ix_follow_ups_status', 'follow_ups', ['status'])

    # Create group_members table
    op.create_table(
        'group_members',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('group_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('lead_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('imported_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['group_id'], ['telegram_groups.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['lead_id'], ['leads.id'], ondelete='CASCADE')
    )
    op.create_index('ix_group_members_id', 'group_members', ['id'])
    op.create_index('ix_group_members_group_id', 'group_members', ['group_id'])
    op.create_index('ix_group_members_lead_id', 'group_members', ['lead_id'])

    # Insert default tags
    op.execute("""
        INSERT INTO tags (id, name, color, description) VALUES
        (gen_random_uuid(), 'Investor', '#10b981', 'Potential investor'),
        (gen_random_uuid(), 'Business Owner', '#3b82f6', 'Business owner'),
        (gen_random_uuid(), 'Property', '#f59e0b', 'Interested in property'),
        (gen_random_uuid(), 'Loan', '#ef4444', 'Interested in loans'),
        (gen_random_uuid(), 'VIP', '#8b5cf6', 'VIP customer'),
        (gen_random_uuid(), 'Partner', '#06b6d4', 'Potential partner'),
        (gen_random_uuid(), 'Customer', '#22c55e', 'Existing customer')
    """)


def downgrade() -> None:
    op.drop_table('group_members')
    op.drop_table('follow_ups')
    op.drop_table('lead_activities')
    op.drop_table('lead_notes')
    op.drop_table('lead_tags')
    op.drop_table('tags')
    op.drop_table('leads')
    op.drop_table('telegram_groups')

    op.execute('DROP TYPE IF EXISTS company_group_status')
    op.execute('DROP TYPE IF EXISTS telegram_contact_status')
    op.execute('DROP TYPE IF EXISTS lead_status')
    op.execute('DROP TYPE IF EXISTS group_purpose')
    op.execute('DROP TYPE IF EXISTS group_type')
