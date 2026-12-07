from tests.conftest import SAMPLE_CSV_PATH, SAMPLE_XLSX_PATH

XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _upload_sample(client, project_id, path=SAMPLE_XLSX_PATH, content_type=XLSX_TYPE):
    with path.open("rb") as f:
        return client.post(
            f"/api/projects/{project_id}/import/preview",
            files={"file": (path.name, f, content_type)},
        )


def _upload_sample_csv(client, project_id):
    return _upload_sample(client, project_id, SAMPLE_CSV_PATH, "text/csv")


def _commit_all(client, project_id, preview):
    actions = {row["row_index"]: "add" for row in preview["rows"]}
    return client.post(
        f"/api/projects/{project_id}/import/commit",
        json={"rows": preview["rows"], "actions": actions},
    )


def test_preview_sample_file_all_new(client, project):
    resp = _upload_sample(client, project["id"])
    assert resp.status_code == 200
    body = resp.json()
    assert body["new_count"] == 5
    assert body["duplicate_count"] == 0


def test_preview_sample_csv_all_new(client, project):
    resp = _upload_sample_csv(client, project["id"])
    assert resp.status_code == 200
    body = resp.json()
    assert body["new_count"] == 5
    assert body["duplicate_count"] == 0


def test_commit_then_reimport_flags_all_as_duplicates(client, project):
    preview = _upload_sample(client, project["id"]).json()
    commit_resp = _commit_all(client, project["id"], preview)
    assert commit_resp.status_code == 200
    assert commit_resp.json()["added_count"] == 5

    papers = client.get(f"/api/projects/{project['id']}/papers").json()
    assert len(papers) == 5

    second_preview = _upload_sample(client, project["id"]).json()
    assert second_preview["new_count"] == 0
    assert second_preview["duplicate_count"] == 5


def test_csv_of_already_imported_xlsx_is_all_duplicates(client, project):
    # Exporting the same search twice, once in each format, must not double
    # the review.
    preview = _upload_sample(client, project["id"]).json()
    _commit_all(client, project["id"], preview)

    csv_preview = _upload_sample_csv(client, project["id"]).json()
    assert csv_preview["new_count"] == 0
    assert csv_preview["duplicate_count"] == 5


def test_commit_respects_skip_action(client, project):
    preview = _upload_sample(client, project["id"]).json()
    first_row = preview["rows"][0]
    actions = {row["row_index"]: "add" for row in preview["rows"]}
    actions[first_row["row_index"]] = "skip"

    commit_resp = client.post(
        f"/api/projects/{project['id']}/import/commit",
        json={"rows": preview["rows"], "actions": actions},
    )
    body = commit_resp.json()
    assert body["added_count"] == 4
    assert body["skipped_count"] == 1


def test_preview_rejects_bad_file(client, project):
    resp = client.post(
        f"/api/projects/{project['id']}/import/preview",
        files={"file": ("bad.xlsx", b"not an xlsx file", "application/octet-stream")},
    )
    assert resp.status_code == 400


def test_preview_describes_the_paper_a_duplicate_matches(client, project):
    pid = project["id"]
    # An existing paper with the title of the file's first row but a different
    # DOI and authors: the case where the details decide.
    first = _upload_sample_csv(client, pid).json()["rows"][0]
    client.post(
        f"/api/projects/{pid}/papers",
        json={"title": first["title"], "doi": "10.1/preprint", "authors": "Doe J.", "year": 2021},
    )

    rows = _upload_sample_csv(client, pid).json()["rows"]
    dup = rows[0]
    assert dup["is_duplicate"] and dup["duplicate_reason"] == "title"
    assert (dup["matched_doi"], dup["matched_authors"], dup["matched_year"]) == (
        "10.1/preprint",
        "Doe J.",
        2021,
    )
    # Rows that are not duplicates carry nothing about a match.
    assert all(r["matched_doi"] is None for r in rows[1:])


def test_preview_flags_a_repeat_within_the_file(client, project):
    """A file listing the same paper twice: the second is a duplicate of the
    first, which is no paper of the review's, so there is nothing to describe
    beyond its title."""
    csv = SAMPLE_CSV_PATH.read_bytes()
    lines = csv.splitlines(keepends=True)
    doubled = b"".join([*lines, lines[1]])  # the first data row once more, at the end
    resp = client.post(
        f"/api/projects/{project['id']}/import/preview",
        files={"file": ("doubled.csv", doubled, "text/csv")},
    )
    rows = resp.json()["rows"]
    repeat = rows[-1]
    assert repeat["is_duplicate"] and repeat["matched_paper_id"] == -1
    assert repeat["matched_title"] == rows[0]["title"]
    assert repeat["matched_doi"] is None and repeat["default_action"] == "skip"


