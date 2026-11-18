"""Add anonymous number and fragment account models.

Revision ID: 004_anonymous_numbers
Revises: 003_phase4_contact_invite
Create Date: 2024-08-24

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '004_anonymous_numbers'
down_revision: Union[str, None] = '003_phase4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create number_source enum
    number_source = postgresql.ENUM('fragment', name='number_source', create_type=False)
    number_source.create(op.get_bind(), checkfirst=True)

    # Create ownership_status enum
    ownership_status = postgresql.ENUM('available', 'owned', 'expired', 'transferred',
                                       name='ownership_status', create_type=False)
    ownership_status.create(op.get_bind(), checkfirst=True)

    # Create number_status enum
    number_status = postgresql.ENUM('available', 'registration_pending', 'registered',
                                     'problem', 'archived', name='number_status', create_type=False)
    number_status.create(op.get_bind(), checkfirst=True)

    # Create fragment_account_status enum
    fragment_account_status = postgresql.ENUM('active', 'setup_incomplete', 'restricted',
                                              'logged_out', 'archived',
                                              name='fragment_account_status', create_type=False)
    fragment_account_status.create(op.get_bind(), checkfirst=True)

    # Create anonymous_numbers table
    op.create_table(
        'anonymous_numbers',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True,
                  server_default=sa.text('gen_random_uuid()')),
        sa.Column('staff_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('staff.id', ondelete='SET NULL'), nullable=True),
        sa.Column('number', sa.String(50), nullable=False, unique=True),
        sa.Column('source', postgresql.ENUM('fragment', name='number_source',
                  create_type=False), nullable=False, server_default='fragment'),
        sa.Column('ownership_status', postgresql.ENUM('available', 'owned', 'expired',
                  'transferred', name='ownership_status', create_type=False),
                  nullable=False, server_default='available'),
        sa.Column('status', postgresql.ENUM('available', 'registration_pending', 'registered',
                  'problem', 'archived', name='number_status', create_type=False),
                  nullable=False, server_default='available'),
        sa.Column('purchase_date', sa.DateTime(timezone=True), nullable=True),
        sa.Column('wallet_label', sa.String(255), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.text('now()')),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.text('now()')),
    )
    op.create_index('ix_anonymous_numbers_staff_id', 'anonymous_numbers', ['staff_id'])
    op.create_index('ix_anonymous_numbers_number', 'anonymous_numbers', ['number'], unique=True)

    # Create fragment_accounts table
    op.create_table(
        'fragment_accounts',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True,
                  server_default=sa.text('gen_random_uuid()')),
        sa.Column('anonymous_number_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('anonymous_numbers.id', ondelete='CASCADE'),
                  nullable=False, unique=True),
        sa.Column('staff_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('staff.id', ondelete='SET NULL'), nullable=True),
        sa.Column('name', sa.String(255), nullable=False),
        sa.Column('first_name', sa.String(255), nullable=True),
        sa.Column('last_name', sa.String(255), nullable=True),
        sa.Column('username', sa.String(255), nullable=True),
        sa.Column('telegram_user_id', sa.BigInteger(), nullable=True),
        sa.Column('status', postgresql.ENUM('active', 'setup_incomplete', 'restricted',
                  'logged_out', 'archived', name='fragment_account_status', create_type=False),
                  nullable=False, server_default='setup_incomplete'),
        sa.Column('two_factor_enabled', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('recovery_email_set', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('registration_date', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_checked_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.text('now()')),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.text('now()')),
    )
    op.create_index('ix_fragment_accounts_anonymous_number_id', 'fragment_accounts', ['anonymous_number_id'], unique=True)
    op.create_index('ix_fragment_accounts_staff_id', 'fragment_accounts', ['staff_id'])
    op.create_index('ix_fragment_accounts_telegram_user_id', 'fragment_accounts', ['telegram_user_id'])

    # Create account_status_history table
    op.create_table(
        'account_status_history',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True,
                  server_default=sa.text('gen_random_uuid()')),
        sa.Column('fragment_account_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('fragment_accounts.id', ondelete='CASCADE'), nullable=False),
        sa.Column('staff_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('staff.id', ondelete='SET NULL'), nullable=True),
        sa.Column('previous_status', sa.String(50), nullable=True),
        sa.Column('new_status', sa.String(50), nullable=False),
        sa.Column('reason', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.text('now()')),
    )
    op.create_index('ix_account_status_history_fragment_account_id', 'account_status_history', ['fragment_account_id'])

    # Create security_checklist table
    op.create_table(
        'security_checklist',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True,
                  server_default=sa.text('gen_random_uuid()')),
        sa.Column('fragment_account_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('fragment_accounts.id', ondelete='CASCADE'), nullable=False),
        sa.Column('item_name', sa.String(100), nullable=False),
        sa.Column('item_key', sa.String(50), nullable=False),
        sa.Column('is_completed', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.text('now()')),
    )
    op.create_index('ix_security_checklist_fragment_account_id', 'security_checklist', ['fragment_account_id'])


def downgrade() -> None:
    op.drop_table('security_checklist')
    op.drop_table('account_status_history')
    op.drop_table('fragment_accounts')
    op.drop_table('anonymous_numbers')

    # Drop enums (will fail if other tables use them)
    op.execute('DROP TYPE IF EXISTS fragment_account_status')
    op.execute('DROP TYPE IF EXISTS number_status')
    op.execute('DROP TYPE IF EXISTS ownership_status')
    op.execute('DROP TYPE IF EXISTS number_source')
