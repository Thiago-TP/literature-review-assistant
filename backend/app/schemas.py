"""Pydantic request/response DTOs for the API."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.constants import MAX_RATING
from app.models import PaperSource

# ---- Projects ----------------------------------------------------------


class ProjectCreate(BaseModel):
    name: str


class ProjectUpdate(BaseModel):
    name: str | None = None


class ProjectRead(BaseModel):
    id: int
    name: str
    created_at: datetime
    updated_at: datetime
    last_viewed_paper_id: int | None
    paper_count: int
    # How much of the review plan is written, so the project list can badge an
    # unfinished one without a second request per review.
    plan_filled: int
    plan_total: int


class LastViewedUpdate(BaseModel):
    paper_id: int


# ---- Tag fields / options ------------------------------------------------


class TagOptionRead(BaseModel):
    id: int
    value: str
    position: int
    weight: float
    description: str | None = None
    children: list[TagOptionRead] = []


TagOptionRead.model_rebuild()


class TagFieldRead(BaseModel):
    id: int
    name: str
    is_protected: bool
    position: int
    description: str | None = None
    options: list[TagOptionRead]


class TagFieldCreate(BaseModel):
    name: str


class TagFieldUpdate(BaseModel):
    """`name` is optional because a protected field can be described even
    though it cannot be renamed, so a description-only PATCH has to be a
    legal request."""

    name: str | None = None
    description: str | None = None


class TagOptionCreate(BaseModel):
    value: str
    parent_option_id: int | None = None
    weight: float = Field(default=0, ge=0, le=5, multiple_of=0.5)


class TagOptionUpdate(BaseModel):
    value: str | None = None
    weight: float | None = Field(default=None, ge=0, le=5, multiple_of=0.5)
    description: str | None = None


class FieldOrder(BaseModel):
    """Every field of the review, in the order they should be shown."""

    field_ids: list[int]


class OptionMove(BaseModel):
    """Where a tag goes: under another tag of the same field, or to the top
    level as a topic of its own when `parent_option_id` is None."""

    parent_option_id: int | None = None


class OptionOrder(BaseModel):
    """Every tag at one level of a field, in the order they should be shown:
    the field's topics when `parent_option_id` is None, otherwise the
    subtopics of that tag. Reordering never moves a tag to another level."""

    parent_option_id: int | None = None
    option_ids: list[int]


# ---- Review plan ---------------------------------------------------------


class ReviewPlanUpdate(BaseModel):
    """Every section optional: the page saves one box at a time, as it loses
    focus, and must not blank the others on the way through."""

    purpose: str | None = None
    scope: str | None = None
    search: str | None = None
    weights: str | None = None
    other: str | None = None


class ReviewPlanRead(BaseModel):
    project_id: int
    project_name: str
    purpose: str | None
    scope: str | None
    search: str | None
    weights: str | None
    other: str | None
    # The review's live fields and tags, carrying their descriptions, so the
    # plan page renders its generated sections from this one response.
    fields: list[TagFieldRead]
    filled: int
    total: int


# ---- Papers --------------------------------------------------------------


class PaperListItem(BaseModel):
    id: int
    title: str
    doi: str | None
    authors: str | None
    year: int | None
    # The journal or venue, for filtering the list by it.
    source_title: str | None
    order_index: int
    filled_field_count: int
    total_field_count: int
    notes: str
    rating: float | None
    score: float
    # Tagged Adherence > Insufficient (or a subtopic of it): out of the review
    # in all but name, so its progress tile says so instead of nagging for tags.
    insufficient_adherence: bool
    # Every tag the paper carries, at any depth, for filtering the list by tag
    # without fetching each paper.
    tag_option_ids: list[int]
    # Where it came from, for splitting progress by spreadsheet: the import
    # it came in with, if it was imported since files were recorded.
    source: PaperSource
    import_batch_id: int | None


class PaperSearchResult(BaseModel):
    """The papers whose abstract contains the searched text."""

    paper_ids: list[int]


class HighlightRead(BaseModel):
    id: str
    field: Literal["title", "abstract"]
    start: int
    end: int


class HighlightCreate(BaseModel):
    field: Literal["title", "abstract"]
    start: int = Field(ge=0)
    end: int = Field(ge=1)


class PaperDetail(BaseModel):
    id: int
    project_id: int
    title: str
    abstract: str | None
    doi: str | None
    authors: str | None
    year: int | None
    source_title: str | None
    notes: str
    source: PaperSource
    order_index: int
    tags: dict[int, list[int]]
    rating: float | None
    score: float
    highlights: list[HighlightRead]


class PaperUpdate(BaseModel):
    notes: str | None = None
    tags: dict[int, list[int]] | None = None


class RatingUpdate(BaseModel):
    rating: float = Field(ge=0.5, le=MAX_RATING, multiple_of=0.5)


class PaperCreate(BaseModel):
    title: str
    abstract: str | None = None
    doi: str | None = None
    authors: str | None = None
    year: int | None = None
    source_title: str | None = None
    source: PaperSource = PaperSource.MANUAL
    raw_metadata: dict | None = None
    force: bool = False


class DuplicateInfo(BaseModel):
    is_duplicate: bool
    reason: Literal["doi", "title"] | None = None
    matched_paper_id: int | None = None
    matched_title: str | None = None


class PaperCreateResult(BaseModel):
    paper: PaperDetail | None = None
    duplicate: DuplicateInfo | None = None


# ---- Bulk spreadsheet import (.xlsx or .csv) ------------------------------


class ImportPreviewRow(BaseModel):
    row_index: int
    title: str
    abstract: str | None
    doi: str | None
    authors: str | None
    year: int | None
    source_title: str | None
    raw_metadata: dict
    is_duplicate: bool
    duplicate_reason: Literal["doi", "title"] | None
    matched_paper_id: int | None
    matched_title: str | None
    # The paper already in the review that a duplicate matches, so the two can
    # be compared before choosing -- a preprint and its journal version share
    # a title and little else. Left empty for a row that repeats an earlier
    # row of the same file (matched_paper_id -1), and for anything not a
    # duplicate.
    matched_doi: str | None = None
    matched_authors: str | None = None
    matched_year: int | None = None
    default_action: Literal["add", "skip"]


class ImportPreviewResponse(BaseModel):
    rows: list[ImportPreviewRow]
    new_count: int
    duplicate_count: int
    # The uploaded file's name, to hand back with the commit: the preview
    # holds no state between the two requests.
    file_name: str | None = None


class ImportCommitRequest(BaseModel):
    rows: list[ImportPreviewRow]
    actions: dict[int, Literal["add", "skip"]]  # row_index -> action
    # Recorded as the import the added papers came in with. Without one,
    # they are imported as before, with no file to group them by.
    file_name: str | None = None


class ImportCommitResponse(BaseModel):
    added_count: int
    skipped_count: int
    paper_ids: list[int]


# ---- CrossRef lookup -------------------------------------------------------


class LookupDoiRequest(BaseModel):
    doi: str


class LookupTitleRequest(BaseModel):
    title: str


class LookupCandidate(BaseModel):
    title: str
    doi: str | None
    abstract: str | None
    abstract_available: bool
    authors: str | None
    year: int | None
    source_title: str | None
    score: float | None
    raw_metadata: dict
    duplicate: DuplicateInfo


class LookupDoiResponse(BaseModel):
    candidate: LookupCandidate


class LookupTitleResponse(BaseModel):
    candidates: list[LookupCandidate]


# ---- Dashboard -------------------------------------------------------------


class TagDistributionEntry(BaseModel):
    field_id: int
    field_name: str
    option_id: int
    option_path: str
    weight: float
    count: int


class DashboardStats(BaseModel):
    total_papers: int
    # Papers not tagged Insufficient for Adherence: the ones still in the
    # review, and so what `fully_tagged_count` is a share of.
    in_review_count: int
    fully_tagged_count: int
    rated_count: int
    with_notes_count: int
    average_rating: float | None
    average_score: float
    # The scale each average is read against. Rating has a fixed ceiling;
    # score does not -- it is the sum of a paper's tag weights plus its
    # rating -- so the best score in the project stands in for one.
    max_rating: float
    max_score: float
    tag_distribution: list[TagDistributionEntry]
    top_papers: list[PaperListItem]


class PaperGroupRead(BaseModel):
    """A review's papers from one spreadsheet, or from no recorded one."""

    # "file:<id>" for a spreadsheet; "earlier" for papers imported before
    # files were recorded; "single" for papers added one by one.
    key: str
    # What to call it: the reviewer's alias if there is one, else its own name.
    label: str
    alias: str | None
    # Its own name: the file it was imported from, or what kind of group it is.
    default_label: str
    kind: Literal["earlier", "file", "single"]
    imported_at: datetime | None
    paper_ids: list[int]


class PaperGroupAlias(BaseModel):
    """A name for a group. Blank or None clears it, back to its own name."""

    alias: str | None = Field(default=None, max_length=200)


class PaperGroupOrder(BaseModel):
    """Every group of the review, by key, in the order they should be shown."""

    keys: list[str]


class DashboardGroupRead(BaseModel):
    """The dashboard's summary of one group of papers."""

    key: str
    label: str
    alias: str | None
    default_label: str
    kind: Literal["earlier", "file", "single"]
    stats: DashboardStats