def _import(client, project_id, path=SAMPLE_CSV_PATH, file_name="themes-ml.csv", skip=()):
    with path.open("rb") as f:
        preview = client.post(
            f"/api/projects/{project_id}/import/preview",
            files={"file": (file_name, f, "text/csv")},
        ).json()
    actions = {
        r["row_index"]: ("skip" if r["row_index"] in skip else "add") for r in preview["rows"]
    }
    return preview, client.post(
        f"/api/projects/{project_id}/import/commit",
        json={"rows": preview["rows"], "actions": actions, "file_name": preview["file_name"]},
    ).json()


def test_commit_records_the_file_the_papers_came_from(client, project):
    preview, result = _import(client, project["id"])
    assert preview["file_name"] == "themes-ml.csv"
    papers = client.get(f"/api/projects/{project['id']}/papers").json()
    batch_ids = {p["import_batch_id"] for p in papers}
    assert len(batch_ids) == 1 and None not in batch_ids
    assert {p["source"] for p in papers} == {"xlsx_import"}
    groups = client.get(f"/api/projects/{project['id']}/paper-groups").json()
    assert [(g["label"], g["kind"], sorted(g["paper_ids"])) for g in groups] == [
        ("themes-ml.csv", "file", sorted(result["paper_ids"]))
    ]


def test_no_file_is_recorded_without_a_name_or_without_papers(client, project, session):
    from sqlmodel import select

    from app.models import ImportBatch

    pid = project["id"]
    preview = _upload_sample_csv(client, pid).json()
    every_row = {r["row_index"] for r in preview["rows"]}
    _import(client, pid, file_name="nothing-kept.csv", skip=every_row)
    assert session.exec(select(ImportBatch)).all() == []
    # Without a name (an older page, say), papers come in as they always did.
    _commit_all(client, pid, preview)
    papers = client.get(f"/api/projects/{pid}/papers").json()
    assert len(papers) == 5 and {p["import_batch_id"] for p in papers} == {None}
    assert [g["key"] for g in client.get(f"/api/projects/{pid}/paper-groups").json()] == ["earlier"]


def test_groups_split_files_earlier_imports_and_single_papers(client, project):
    pid = project["id"]
    _commit_all(client, pid, _upload_sample_csv(client, pid).json())  # before files were recorded
    lines = SAMPLE_CSV_PATH.read_bytes().splitlines(keepends=True)
    fresh = lines[0] + lines[1].replace(b"10.9999/fake.0001", b"10.9999/fresh.0001").replace(
        b"A Fabricated Study", b"A Fresh Study"
    )
    preview = client.post(
        f"/api/projects/{pid}/import/preview", files={"file": ("nlp.csv", fresh, "text/csv")}
    ).json()
    client.post(
        f"/api/projects/{pid}/import/commit",
        json={"rows": preview["rows"], "actions": {0: "add"}, "file_name": "nlp.csv"},
    )
    by_hand = client.post(f"/api/projects/{pid}/papers", json={"title": "Typed in"}).json()

    groups = client.get(f"/api/projects/{pid}/paper-groups").json()
    assert [(g["key"].split(":")[0], g["label"], len(g["paper_ids"])) for g in groups] == [
        ("earlier", "Imported before files were recorded", 5),
        ("file", "nlp.csv", 1),
        ("single", "Added one by one", 1),
    ]
    assert groups[2]["paper_ids"] == [by_hand["paper"]["id"]]


def test_deleting_a_review_deletes_its_imports(client, project, session):
    from sqlmodel import select

    from app.models import ImportBatch

    _import(client, project["id"])
    assert len(session.exec(select(ImportBatch)).all()) == 1
    client.delete(f"/api/projects/{project['id']}")
    session.expire_all()
    assert session.exec(select(ImportBatch)).all() == []


def _two_files_and_earlier(client, pid):
    """A review with papers imported before files were recorded, then two files."""
    _commit_all(client, pid, _upload_sample_csv(client, pid).json())
    lines = SAMPLE_CSV_PATH.read_bytes().splitlines(keepends=True)
    for name, doi in (
        ("1a-crude.csv", b"10.9999/crude.1"),
        ("1i-refinery.csv", b"10.9999/refinery.1"),
    ):
        row = (
            lines[1]
            .replace(b"10.9999/fake.0001", doi)
            .replace(b"A Fabricated Study", name.encode())
        )
        preview = client.post(
            f"/api/projects/{pid}/import/preview",
            files={"file": (name, lines[0] + row, "text/csv")},
        ).json()
        client.post(
            f"/api/projects/{pid}/import/commit",
            json={"rows": preview["rows"], "actions": {0: "add"}, "file_name": name},
        )
    return {
        g["default_label"]: g["key"] for g in client.get(f"/api/projects/{pid}/paper-groups").json()
    }


