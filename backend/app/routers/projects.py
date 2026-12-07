from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException
from sqlalchemy.orm import load_only
from sqlmodel import select

from app.constants import REQUIRED_FIELDS
from app.deps import SessionDep, get_project_or_404
from app.models import Paper, PaperGroupSetting, Project, TagField, TagOption
from app.schemas import (
    LastViewedUpdate,
    PaperGroupAlias,
    PaperGroupOrder,
    PaperGroupRead,
    ProjectCreate,
    ProjectRead,
    ProjectUpdate,
    ReviewPlanRead,
    ReviewPlanUpdate,
)
from app.services import review_plan, tag_repo
from app.services.paper_groups import PaperGroup, group_papers
from app.services.paper_repo import group_settings

router = APIRouter(prefix="/api/projects", tags=["projects"])


def _plan_sections(project: Project) -> list[str | None]:
    """The plan's prose sections in display order, read off the `plan_*`
    columns by the names the service holds."""
    return [getattr(project, f"plan_{section}") for section in review_plan.PLAN_SECTIONS]


def _project_fields(session: SessionDep, project_id: int) -> list[TagField]:
    return list(
        session.exec(
            select(TagField).where(TagField.project_id == project_id).order_by(TagField.position)
        ).all()
    )


def _plan_progress(session: SessionDep, project: Project) -> review_plan.PlanProgress:
    fields = _project_fields(session, project.id)
    adherence = [f for f in fields if f.name == review_plan.ADHERENCE_FIELD_NAME]
    return review_plan.plan_progress(
        _plan_sections(project),
        [f.description for f in fields],
        [option.description for f in adherence for option in f.options],
    )


def _to_read(session: SessionDep, project: Project) -> ProjectRead:
    paper_count = len(session.exec(select(Paper.id).where(Paper.project_id == project.id)).all())
    progress = _plan_progress(session, project)
    return ProjectRead(
        id=project.id,
        name=project.name,
        created_at=project.created_at,
        updated_at=project.updated_at,
        last_viewed_paper_id=project.last_viewed_paper_id,
        paper_count=paper_count,
        plan_filled=progress.filled,
        plan_total=progress.total,
    )


@router.post("", response_model=ProjectRead, status_code=201)
def create_project(payload: ProjectCreate, session: SessionDep) -> ProjectRead:
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Project name cannot be empty")
    if session.exec(select(Project).where(Project.name == name)).first():
        raise HTTPException(status_code=400, detail=f"Project '{name}' already exists")

    project = Project(name=name)
    session.add(project)
    session.flush()

    for position, (field_name, options) in enumerate(REQUIRED_FIELDS.items()):
        field = TagField(
            project_id=project.id, name=field_name, is_protected=True, position=position
        )
        session.add(field)
        session.flush()
        for option_position, value in enumerate(options):
            session.add(TagOption(field_id=field.id, value=value, position=option_position))

    session.commit()
    session.refresh(project)
    return _to_read(session, project)


@router.get("", response_model=list[ProjectRead])
def list_projects(session: SessionDep) -> list[ProjectRead]:
    projects = session.exec(select(Project).order_by(Project.updated_at.desc())).all()
    return [_to_read(session, project) for project in projects]


@router.get("/{project_id}", response_model=ProjectRead)
def get_project(project_id: int, session: SessionDep) -> ProjectRead:
    project = get_project_or_404(project_id, session)
    return _to_read(session, project)


@router.patch("/{project_id}", response_model=ProjectRead)
def update_project(project_id: int, payload: ProjectUpdate, session: SessionDep) -> ProjectRead:
    project = get_project_or_404(project_id, session)
    if payload.name is not None:
        name = payload.name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="Project name cannot be empty")
        project.name = name
    project.updated_at = datetime.now(UTC)
    session.add(project)
    session.commit()
    session.refresh(project)
    return _to_read(session, project)


@router.delete("/{project_id}", status_code=204)
def delete_project(project_id: int, session: SessionDep) -> None:
    project = get_project_or_404(project_id, session)
    session.delete(project)
    session.commit()


@router.patch("/{project_id}/last-viewed", response_model=ProjectRead)
def set_last_viewed(project_id: int, payload: LastViewedUpdate, session: SessionDep) -> ProjectRead:
    project = get_project_or_404(project_id, session)
    paper = session.get(Paper, payload.paper_id)
    if paper is None or paper.project_id != project_id:
        raise HTTPException(
            status_code=404, detail=f"Paper {payload.paper_id} not found in project"
        )
    project.last_viewed_paper_id = payload.paper_id
    session.add(project)
    session.commit()
    session.refresh(project)
    return _to_read(session, project)


