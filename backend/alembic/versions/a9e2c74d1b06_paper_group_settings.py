"""names and order for the groups progress is split into

Revision ID: a9e2c74d1b06
Revises: f3b8a91c4d57
Create Date: 2026-12-07 15:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
import sqlmodel
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a9e2c74d1b06"
down_revision: Union[str, Sequence[str], None] = "f3b8a91c4d57"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add `papergroupsetting`: the reviewer's alias and place for each group
    of papers when progress is split by file. A new table only; no existing
    row is touched, and every group keeps its own name until given another."""
    # The app creates any table it finds missing when it starts, so a review
    # opened with this version before migrating already has this one.
    if sa.inspect(op.get_bind()).has_table("papergroupsetting"):
        return
    op.create_table(
        "papergroupsetting",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("project_id", sa.Integer(), nullable=False),
        sa.Column("key", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column("alias", sqlmodel.sql.sqltypes.AutoString(), nullable=True),
        sa.Column("position", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["project_id"], ["project.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_papergroupsetting_project_id"), "papergroupsetting", ["project_id"], unique=False
    )
    op.create_index(
        "ix_papergroupsetting_project_key_unique",
        "papergroupsetting",
        ["project_id", "key"],
        unique=True,
    )


def downgrade() -> None:
    """Drop the table: groups go back to their own names and default order."""
    op.drop_index("ix_papergroupsetting_project_key_unique", table_name="papergroupsetting")
    op.drop_index(op.f("ix_papergroupsetting_project_id"), table_name="papergroupsetting")
    op.drop_table("papergroupsetting")
