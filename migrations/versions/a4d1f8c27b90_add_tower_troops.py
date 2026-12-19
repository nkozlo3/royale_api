"""add tower troops

Revision ID: a4d1f8c27b90
Revises: b2f33343de5e
Create Date: 2026-12-19

"""
from alembic import op
import sqlalchemy as sa


revision = 'a4d1f8c27b90'
down_revision = 'b2f33343de5e'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('tower_troop',
    sa.Column('id', sa.Integer(), autoincrement=False, nullable=False),
    sa.Column('name', sa.String(length=100), nullable=False),
    sa.Column('picture_url', sa.String(length=255), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )


def downgrade():
    op.drop_table('tower_troop')