def _to_plan_read(session: SessionDep, project: Project) -> ReviewPlanRead:
    progress = _plan_progress(session, project)
    return ReviewPlanRead(
        project_id=project.id,
        project_name=project.name,
        purpose=project.plan_purpose,
        scope=project.plan_scope,
        search=project.plan_search,
        weights=project.plan_weights,
        other=project.plan_other,
        fields=[tag_repo.field_to_read(f) for f in _project_fields(session, project.id)],
        filled=progress.filled,
        total=progress.total,
    )


@router.get("/{project_id}/paper-groups", response_model=list[PaperGroupRead])
def list_paper_groups(project_id: int, session: SessionDep) -> list[PaperGroupRead]:
    """The review's papers by the spreadsheet each came from, for following
    progress file by file. Papers are listed by id, in the order they were
    added; the workspace puts them in its own order."""
    project = get_project_or_404(project_id, session)
    return [_group_read(group) for group in _current_groups(session, project)]


@router.patch("/{project_id}/paper-groups/{key}", response_model=list[PaperGroupRead])
def name_paper_group(
    project_id: int, key: str, payload: PaperGroupAlias, session: SessionDep
) -> list[PaperGroupRead]:
    """Give a group a name of the reviewer's own, or clear it with a blank
    one. Only an alias: a spreadsheet's file name stays as it was imported."""
    project = get_project_or_404(project_id, session)
    if key not in {group.key for group in _current_groups(session, project)}:
        raise HTTPException(status_code=404, detail=f"No group {key!r} in this review")
    setting = _setting(session, project_id, key)
    setting.alias = (payload.alias or "").strip() or None
    session.add(setting)
    session.commit()
    return [_group_read(group) for group in _current_groups(session, project)]


@router.put("/{project_id}/paper-groups/order", response_model=list[PaperGroupRead])
def reorder_paper_groups(
    project_id: int, payload: PaperGroupOrder, session: SessionDep
) -> list[PaperGroupRead]:
    """Put the review's groups in an order of the reviewer's own. Like fields
    and tags, a new order is only accepted whole."""
    project = get_project_or_404(project_id, session)
    keys = [group.key for group in _current_groups(session, project)]
    if not tag_repo.is_complete_order(payload.keys, keys):
        raise HTTPException(
            status_code=400,
            detail="The new order has to list every group of the review exactly once",
        )
    for position, key in enumerate(payload.keys):
        setting = _setting(session, project_id, key)
        setting.position = position
        session.add(setting)
    session.commit()
    return [_group_read(group) for group in _current_groups(session, project)]


def _current_groups(session, project: Project) -> list[PaperGroup]:
    # Only what grouping reads. These groups are fetched again along with the
    # paper list after every tag, rating and note, and loading whole papers
    # -- abstracts, imported spreadsheet rows -- to read three columns cost
    # more than the grouping itself.
    papers = session.exec(
        select(Paper)
        .where(Paper.project_id == project.id)
        .order_by(Paper.order_index)
        .options(load_only(Paper.id, Paper.source, Paper.import_batch_id))
    ).all()
    return group_papers(papers, project.import_batches, group_settings(session, project.id))


def _setting(session, project_id: int, key: str) -> PaperGroupSetting:
    """The group's settings row, made if it has none yet."""
    existing = session.exec(
        select(PaperGroupSetting).where(
            PaperGroupSetting.project_id == project_id, PaperGroupSetting.key == key
        )
    ).first()
    return existing or PaperGroupSetting(project_id=project_id, key=key)


def _group_read(group: PaperGroup) -> PaperGroupRead:
    return PaperGroupRead(
        key=group.key,
        label=group.label,
        alias=group.alias,
        default_label=group.default_label,
        kind=group.kind,
        imported_at=group.imported_at,
        paper_ids=[p.id for p in group.papers],
    )


@router.get("/{project_id}/plan", response_model=ReviewPlanRead)
def get_review_plan(project_id: int, session: SessionDep) -> ReviewPlanRead:
    """The whole plan page in one request: the prose sections plus the live
    fields and tags, whose descriptions are the rest of the form."""
    project = get_project_or_404(project_id, session)
    return _to_plan_read(session, project)


@router.patch("/{project_id}/plan", response_model=ReviewPlanRead)
def update_review_plan(
    project_id: int, payload: ReviewPlanUpdate, session: SessionDep
) -> ReviewPlanRead:
    """Update the sections that were sent and leave the rest alone: the page
    saves one box at a time as it loses focus."""
    project = get_project_or_404(project_id, session)

    for section in review_plan.PLAN_SECTIONS:
        value = getattr(payload, section)
        if value is not None:
            # Empty means "not written", the same as never having been
            # touched, so the progress count needs only one rule.
            setattr(project, f"plan_{section}", value.strip() or None)

    # Writing the plan is work on the review, and the project list is ordered
    # by `updated_at`.
    project.updated_at = datetime.now(UTC)
    session.add(project)
    session.commit()
    session.refresh(project)
    return _to_plan_read(session, project)
