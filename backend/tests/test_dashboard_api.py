def test_dashboard_on_empty_project(client, project):
    resp = client.get(f"/api/projects/{project['id']}/dashboard")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_papers"] == 0
    assert body["in_review_count"] == 0
    assert body["fully_tagged_count"] == 0
    assert body["rated_count"] == 0
    assert body["with_notes_count"] == 0
    assert body["average_rating"] is None
    assert body["average_score"] == 0
    assert body["tag_distribution"] == []
    assert body["top_papers"] == []


def test_dashboard_aggregates_tags_ratings_and_scores(client, project):
    fields = client.get(f"/api/projects/{project['id']}/fields").json()
    adherence = next(f for f in fields if f["name"] == "Adherence")
    sufficient = next(o for o in adherence["options"] if o["value"] == "Sufficient")
    client.patch(
        f"/api/projects/{project['id']}/fields/{adherence['id']}/options/{sufficient['id']}",
        json={"weight": 2},
    )

    paper_a = client.post(f"/api/projects/{project['id']}/papers", json={"title": "A"}).json()[
        "paper"
    ]
    paper_b = client.post(f"/api/projects/{project['id']}/papers", json={"title": "B"}).json()[
        "paper"
    ]

    client.post(f"/api/projects/{project['id']}/papers/{paper_a['id']}/tags/{sufficient['id']}")
    client.put(f"/api/projects/{project['id']}/papers/{paper_a['id']}/rating", json={"rating": 5})
    client.put(f"/api/projects/{project['id']}/papers/{paper_b['id']}/rating", json={"rating": 1})

    resp = client.get(f"/api/projects/{project['id']}/dashboard")
    body = resp.json()

    assert body["total_papers"] == 2
    assert body["rated_count"] == 2
    assert body["average_rating"] == 3
    assert body["average_score"] == ((2 + 5) + 1) / 2

    sufficient_entry = next(
        e for e in body["tag_distribution"] if e["option_id"] == sufficient["id"]
    )
    assert sufficient_entry["count"] == 1
    assert sufficient_entry["weight"] == 2
    assert sufficient_entry["field_name"] == "Adherence"

    assert body["top_papers"][0]["id"] == paper_a["id"]
    assert body["top_papers"][0]["score"] == 7