def test_a_group_can_be_named_without_touching_its_file_name(client, project, session):
    from sqlmodel import select

    from app.models import ImportBatch

    pid = project["id"]
    keys = _two_files_and_earlier(client, pid)
    crude = keys["1a-crude.csv"]

    groups = client.patch(
        f"/api/projects/{pid}/paper-groups/{crude}", json={"alias": " Crude "}
    ).json()
    named = next(g for g in groups if g["key"] == crude)
    assert (named["label"], named["alias"], named["default_label"]) == (
        "Crude",
        "Crude",
        "1a-crude.csv",
    )
    assert sorted(b.file_name for b in session.exec(select(ImportBatch)).all()) == [
        "1a-crude.csv",
        "1i-refinery.csv",
    ]
    # The built-in groups can be named too.
    groups = client.patch(
        f"/api/projects/{pid}/paper-groups/earlier", json={"alias": "Distillation"}
    ).json()
    assert next(g for g in groups if g["key"] == "earlier")["label"] == "Distillation"
    # A blank name goes back to the group's own.
    groups = client.patch(f"/api/projects/{pid}/paper-groups/{crude}", json={"alias": "  "}).json()
    named = next(g for g in groups if g["key"] == crude)
    assert (named["label"], named["alias"]) == ("1a-crude.csv", None)


def test_naming_an_unknown_group_or_with_too_long_a_name_is_refused(client, project):
    pid = project["id"]
    _two_files_and_earlier(client, pid)
    assert (
        client.patch(f"/api/projects/{pid}/paper-groups/file:999", json={"alias": "X"}).status_code
        == 404
    )
    assert (
        client.patch(f"/api/projects/{pid}/paper-groups/single", json={"alias": "X"}).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/projects/{pid}/paper-groups/earlier", json={"alias": "x" * 201}
        ).status_code
        == 422
    )


def test_groups_can_be_reordered_and_a_later_file_goes_last(client, project):
    pid = project["id"]
    keys = _two_files_and_earlier(client, pid)
    crude, refinery = keys["1a-crude.csv"], keys["1i-refinery.csv"]
    order = [refinery, "earlier", crude]

    resp = client.put(f"/api/projects/{pid}/paper-groups/order", json={"keys": order})
    assert resp.status_code == 200
    assert [g["key"] for g in resp.json()] == order
    assert [g["key"] for g in client.get(f"/api/projects/{pid}/paper-groups").json()] == order

    for bad in ([refinery, crude], [*order, "single"], [crude, crude, refinery]):
        resp = client.put(f"/api/projects/{pid}/paper-groups/order", json={"keys": bad})
        assert resp.status_code == 400, bad
    assert [g["key"] for g in client.get(f"/api/projects/{pid}/paper-groups").json()] == order

    client.post(f"/api/projects/{pid}/papers", json={"title": "Typed in"})
    assert [g["key"] for g in client.get(f"/api/projects/{pid}/paper-groups").json()] == [
        *order,
        "single",
    ]


def test_the_dashboard_follows_group_names_and_order(client, project):
    pid = project["id"]
    keys = _two_files_and_earlier(client, pid)
    crude = keys["1a-crude.csv"]
    client.patch(f"/api/projects/{pid}/paper-groups/{crude}", json={"alias": "Crude"})
    client.put(
        f"/api/projects/{pid}/paper-groups/order",
        json={"keys": [crude, keys["1i-refinery.csv"], "earlier"]},
    )
    groups = client.get(f"/api/projects/{pid}/dashboard/groups").json()
    assert [(g["label"], g["default_label"]) for g in groups] == [
        ("Crude", "1a-crude.csv"),
        ("1i-refinery.csv", "1i-refinery.csv"),
        ("Imported before files were recorded", "Imported before files were recorded"),
    ]


def test_deleting_a_review_deletes_its_group_settings(client, project, session):
    from sqlmodel import select

    from app.models import PaperGroupSetting

    pid = project["id"]
    _two_files_and_earlier(client, pid)
    client.patch(f"/api/projects/{pid}/paper-groups/earlier", json={"alias": "X"})
    assert len(session.exec(select(PaperGroupSetting)).all()) == 1
    client.delete(f"/api/projects/{pid}")
    session.expire_all()
    assert session.exec(select(PaperGroupSetting)).all() == []
