"""Initial migration - create staff, telegram_accounts, telegram_sessions, audit_logs tables

Revision ID: 001_initial
Revises:
Create Date: 2026-08-21

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '001_initial'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create staff_role enum
    staff_role = postgresql.ENUM('admin', 'manager', 'staff', name='staff_role', create_type=False)
    staff_role.create(op.get_bind(), checkfirst=True)

    # Create telegram_account_status enum
    telegram_status = postgresql.ENUM('active', 'logged_out', 'restricted', 'flood_wait', 'error', name='telegram_account_status', create_type=False)
    telegram_status.create(op.get_bind(), checkfirst=True)

    # Create staff table
    op.create_table(
        'staff',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('email', sa.String(255), nullable=False),
        sa.Column('password_hash', sa.String(255), nullable=False),
        sa.Column('full_name', sa.String(255), nullable=False),
        sa.Column('role', postgresql.ENUM('admin', 'manager', 'staff', name='staff_role', create_type=False), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False, default=True),
        sa.Column('last_login_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('email')
    )
    op.create_index('ix_staff_email', 'staff', ['email'])
    op.create_index('ix_staff_id', 'staff', ['id'])

    # Create telegram_accounts table
    op.create_table(
        'telegram_accounts',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('staff_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('name', sa.String(255), nullable=False),
        sa.Column('phone_number_encrypted', sa.Text(), nullable=False),
        sa.Column('username', sa.String(255), nullable=True),
        sa.Column('telegram_user_id', sa.BigInteger(), nullable=True),
        sa.Column('status', postgresql.ENUM('active', 'logged_out', 'restricted', 'flood_wait', 'error', name='telegram_account_status', create_type=False), nullable=False),
        sa.Column('status_message', sa.String(500), nullable=True),
        sa.Column('flood_wait_until', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_active_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('connected_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['staff_id'], ['staff.id'], ondelete='CASCADE')
    )
    op.create_index('ix_telegram_accounts_id', 'telegram_accounts', ['id'])
    op.create_index('ix_telegram_accounts_staff_id', 'telegram_accounts', ['staff_id'])
    op.create_index('ix_telegram_accounts_telegram_user_id', 'telegram_accounts', ['telegram_user_id'])

    # Create telegram_sessions table
    op.create_table(
        'telegram_sessions',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('telegram_account_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('session_data_encrypted', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['telegram_account_id'], ['telegram_accounts.id'], ondelete='CASCADE'),
        sa.UniqueConstraint('telegram_account_id')
    )
    op.create_index('ix_telegram_sessions_id', 'telegram_sessions', ['id'])
    op.create_index('ix_telegram_sessions_telegram_account_id', 'telegram_sessions', ['telegram_account_id'])

    # Create audit_logs table
    op.create_table(
        'audit_logs',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('staff_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('action', sa.String(100), nullable=False),
        sa.Column('entity_type', sa.String(100), nullable=True),
        sa.Column('entity_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('details', postgresql.JSONB(), nullable=True),
        sa.Column('ip_address', sa.String(45), nullable=True),
        sa.Column('user_agent', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['staff_id'], ['staff.id'], ondelete='SET NULL')
    )
    op.create_index('ix_audit_logs_id', 'audit_logs', ['id'])
    op.create_index('ix_audit_logs_staff_id', 'audit_logs', ['staff_id'])
    op.create_index('ix_audit_logs_action', 'audit_logs', ['action'])
    op.create_index('ix_audit_logs_entity_type', 'audit_logs', ['entity_type'])
    op.create_index('ix_audit_logs_created_at', 'audit_logs', ['created_at'])


def downgrade() -> None:
    op.drop_table('audit_logs')
    op.drop_table('telegram_sessions')
    op.drop_table('telegram_accounts')
    op.drop_table('staff')

    # Drop enums
    op.execute('DROP TYPE IF EXISTS telegram_account_status')
    op.execute('DROP TYPE IF EXISTS staff_role')
