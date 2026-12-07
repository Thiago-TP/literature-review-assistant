"""Aggregates papers/tags/notes into summary stats for the dashboard page."""

from __future__ import annotations

from sqlmodel import Session, select

from app.constants import MAX_RATING
from app.models import Paper, Project, TagField, TagOption
from app.schemas import DashboardGroupRead, DashboardStats, TagDistributionEntry
from app.services.paper_groups import group_papers
from app.services.paper_repo import (
    group_settings,
    insufficient_adherence_option_ids,
    is_insufficiently_adherent,
    load_papers_for_listing,
    option_id_to_field_id,
    paper_score,
    paper_to_list_item,
)


def _option_path(option: TagOption) -> str:
    parts = [option.value]
    node = option.parent
    while node is not None:
        parts.append(node.value)
        node = node.parent
    return " > ".join(reversed(parts))


def compute_dashboard_stats(
    session: Session,
    project_id: int,
    papers: list[Paper] | None = None,
    review_papers: list[Paper] | None = None,
) -> DashboardStats:
    """The dashboard's summary of the review, or of `papers` -- some of its
    papers, one spreadsheet's say -- when given. The best score, which the
    average score is read against, is always the whole review's, so that
    groups summarised one by one are on one scale.

    `review_papers` is the whole review as `load_papers_for_listing` gives
    it, for a caller summarising several groups to load it once; `papers`
    should come from it too, or the tags are read a paper at a time."""
    if review_papers is None:
        review_papers = load_papers_for_listing(session, project_id)
    if papers is None:
        papers = review_papers
    review_scores = [paper_score(p) for p in review_papers]

    total_field_count = len(
        session.exec(select(TagField.id).where(TagField.project_id == project_id)).all()
    )
    option_to_field = option_id_to_field_id(session, project_id)
    insufficient = insufficient_adherence_option_ids(session, project_id)

    scores = [paper_score(p) for p in papers]
    ratings = [p.rating for p in papers if p.rating is not None]
    with_notes_count = sum(1 for p in papers if p.notes and p.notes.strip())
    # Tagging progress is measured over the papers still in the review: one
    # tagged Insufficient has no further tags to collect, so counting it
    # either way would skew the share -- or make 100% unreachable.
    in_review = [p for p in papers if not is_insufficiently_adherent(p, insufficient)]
    fully_tagged_count = sum(
        1
        for p in in_review
        if total_field_count > 0
        and len(
            {
                option_to_field[a.tag_option_id]
                for a in p.tag_assignments
                if a.tag_option_id in option_to_field
            }
        )
        == total_field_count
    )

    counts: dict[int, int] = {}
    for paper in papers:
        for assignment in paper.tag_assignments:
            counts[assignment.tag_option_id] = counts.get(assignment.tag_option_id, 0) + 1

    options = session.exec(
        select(TagOption)
        .join(TagField, TagOption.field_id == TagField.id)
        .where(TagField.project_id == project_id)
    ).all()
    field_names = {
        f.id: f.name
        for f in session.exec(select(TagField).where(TagField.project_id == project_id)).all()
    }

    tag_distribution = sorted(
        (
            TagDistributionEntry(
                field_id=option.field_id,
                field_name=field_names.get(option.field_id, ""),
                option_id=option.id,
                option_path=_option_path(option),
                weight=option.weight,
                count=counts[option.id],
            )
            for option in options
            if option.id in counts
        ),
        key=lambda entry: entry.count,
        reverse=True,
    )

    ranked_papers = sorted(papers, key=paper_score, reverse=True)[:10]
    top_papers = [
        paper_to_list_item(p, option_to_field, total_field_count, insufficient)
        for p in ranked_papers
    ]

    return DashboardStats(
        total_papers=len(papers),
        in_review_count=len(in_review),
        fully_tagged_count=fully_tagged_count,
        rated_count=len(ratings),
        with_notes_count=with_notes_count,
        average_rating=(sum(ratings) / len(ratings)) if ratings else None,
        average_score=(sum(scores) / len(scores)) if scores else 0.0,
        max_rating=MAX_RATING,
        max_score=max(review_scores) if review_scores else 0.0,
        tag_distribution=tag_distribution,
        top_papers=top_papers,
    )


def compute_group_stats(session: Session, project_id: int) -> list[DashboardGroupRead]:
    """The dashboard's summary for each group of papers -- each spreadsheet,
    papers imported before files were recorded, those added one by one -- in
    the order and under the names the workspace shows them."""
    project = session.get(Project, project_id)
    papers = load_papers_for_listing(session, project_id)
    settings = group_settings(session, project_id)
    return [
        DashboardGroupRead(
            key=group.key,
            label=group.label,
            alias=group.alias,
            default_label=group.default_label,
            kind=group.kind,
            stats=compute_dashboard_stats(session, project_id, group.papers, papers),
        )
        for group in group_papers(papers, project.import_batches, settings)
    ]
