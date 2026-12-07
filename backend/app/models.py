"""SQLModel ORM tables.

Replaces the old Streamlit app's `session_progress[i][field_name] = [strings]`
design with ID-based relations: renaming a field/tag no longer breaks existing
assignments, and deleting a field/option cascades cleanly.
"""

from datetime import UTC, datetime
from enum import Enum
from typing import Optional

from sqlalchemy import JSON, Column, Index, text
from sqlmodel import Field, Relationship, SQLModel


def _utcnow() -> datetime:
    return datetime.now(UTC)


class PaperSource(str, Enum):
    # Any bulk import, .csv included. The name predates CSV support, and it is
    # the value stored against every imported paper, so renaming it would take
    # a data migration for no change in meaning.
    XLSX_IMPORT = "xlsx_import"
    CROSSREF_DOI = "crossref_doi"
    CROSSREF_TITLE = "crossref_title"
    MANUAL = "manual"


class Project(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str = Field(unique=True, index=True)
    created_at: datetime = Field(default_factory=_utcnow)
    updated_at: datetime = Field(default_factory=_utcnow)
    last_viewed_paper_id: int | None = Field(
        default=None, foreign_key="paper.id", ondelete="SET NULL"
    )

    # The review plan: what the reader is trying to find out and how they
    # decide. One nullable column per section rather than a JSON blob,
    # because the set of sections is small, fixed and named by us -- it maps
    # straight onto the DTOs and needs no defensive reader. (Contrast
    # `Paper.highlights`, which is JSON precisely because it is unbounded
    # user data of uniform shape.) Null and empty both mean "not written".
    plan_purpose: str | None = Field(default=None)
    plan_scope: str | None = Field(default=None)
    plan_search: str | None = Field(default=None)
    plan_weights: str | None = Field(default=None)
    plan_other: str | None = Field(default=None)

    papers: list["Paper"] = Relationship(
        back_populates="project",
        sa_relationship_kwargs={
            "cascade": "all, delete-orphan",
            "foreign_keys": "Paper.project_id",
        },
    )
    fields_: list["TagField"] = Relationship(
        back_populates="project",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )
    import_batches: list["ImportBatch"] = Relationship(
        back_populates="project",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )
    group_settings: list["PaperGroupSetting"] = Relationship(
        back_populates="project",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class ImportBatch(SQLModel, table=True):
    """One spreadsheet brought into a review, so the papers can be told apart
    by the file they came in with -- a review assembled from exports already
    split by theme can then follow its progress theme by theme.

    A row of its own rather than the file name on every paper, so that two
    imports of files with the same name stay two, and so it has somewhere to
    keep when it happened.
    """

    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", ondelete="CASCADE", index=True)
    file_name: str
    imported_at: datetime = Field(default_factory=_utcnow)

    project: Project = Relationship(back_populates="import_batches")


class PaperGroupSetting(SQLModel, table=True):
    """The reviewer's own name and place for one group of papers when progress
    is split by file: a spreadsheet's papers ("file:<import id>"), papers
    imported before files were recorded ("earlier"), or those added one by one
    ("single").

    Keyed by the group rather than kept on `ImportBatch`, because the two
    groups that are not files have no row of their own to keep it on. The
    alias only stands in front of a group's own name: an import's file name is
    never changed by it.
    """

    __table_args__ = (
        Index("ix_papergroupsetting_project_key_unique", "project_id", "key", unique=True),
    )

    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", ondelete="CASCADE", index=True)
    key: str
    alias: str | None = None
    # Where the group goes among the review's groups; None until the groups
    # have been put in an order of the reviewer's own.
    position: int | None = None

    project: Project = Relationship(back_populates="group_settings")


class Paper(SQLModel, table=True):
    __table_args__ = (
        Index(
            "ix_paper_project_doi_normalized_unique",
            "project_id",
            "doi_normalized",
            unique=True,
            sqlite_where=text("doi_normalized IS NOT NULL"),
        ),
    )

    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", ondelete="CASCADE", index=True)
    title: str
    abstract: str | None = None
    # The abstract without case or accents (services/text_search.fold), kept
    # so that searching abstracts is a substring test in SQLite rather than
    # folding every abstract of the review on every search. Written with the
    # paper; abstracts are never edited afterwards, so it cannot go stale.
    abstract_folded: str | None = None
    doi: str | None = None
    doi_normalized: str | None = Field(default=None, index=True)
    title_normalized: str = Field(index=True)
    authors: str | None = None
    year: int | None = None
    source_title: str | None = None
    notes: str = Field(default="")
    rating: float | None = Field(default=None)
    source: PaperSource = Field(default=PaperSource.MANUAL)
    raw_metadata: dict | list | None = Field(default=None, sa_column=Column(JSON))
    # Highlighted spans over `title` and `abstract`, as
    # [{id, field, start, end}] with character offsets into the plain
    # text. JSON rather than a table: they are always read and written
    # with their paper and never queried across papers.
    highlights: list | None = Field(default=None, sa_column=Column("highlights", JSON))
    order_index: int = Field(default=0)
    created_at: datetime = Field(default_factory=_utcnow)
    # The spreadsheet the paper was imported from. None for a paper added by
    # hand, and for one imported before files were recorded.
    import_batch_id: int | None = Field(
        default=None, foreign_key="importbatch.id", ondelete="SET NULL", index=True
    )

    project: Project = Relationship(
        back_populates="papers",
        sa_relationship_kwargs={"foreign_keys": "Paper.project_id"},
    )
    tag_assignments: list["TagAssignment"] = Relationship(
        back_populates="paper",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class TagField(SQLModel, table=True):
    __table_args__ = (Index("ix_tagfield_project_name_unique", "project_id", "name", unique=True),)

    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", ondelete="CASCADE", index=True)
    name: str
    is_protected: bool = Field(default=False)
    position: int = Field(default=0)
    # What this field asks of a paper, in the reader's own words. Kept on the
    # record rather than in the review plan's prose so it survives a rename,
    # goes away with the field, and can be shown beside the field while
    # tagging.
    description: str | None = Field(default=None)

    project: Project = Relationship(back_populates="fields_")
    options: list["TagOption"] = Relationship(
        back_populates="field",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class TagOption(SQLModel, table=True):
    """A tag within a field. Self-referential `parent_id` allows nesting
    (topic -> subtopic -> subsubtopic, to arbitrary depth), while `field_id`
    is always set directly on every node regardless of depth so field-level
    queries (e.g. "how many fields does this paper have tags in") don't need
    to walk the tree."""

    __table_args__ = (
        Index(
            "ix_tagoption_root_value_unique",
            "field_id",
            "value",
            unique=True,
            sqlite_where=text("parent_id IS NULL"),
        ),
        Index(
            "ix_tagoption_parent_value_unique",
            "parent_id",
            "value",
            unique=True,
            sqlite_where=text("parent_id IS NOT NULL"),
        ),
    )

    id: int | None = Field(default=None, primary_key=True)
    field_id: int = Field(foreign_key="tagfield.id", ondelete="CASCADE", index=True)
    parent_id: int | None = Field(
        default=None, foreign_key="tagoption.id", ondelete="CASCADE", index=True
    )
    value: str
    position: int = Field(default=0)
    weight: float = Field(default=0)
    # What this tag means in this review -- for Adherence, what makes a paper
    # Insufficient, Partial or Sufficient. Same reasoning as TagField.description.
    description: str | None = Field(default=None)

    field: TagField = Relationship(back_populates="options")
    parent: Optional["TagOption"] = Relationship(
        back_populates="children",
        sa_relationship_kwargs={"remote_side": "TagOption.id"},
    )
    children: list["TagOption"] = Relationship(
        back_populates="parent",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )
    assignments: list["TagAssignment"] = Relationship(
        back_populates="tag_option",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class TagAssignment(SQLModel, table=True):
    __table_args__ = (
        Index("ix_tagassignment_paper_option_unique", "paper_id", "tag_option_id", unique=True),
    )

    id: int | None = Field(default=None, primary_key=True)
    paper_id: int = Field(foreign_key="paper.id", ondelete="CASCADE", index=True)
    tag_option_id: int = Field(foreign_key="tagoption.id", ondelete="CASCADE", index=True)

    paper: Paper = Relationship(back_populates="tag_assignments")
    tag_option: TagOption = Relationship(back_populates="assignments")