def test_dashboard_tag_distribution_shows_full_path_for_nested_tags(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    topic = client.post(
        f"/api/projects/{project['id']}/fields/{field['id']}/options", json={"value": "Topic"}
    ).json()
    subtopic = client.post(
        f"/api/projects/{project['id']}/fields/{field['id']}/options",
        json={"value": "Sub", "parent_option_id": topic["id"]},
    ).json()
    paper = client.post(f"/api/projects/{project['id']}/papers", json={"title": "P"}).json()[
        "paper"
    ]
    client.post(f"/api/projects/{project['id']}/papers/{paper['id']}/tags/{subtopic['id']}")

    body = client.get(f"/api/projects/{project['id']}/dashboard").json()
    entry = next(e for e in body["tag_distribution"] if e["option_id"] == subtopic["id"])
    assert entry["option_path"] == "Topic > Sub"


def test_dashboard_fully_tagged_count(client, project):
    fields = client.get(f"/api/projects/{project['id']}/fields").json()
    adherence = next(f for f in fields if f["name"] == "Adherence")
    contribution = next(f for f in fields if f["name"] == "Contribution Type")
    # Not Insufficient, which would take the paper out of the count altogether.
    sufficient = next(o for o in adherence["options"] if o["value"] == "Sufficient")

    fully_tagged = client.post(
        f"/api/projects/{project['id']}/papers", json={"title": "Full"}
    ).json()["paper"]
    partially_tagged = client.post(
        f"/api/projects/{project['id']}/papers", json={"title": "Partial"}
    ).json()["paper"]

    client.post(
        f"/api/projects/{project['id']}/papers/{fully_tagged['id']}/tags/{sufficient['id']}"
    )
    client.post(
        f"/api/projects/{project['id']}/papers/{fully_tagged['id']}/tags/{contribution['options'][0]['id']}"
    )
    client.post(
        f"/api/projects/{project['id']}/papers/{partially_tagged['id']}/tags/{sufficient['id']}"
    )

    body = client.get(f"/api/projects/{project['id']}/dashboard").json()
    assert body["fully_tagged_count"] == 1
    assert body["in_review_count"] == 2


def test_dashboard_fully_tagged_leaves_out_insufficient_papers(client, project):
    """A paper tagged Insufficient is out of the review: it counts neither
    towards the fully tagged papers nor among those they are a share of.
    Papers with no Adherence tag yet are still in."""
    base = f"/api/projects/{project['id']}"
    fields = client.get(f"{base}/fields").json()
    adherence = next(f for f in fields if f["name"] == "Adherence")
    contribution = next(f for f in fields if f["name"] == "Contribution Type")
    level = {o["value"]: o["id"] for o in adherence["options"]}
    other = contribution["options"][0]["id"]

    def new_paper(title, *option_ids):
        paper = client.post(f"{base}/papers", json={"title": title}).json()["paper"]
        for option_id in option_ids:
            client.post(f"{base}/papers/{paper['id']}/tags/{option_id}")

    new_paper("Insufficient, every field tagged", level["Insufficient"], other)
    new_paper("Insufficient only", level["Insufficient"])
    new_paper("Partial, every field tagged", level["Partial"], other)
    new_paper("Sufficient, every field tagged", level["Sufficient"], other)
    new_paper("Not judged yet")

    body = client.get(f"{base}/dashboard").json()
    assert body["total_papers"] == 5
    assert body["in_review_count"] == 3
    assert body["fully_tagged_count"] == 2


def test_dashboard_with_notes_count(client, project):
    with_notes = client.post(f"/api/projects/{project['id']}/papers", json={"title": "A"}).json()[
        "paper"
    ]
    # Created but never given notes, so it must not be counted.
    client.post(f"/api/projects/{project['id']}/papers", json={"title": "B"})
    blank_notes = client.post(f"/api/projects/{project['id']}/papers", json={"title": "C"}).json()[
        "paper"
    ]

    client.patch(
        f"/api/projects/{project['id']}/papers/{with_notes['id']}", json={"notes": "Interesting"}
    )
    client.patch(f"/api/projects/{project['id']}/papers/{blank_notes['id']}", json={"notes": "   "})

    body = client.get(f"/api/projects/{project['id']}/dashboard").json()
    assert body["with_notes_count"] == 1


def test_dashboard_reports_the_scales_the_averages_are_read_against(client, project):
    fields = client.get(f"/api/projects/{project['id']}/fields").json()
    adherence = next(f for f in fields if f["name"] == "Adherence")
    sufficient = next(o for o in adherence["options"] if o["value"] == "Sufficient")
    client.patch(
        f"/api/projects/{project['id']}/fields/{adherence['id']}/options/{sufficient['id']}",
        json={"weight": 2},
    )

    # An empty project has no best paper to compare against.
    empty = client.get(f"/api/projects/{project['id']}/dashboard").json()
    assert empty["max_rating"] == 5
    assert empty["max_score"] == 0

    low = client.post(f"/api/projects/{project['id']}/papers", json={"title": "Low"}).json()[
        "paper"
    ]
    high = client.post(f"/api/projects/{project['id']}/papers", json={"title": "High"}).json()[
        "paper"
    ]
    client.put(f"/api/projects/{project['id']}/papers/{low['id']}/rating", json={"rating": 1})
    client.put(f"/api/projects/{project['id']}/papers/{high['id']}/rating", json={"rating": 4})
    client.post(
        f"/api/projects/{project['id']}/papers/{high['id']}/tags/{sufficient['id']}",
    )

    body = client.get(f"/api/projects/{project['id']}/dashboard").json()
    assert body["max_rating"] == 5
    # High: rating 4 + a tag weighted 2. Low: rating 1, no tags.
    assert body["max_score"] == 6
    assert body["average_score"] == 3.5


def test_dashboard_by_group_summarises_each_file_on_one_score_scale(client, project):
    from tests.conftest import SAMPLE_CSV_PATH

    pid = project["id"]
    with SAMPLE_CSV_PATH.open("rb") as f:
        preview = client.post(
            f"/api/projects/{pid}/import/preview", files={"file": ("ml.csv", f, "text/csv")}
        ).json()
    client.post(
        f"/api/projects/{pid}/import/commit",
        json={
            "rows": preview["rows"],
            "actions": {r["row_index"]: "add" for r in preview["rows"]},
            "file_name": "ml.csv",
        },
    )
    single = client.post(f"/api/projects/{pid}/papers", json={"title": "Typed in"}).json()["paper"]
    client.put(f"/api/projects/{pid}/papers/{single['id']}/rating", json={"rating": 5})

    groups = client.get(f"/api/projects/{pid}/dashboard/groups").json()
    assert [(g["label"], g["stats"]["total_papers"]) for g in groups] == [
        ("ml.csv", 5),
        ("Added one by one", 1),
    ]
    file_stats, single_stats = groups[0]["stats"], groups[1]["stats"]
    assert single_stats["rated_count"] == 1 and file_stats["rated_count"] == 0
    assert [p["id"] for p in single_stats["top_papers"]] == [single["id"]]
    # The best score is the review's, in every group.
    assert file_stats["max_score"] == single_stats["max_score"] == 5
    # The whole-review dashboard is unchanged.
    whole = client.get(f"/api/projects/{pid}/dashboard").json()
    assert whole["total_papers"] == 6 and whole["max_score"] == 5
