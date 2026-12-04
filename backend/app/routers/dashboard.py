from __future__ import annotations

from fastapi import APIRouter

from app.deps import SessionDep, get_project_or_404
from app.schemas import DashboardGroupRead, DashboardStats
from app.services.dashboard import compute_dashboard_stats, compute_group_stats

router = APIRouter(prefix="/api/projects/{project_id}/dashboard", tags=["dashboard"])


@router.get("", response_model=DashboardStats)
def get_dashboard(project_id: int, session: SessionDep) -> DashboardStats:
    get_project_or_404(project_id, session)
    return compute_dashboard_stats(session, project_id)


@router.get("/groups", response_model=list[DashboardGroupRead])
def get_dashboard_by_group(project_id: int, session: SessionDep) -> list[DashboardGroupRead]:
    """The dashboard split by the spreadsheet papers came from."""
    get_project_or_404(project_id, session)
    return compute_group_stats(session, project_id)
