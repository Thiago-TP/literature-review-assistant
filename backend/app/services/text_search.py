"""Text matching that ignores case and accents, for searching abstracts.

No FastAPI and no queries in here. What is stored for searching and what is
searched for both go through `fold`, so the two always compare like with like.
"""

from __future__ import annotations

import re
import unicodedata

# The combining marks Unicode splits accents into: the main block plus the
# extended and supplementary ones, the symbol marks and the half marks.
_COMBINING_MARKS = re.compile("[̀-ͯ᪰-᫿᷀-᷿⃐-⃿︠-︯]")


def fold(text: str) -> str:
    """`text` without accents or case: "Müller" and "MULLER" both become
    "muller", "Ångström" becomes "angstrom".

    Accents are split off (NFD) and dropped; case is folded rather than
    lowered, so "Straße" matches "strasse" too. A regular expression strips
    the marks rather than a per-character test, which keeps folding a few
    thousand abstracts at once -- a backfill, a large import -- quick.
    """
    return _COMBINING_MARKS.sub("", unicodedata.normalize("NFD", text)).casefold()
