from datetime import UTC, datetime

from app.models import ImportBatch, Paper, PaperSource
from app.services.paper_groups import GroupSetting, group_papers


def _paper(paper_id, source, batch_id=None):
    return Paper(
        id=paper_id,
        project_id=1,
        title=f"P{paper_id}",
        title_normalized=f"p{paper_id}",
        source=source,
        import_batch_id=batch_id,
    )


def _batch(batch_id, name, day):
    return ImportBatch(
        id=batch_id, project_id=1, file_name=name, imported_at=datetime(2026, 1, day, tzinfo=UTC)
    )


def test_groups_come_in_order_earlier_files_by_date_then_single():
    papers = [
        _paper(1, PaperSource.MANUAL),
        _paper(2, PaperSource.XLSX_IMPORT, batch_id=20),
        _paper(3, PaperSource.XLSX_IMPORT),
        _paper(4, PaperSource.XLSX_IMPORT, batch_id=10),
        _paper(5, PaperSource.CROSSREF_DOI),
        _paper(6, PaperSource.XLSX_IMPORT, batch_id=20),
    ]
    # Batch 20 was imported first, whatever its id.
    batches = [_batch(10, "ml.csv", day=5), _batch(20, "nlp.xlsx", day=2)]

    groups = group_papers(papers, batches)

    assert [(g.key, g.label, g.kind) for g in groups] == [
        ("earlier", "Imported before files were recorded", "earlier"),
        ("file:20", "nlp.xlsx", "file"),
        ("file:10", "ml.csv", "file"),
        ("single", "Added one by one", "single"),
    ]
    assert [[p.id for p in g.papers] for g in groups] == [[3], [2, 6], [4], [1, 5]]


def test_groups_without_papers_are_left_out():
    batches = [_batch(10, "empty.csv", day=1), _batch(20, "used.csv", day=2)]
    groups = group_papers([_paper(1, PaperSource.XLSX_IMPORT, batch_id=20)], batches)
    assert [g.key for g in groups] == ["file:20"]
    assert group_papers([], batches) == []


def test_two_files_with_the_same_name_stay_two_groups():
    batches = [_batch(10, "scopus.csv", day=1), _batch(20, "scopus.csv", day=2)]
    papers = [
        _paper(1, PaperSource.XLSX_IMPORT, batch_id=10),
        _paper(2, PaperSource.XLSX_IMPORT, batch_id=20),
    ]
    assert [g.key for g in group_papers(papers, batches)] == ["file:10", "file:20"]


def test_aliases_name_groups_without_touching_their_own_names():
    batches = [_batch(10, "1a-crude.csv", day=1)]
    papers = [_paper(1, PaperSource.XLSX_IMPORT), _paper(2, PaperSource.XLSX_IMPORT, batch_id=10)]
    settings = {
        "earlier": GroupSetting(alias="Distillation"),
        "file:10": GroupSetting(alias="Crude"),
    }

    groups = group_papers(papers, batches, settings)

    assert [(g.label, g.default_label, g.alias) for g in groups] == [
        ("Distillation", "Imported before files were recorded", "Distillation"),
        ("Crude", "1a-crude.csv", "Crude"),
    ]
    assert batches[0].file_name == "1a-crude.csv"


def test_a_chosen_order_comes_first_and_unplaced_groups_follow_in_the_default_order():
    batches = [_batch(10, "a.csv", day=1), _batch(20, "b.csv", day=2), _batch(30, "c.csv", day=3)]
    papers = [
        _paper(1, PaperSource.XLSX_IMPORT),
        _paper(2, PaperSource.XLSX_IMPORT, batch_id=10),
        _paper(3, PaperSource.XLSX_IMPORT, batch_id=20),
        _paper(4, PaperSource.MANUAL),
        _paper(5, PaperSource.XLSX_IMPORT, batch_id=30),  # imported after the order was set
    ]
    settings = {
        "single": GroupSetting(position=0),
        "file:20": GroupSetting(position=1),
        "earlier": GroupSetting(position=2),
        "file:10": GroupSetting(position=3),
    }
    assert [g.key for g in group_papers(papers, batches, settings)] == [
        "single",
        "file:20",
        "earlier",
        "file:10",
        "file:30",
    ]
