"""Shared read/write helpers for Paper rows, used by the papers, import, and
lookup routers so dedup + serialization logic lives in exactly one place."""

from __future__ import annotations

from sqlalchemy.orm import defer, selectinload
from sqlmodel import Session, col, select

from app.constants import ADHERENCE_FIELD, INSUFFICIENT_ADHERENCE
from app.models import Paper, PaperGroupSetting, TagAssignment, TagField, TagOption
from app.schemas import PaperDetail, PaperListItem
from app.services import highlights as highlights_service
from app.services.dedup import ExistingPaperKey, normalize_doi, normalize_title
from app.services.paper_groups import GroupSetting
from app.services.text_search import fold


def existing_paper_keys(session: Session, project_id: int) -> list[ExistingPaperKey]:
    papers = session.exec(select(Paper).where(Paper.project_id == project_id)).all()
    return [
        ExistingPaperKey(
            paper_id=paper.id,
            title=paper.title,
            doi_normalized=paper.doi_normalized,
            title_normalized=paper.title_normalized,
        )
        for paper in papers
    ]


def option_id_to_field_id(session: Session, project_id: int) -> dict[int, int]:
    rows = session.exec(
        select(TagOption.id, TagField.id)
        .join(TagField, TagOption.field_id == TagField.id)
        .where(TagField.project_id == project_id)
    ).all()
    return dict(rows)


def insufficient_adherence_option_ids(session: Session, project_id: int) -> set[int]:
    """The tags that mark a paper as not adherent enough to matter: Adherence's
    protected Insufficient level and any subtopic added beneath it.

    Found by the protected names rather than by remembered ids, which is safe
    because protected tags cannot be renamed or deleted.
    """
    rows = session.exec(
        select(TagOption.id, TagOption.parent_id, TagOption.value)
        .join(TagField, TagOption.field_id == TagField.id)
        .where(
            TagField.project_id == project_id,
            TagField.name == ADHERENCE_FIELD,
            col(TagField.is_protected).is_(True),
        )
    ).all()
    children: dict[int | None, list[int]] = {}
    for option_id, parent_id, _value in rows:
        children.setdefault(parent_id, []).append(option_id)
    found: set[int] = set()
    pending = [
        option_id
        for option_id, parent_id, value in rows
        if parent_id is None and value == INSUFFICIENT_ADHERENCE
    ]
    while pending:
        option_id = pending.pop()
        found.add(option_id)
        pending.extend(children.get(option_id, []))
    return found


def is_insufficiently_adherent(paper: Paper, insufficient_option_ids: set[int]) -> bool:
    """Whether the paper carries one of `insufficient_adherence_option_ids`."""
    return any(a.tag_option_id in insufficient_option_ids for a in paper.tag_assignments)


def load_papers_for_listing(session: Session, project_id: int) -> list[Paper]:
    """The review's papers, in the order they were added, ready to be listed
    or summarised -- the paper list, the dashboard.

    Their tag assignments, and the tags those point at (for the score), come
    in two more queries for the whole review. Read lazily instead, as the
    `papers` relationship would, they cost a query per paper: 5,000 queries
    and well over a second for a review of 5,000 papers, on a list the
    workspace fetches again after every tag, rating and note.

    The columns neither shows -- the abstract and its folded copy, the
    spreadsheet row as imported, the highlights -- are left in the database.
    """
    return list(
        session.exec(
            select(Paper)
            .where(Paper.project_id == project_id)
            .order_by(Paper.order_index)
            .options(
                selectinload(Paper.tag_assignments).selectinload(TagAssignment.tag_option),
                defer(Paper.abstract),
                defer(Paper.abstract_folded),
                defer(Paper.raw_metadata),
                defer(Paper.highlights),
            )
        ).all()
    )


def paper_score(paper: Paper) -> float:
    """A paper's score combines the weight of every tag assigned to it
    (at any depth) with the reader's own star rating, so a quick numeric
    signal reflects both "what was found" and "how good the reader judged
    it to be"."""
    tag_weight_sum = sum(a.tag_option.weight for a in paper.tag_assignments)
    return tag_weight_sum + (paper.rating or 0)


