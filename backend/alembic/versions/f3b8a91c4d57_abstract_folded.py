"""keep each abstract without case or accents, for searching

Revision ID: f3b8a91c4d57
Revises: d41e8c3a7b20
Create Date: 2026-12-07 10:00:00.000000

"""

import re
import unicodedata
from typing import Sequence, Union

import sqlalchemy as sa
import sqlmodel
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "f3b8a91c4d57"
down_revision: Union[str, Sequence[str], None] = "d41e8c3a7b20"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# A frozen copy of app.services.text_search.fold as it is today. A migration
# has to do on every machine what it did when it was written, whatever the
# app's own function becomes later; a change to the folding would come with a
# migration of its own to refold.
_COMBINING_MARKS = re.compile("[̀-ͯ᪰-᫿᷀-᷿⃐-⃿︠-︯]")


def _fold(text: str) -> str:
    return _COMBINING_MARKS.sub("", unicodedata.normalize("NFD", text)).casefold()


def upgrade() -> None:
    """Add `paper.abstract_folded` and fill it for every paper with an
    abstract. Only the new column is written; abstracts are read, not changed.
    About a quarter of a second for 5,000 abstracts."""
    # The same type as `abstract`, as the model declares it.
    op.add_column(
        "paper",
        sa.Column("abstract_folded", sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    )
    bind = op.get_bind()
    rows = bind.execute(sa.text("SELECT id, abstract FROM paper WHERE abstract IS NOT NULL"))
    updates = [{"id": paper_id, "folded": _fold(abstract)} for paper_id, abstract in rows]
    if updates:
        bind.execute(
            sa.text("UPDATE paper SET abstract_folded = :folded WHERE id = :id"), updates
        )


def downgrade() -> None:
    """Drop the folded copies. Searching abstracts stops working; nothing
    else is lost, since each is only a copy of an abstract that stays."""
    with op.batch_alter_table("paper") as batch_op:
        batch_op.drop_column("abstract_folded")
