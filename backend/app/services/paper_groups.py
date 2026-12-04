"""A review's papers grouped by the spreadsheet they came in with.

For reviews assembled from several exports already split by theme, where
progress is followed per file rather than over the whole. No FastAPI and no
queries in here: the router hands over the papers and the review's imports.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

from app.models import ImportBatch, Paper, PaperSource

GroupKind = Literal["earlier", "file", "single"]

# Papers imported before files were recorded: which file each came from is
# not known, and is not guessed at.
EARLIER_KEY = "earlier"
EARLIER_LABEL = "Imported before files were recorded"
# Papers found by DOI or title, or typed in, one at a time.
SINGLE_KEY = "single"
SINGLE_LABEL = "Added one by one"


@dataclass
class PaperGroup:
    key: str
    label: str
    kind: GroupKind
    imported_at: datetime | None = None
    papers: list[Paper] = field(default_factory=list)


def file_key(batch_id: int) -> str:
    return f"file:{batch_id}"


def group_papers(papers: Sequence[Paper], batches: Sequence[ImportBatch]) -> list[PaperGroup]:
    """The papers by where they came from, in the order the groups are shown:
    earlier imports first, then each file in the order it was imported, then
    papers added one by one. Groups left without papers are left out, and
    papers keep their order within a group."""
    earlier = PaperGroup(EARLIER_KEY, EARLIER_LABEL, "earlier")
    single = PaperGroup(SINGLE_KEY, SINGLE_LABEL, "single")
    files = {
        batch.id: PaperGroup(file_key(batch.id), batch.file_name, "file", batch.imported_at)
        for batch in sorted(batches, key=lambda b: (b.imported_at, b.id))
    }
    for paper in papers:
        if paper.import_batch_id in files:
            files[paper.import_batch_id].papers.append(paper)
        elif paper.source == PaperSource.XLSX_IMPORT:
            earlier.papers.append(paper)
        else:
            single.papers.append(paper)
    return [group for group in (earlier, *files.values(), single) if group.papers]