def paper_to_detail(paper: Paper) -> PaperDetail:
    tags: dict[int, list[int]] = {}
    for assignment in paper.tag_assignments:
        tags.setdefault(assignment.tag_option.field_id, []).append(assignment.tag_option_id)
    return PaperDetail(
        id=paper.id,
        project_id=paper.project_id,
        title=paper.title,
        abstract=paper.abstract,
        doi=paper.doi,
        authors=paper.authors,
        year=paper.year,
        source_title=paper.source_title,
        notes=paper.notes,
        source=paper.source,
        order_index=paper.order_index,
        tags=tags,
        rating=paper.rating,
        score=paper_score(paper),
        highlights=highlights_service.to_stored(
            highlights_service.clamp_to_text(
                highlights_service.from_stored(paper.highlights),
                {"title": len(paper.title or ""), "abstract": len(paper.abstract or "")},
            )
        ),
    )


def paper_to_list_item(
    paper: Paper,
    option_to_field: dict[int, int],
    total_field_count: int,
    insufficient_option_ids: set[int],
) -> PaperListItem:
    """`option_to_field` and `insufficient_option_ids` describe the project's
    tags, so callers build them once per request rather than once per paper."""
    filled_fields = {
        option_to_field[a.tag_option_id]
        for a in paper.tag_assignments
        if a.tag_option_id in option_to_field
    }
    return PaperListItem(
        id=paper.id,
        title=paper.title,
        doi=paper.doi,
        authors=paper.authors,
        year=paper.year,
        source_title=paper.source_title,
        order_index=paper.order_index,
        filled_field_count=len(filled_fields),
        total_field_count=total_field_count,
        notes=paper.notes,
        rating=paper.rating,
        score=paper_score(paper),
        insufficient_adherence=is_insufficiently_adherent(paper, insufficient_option_ids),
        tag_option_ids=sorted(a.tag_option_id for a in paper.tag_assignments),
        source=paper.source,
        import_batch_id=paper.import_batch_id,
    )


def build_paper(
    *,
    project_id: int,
    title: str,
    abstract: str | None,
    doi: str | None,
    authors: str | None,
    year: int | None,
    source_title: str | None,
    source,
    raw_metadata: dict | None,
    order_index: int,
) -> Paper:
    return Paper(
        project_id=project_id,
        title=title,
        abstract=abstract,
        abstract_folded=fold(abstract) if abstract else None,
        doi=doi,
        doi_normalized=normalize_doi(doi),
        title_normalized=normalize_title(title),
        authors=authors,
        year=year,
        source_title=source_title,
        source=source,
        raw_metadata=raw_metadata,
        order_index=order_index,
    )


def next_order_index(session: Session, project_id: int) -> int:
    papers = session.exec(select(Paper.order_index).where(Paper.project_id == project_id)).all()
    return (max(papers) + 1) if papers else 0


def apply_tag_updates(session: Session, paper: Paper, tags: dict[int, list[int]]) -> None:
    """Replace paper's tag assignments for the given fields with the provided option ids."""
    existing_by_field: dict[int, list[TagAssignment]] = {}
    for assignment in paper.tag_assignments:
        existing_by_field.setdefault(assignment.tag_option.field_id, []).append(assignment)

    for field_id, option_ids in tags.items():
        for assignment in existing_by_field.get(field_id, []):
            session.delete(assignment)
        for option_id in option_ids:
            session.add(TagAssignment(paper_id=paper.id, tag_option_id=option_id))


def group_settings(session: Session, project_id: int) -> dict[str, GroupSetting]:
    """The names and places the reviewer gave the review's paper groups, by key."""
    rows = session.exec(
        select(PaperGroupSetting).where(PaperGroupSetting.project_id == project_id)
    ).all()
    return {row.key: GroupSetting(alias=row.alias, position=row.position) for row in rows}
