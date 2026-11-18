"""Create teams table, add staff.team_id, seed the initial teams

Revision ID: 010_teams
Revises: 009_drop_fragment
Create Date: 2026-11-04

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID


# revision identifiers, used by Alembic.
revision: str = '010_teams'
down_revision: Union[str, None] = '009_drop_fragment'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'teams',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('name', sa.String(100), nullable=False, unique=True),
        sa.Column('description', sa.String(255), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True),
                  server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True),
                  server_default=sa.text('now()'), nullable=False),
    )
    op.create_index('ix_teams_name', 'teams', ['name'], unique=True)

    op.add_column('staff', sa.Column(
        'team_id', UUID(as_uuid=True),
        sa.ForeignKey('teams.id', ondelete='SET NULL'),
        nullable=True,
    ))
    op.create_index('ix_staff_team_id', 'staff', ['team_id'])

    # Seed the three existing teams
    op.execute("""
        INSERT INTO teams (id, name) VALUES
            (gen_random_uuid(), 'King88'),
            (gen_random_uuid(), 'Sky24'),
            (gen_random_uuid(), 'B88')
    """)
    # Assign staff by username convention (admin→King88 is NOT assumed;
    # everyone starts unassigned)
    print("Seeded teams: King88, Sky24, B88")


def downgrade() -> None:
    op.drop_index('ix_staff_team_id', table_name='staff')
    op.drop_column('staff', 'team_id')
    op.drop_index('ix_teams_name', table_name='teams')
    op.drop_table('teams')