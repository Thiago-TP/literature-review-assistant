def test_add_rename_delete_custom_field(client, project):
    create_resp = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"})
    assert create_resp.status_code == 201
    field = create_resp.json()
    assert field["is_protected"] is False

    rename_resp = client.patch(
        f"/api/projects/{project['id']}/fields/{field['id']}", json={"name": "Research Domain"}
    )
    assert rename_resp.status_code == 200
    assert rename_resp.json()["name"] == "Research Domain"

    delete_resp = client.delete(f"/api/projects/{project['id']}/fields/{field['id']}")
    assert delete_resp.status_code == 204

    fields_after = client.get(f"/api/projects/{project['id']}/fields").json()
    assert all(f["name"] != "Research Domain" for f in fields_after)


def test_duplicate_field_name_rejected(client, project):
    client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"})
    dup_resp = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"})
    assert dup_resp.status_code == 400


def test_add_rename_delete_unassigned_option(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()

    option_resp = client.post(
        f"/api/projects/{project['id']}/fields/{field['id']}/options", json={"value": "ML"}
    )
    assert option_resp.status_code == 201
    option = option_resp.json()
    assert option["children"] == []

    rename_resp = client.patch(
        f"/api/projects/{project['id']}/fields/{field['id']}/options/{option['id']}",
        json={"value": "Machine Learning"},
    )
    assert rename_resp.status_code == 200

    delete_resp = client.delete(
        f"/api/projects/{project['id']}/fields/{field['id']}/options/{option['id']}"
    )
    assert delete_resp.status_code == 204


def test_create_nested_subtopic_and_subsubtopic(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    fid = field["id"]

    topic = client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options", json={"value": "Machine Learning"}
    ).json()
    subtopic = client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options",
        json={"value": "Deep Learning", "parent_option_id": topic["id"]},
    ).json()
    assert subtopic["children"] == []
    subsubtopic = client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options",
        json={"value": "Transformers", "parent_option_id": subtopic["id"]},
    )
    assert subsubtopic.status_code == 201

    fields = client.get(f"/api/projects/{project['id']}/fields").json()
    domain = next(f for f in fields if f["id"] == fid)
    assert len(domain["options"]) == 1
    ml = domain["options"][0]
    assert ml["value"] == "Machine Learning"
    assert len(ml["children"]) == 1
    dl = ml["children"][0]
    assert dl["value"] == "Deep Learning"
    assert len(dl["children"]) == 1
    assert dl["children"][0]["value"] == "Transformers"


def test_same_value_allowed_under_different_parents(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    fid = field["id"]
    topic_a = client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options", json={"value": "Topic A"}
    ).json()
    topic_b = client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options", json={"value": "Topic B"}
    ).json()

    resp_a = client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options",
        json={"value": "Shared Name", "parent_option_id": topic_a["id"]},
    )
    resp_b = client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options",
        json={"value": "Shared Name", "parent_option_id": topic_b["id"]},
    )
    assert resp_a.status_code == 201
    assert resp_b.status_code == 201


def test_duplicate_value_rejected_under_same_parent(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    fid = field["id"]
    topic = client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options", json={"value": "Topic"}
    ).json()
    client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options",
        json={"value": "Sub", "parent_option_id": topic["id"]},
    )
    dup_resp = client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options",
        json={"value": "Sub", "parent_option_id": topic["id"]},
    )
    assert dup_resp.status_code == 400


def test_create_option_rejects_parent_from_different_field(client, project):
    field_a = client.post(f"/api/projects/{project['id']}/fields", json={"name": "A"}).json()
    field_b = client.post(f"/api/projects/{project['id']}/fields", json={"name": "B"}).json()
    topic = client.post(
        f"/api/projects/{project['id']}/fields/{field_a['id']}/options", json={"value": "Topic"}
    ).json()

    resp = client.post(
        f"/api/projects/{project['id']}/fields/{field_b['id']}/options",
        json={"value": "Sub", "parent_option_id": topic["id"]},
    )
    assert resp.status_code == 404


def test_cannot_delete_topic_when_subsubtopic_is_assigned(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    fid = field["id"]
    topic = client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options", json={"value": "Topic"}
    ).json()
    subtopic = client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options",
        json={"value": "Sub", "parent_option_id": topic["id"]},
    ).json()
    subsubtopic = client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options",
        json={"value": "SubSub", "parent_option_id": subtopic["id"]},
    ).json()

    paper = client.post(f"/api/projects/{project['id']}/papers", json={"title": "Paper"}).json()[
        "paper"
    ]
    client.patch(
        f"/api/projects/{project['id']}/papers/{paper['id']}",
        json={"tags": {fid: [subsubtopic["id"]]}},
    )

    delete_resp = client.delete(f"/api/projects/{project['id']}/fields/{fid}/options/{topic['id']}")
    assert delete_resp.status_code == 400
    assert paper["id"] in delete_resp.json()["detail"]["affected_paper_ids"]


def test_delete_topic_cascades_to_unassigned_subtopics(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    fid = field["id"]
    topic = client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options", json={"value": "Topic"}
    ).json()
    client.post(
        f"/api/projects/{project['id']}/fields/{fid}/options",
        json={"value": "Sub", "parent_option_id": topic["id"]},
    )

    delete_resp = client.delete(f"/api/projects/{project['id']}/fields/{fid}/options/{topic['id']}")
    assert delete_resp.status_code == 204

    fields = client.get(f"/api/projects/{project['id']}/fields").json()
    domain = next(f for f in fields if f["id"] == fid)
    assert domain["options"] == []


def test_option_defaults_to_zero_weight(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    option = client.post(
        f"/api/projects/{project['id']}/fields/{field['id']}/options", json={"value": "A"}
    ).json()
    assert option["weight"] == 0


def test_create_option_with_weight(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    option = client.post(
        f"/api/projects/{project['id']}/fields/{field['id']}/options",
        json={"value": "A", "weight": 2.5},
    ).json()
    assert option["weight"] == 2.5


def test_create_option_weight_above_cap_rejected(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    resp = client.post(
        f"/api/projects/{project['id']}/fields/{field['id']}/options",
        json={"value": "A", "weight": 5.5},
    )
    assert resp.status_code == 422


def test_create_option_weight_off_step_rejected(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    resp = client.post(
        f"/api/projects/{project['id']}/fields/{field['id']}/options",
        json={"value": "A", "weight": 2.3},
    )
    assert resp.status_code == 422


def test_create_option_weight_at_cap_accepted(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    resp = client.post(
        f"/api/projects/{project['id']}/fields/{field['id']}/options",
        json={"value": "A", "weight": 5},
    )
    assert resp.status_code == 201
    assert resp.json()["weight"] == 5


def test_reweight_option_above_cap_rejected(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    option = client.post(
        f"/api/projects/{project['id']}/fields/{field['id']}/options", json={"value": "A"}
    ).json()
    resp = client.patch(
        f"/api/projects/{project['id']}/fields/{field['id']}/options/{option['id']}",
        json={"weight": 10},
    )
    assert resp.status_code == 422


def test_reweight_option_without_changing_value(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    option = client.post(
        f"/api/projects/{project['id']}/fields/{field['id']}/options", json={"value": "A"}
    ).json()

    resp = client.patch(
        f"/api/projects/{project['id']}/fields/{field['id']}/options/{option['id']}",
        json={"weight": 4},
    )
    assert resp.status_code == 200
    assert resp.json()["value"] == "A"
    assert resp.json()["weight"] == 4


def test_protected_field_option_can_be_reweighted_but_not_renamed(client, project):
    fields = client.get(f"/api/projects/{project['id']}/fields").json()
    protected = next(f for f in fields if f["is_protected"])
    option = protected["options"][0]

    reweight_resp = client.patch(
        f"/api/projects/{project['id']}/fields/{protected['id']}/options/{option['id']}",
        json={"weight": 3},
    )
    assert reweight_resp.status_code == 200
    assert reweight_resp.json()["weight"] == 3

    rename_resp = client.patch(
        f"/api/projects/{project['id']}/fields/{protected['id']}/options/{option['id']}",
        json={"value": "Something Else"},
    )
    assert rename_resp.status_code == 400


def test_protected_field_can_be_described_but_not_renamed(client, project):
    """Saying what Adherence asks of a paper is the point of the review plan,
    so a description must get through the same guard that blocks a rename."""
    fields = client.get(f"/api/projects/{project['id']}/fields").json()
    protected = next(f for f in fields if f["is_protected"])

    describe_resp = client.patch(
        f"/api/projects/{project['id']}/fields/{protected['id']}",
        json={"description": "Does the paper actually address the research question?"},
    )
    assert describe_resp.status_code == 200
    assert describe_resp.json()["description"] == (
        "Does the paper actually address the research question?"
    )

    rename_resp = client.patch(
        f"/api/projects/{project['id']}/fields/{protected['id']}",
        json={"name": "Relevance"},
    )
    assert rename_resp.status_code == 400


def test_protected_option_can_be_described(client, project):
    fields = client.get(f"/api/projects/{project['id']}/fields").json()
    protected = next(f for f in fields if f["name"] == "Adherence")
    option = next(o for o in protected["options"] if o["value"] == "Sufficient")

    resp = client.patch(
        f"/api/projects/{project['id']}/fields/{protected['id']}/options/{option['id']}",
        json={"description": "Directly answers the question with its own data."},
    )
    assert resp.status_code == 200
    assert resp.json()["description"] == "Directly answers the question with its own data."


def test_description_survives_a_reweight(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    option = client.post(
        f"/api/projects/{project['id']}/fields/{field['id']}/options",
        json={"value": "Robotics"},
    ).json()

    client.patch(
        f"/api/projects/{project['id']}/fields/{field['id']}/options/{option['id']}",
        json={"description": "Anything with an actuator in the loop."},
    )
    resp = client.patch(
        f"/api/projects/{project['id']}/fields/{field['id']}/options/{option['id']}",
        json={"weight": 2.5},
    )
    assert resp.status_code == 200
    assert resp.json()["weight"] == 2.5
    assert resp.json()["description"] == "Anything with an actuator in the loop."


def test_blank_description_clears_it(client, project):
    field = client.post(f"/api/projects/{project['id']}/fields", json={"name": "Domain"}).json()
    client.patch(
        f"/api/projects/{project['id']}/fields/{field['id']}", json={"description": "something"}
    )
    resp = client.patch(
        f"/api/projects/{project['id']}/fields/{field['id']}", json={"description": "   "}
    )
    assert resp.json()["description"] is None


def _names(client, project_id):
    return [f["name"] for f in client.get(f"/api/projects/{project_id}/fields").json()]


def test_reorder_fields_puts_them_in_the_new_order(client, project):
    pid = project["id"]
    domain = client.post(f"/api/projects/{pid}/fields", json={"name": "Domain"}).json()
    fields = client.get(f"/api/projects/{pid}/fields").json()
    adherence, contribution = fields[0], fields[1]

    # Protected fields move too: position is only where a field is shown.
    resp = client.put(
        f"/api/projects/{pid}/fields/order",
        json={"field_ids": [domain["id"], contribution["id"], adherence["id"]]},
    )
    assert resp.status_code == 200
    assert [f["name"] for f in resp.json()] == ["Domain", "Contribution Type", "Adherence"]
    assert [f["position"] for f in resp.json()] == [0, 1, 2]
    assert _names(client, pid) == ["Domain", "Contribution Type", "Adherence"]
    # The review plan lists the fields in the same order.
    plan = client.get(f"/api/projects/{pid}/plan").json()
    assert [f["name"] for f in plan["fields"]] == ["Domain", "Contribution Type", "Adherence"]

    # A field added afterwards goes at the end.
    client.post(f"/api/projects/{pid}/fields", json={"name": "Dataset"})
    assert _names(client, pid)[-1] == "Dataset"


def test_reorder_fields_rejects_anything_but_every_field_once(client, project):
    pid = project["id"]
    client.post(f"/api/projects/{pid}/fields", json={"name": "Domain"})
    ids = [f["id"] for f in client.get(f"/api/projects/{pid}/fields").json()]
    other = client.post("/api/projects", json={"name": "Other"}).json()
    foreign = client.get(f"/api/projects/{other['id']}/fields").json()[0]["id"]

    for bad in (
        ids[:-1],  # one missing
        [*ids, foreign],  # one from another review
        [ids[0], ids[0], ids[1]],  # one twice, one missing
        [*ids, ids[0]],  # one twice
    ):
        resp = client.put(f"/api/projects/{pid}/fields/order", json={"field_ids": bad})
        assert resp.status_code == 400, bad
    assert _names(client, pid) == ["Adherence", "Contribution Type", "Domain"]


def test_reorder_topics_of_a_field(client, project):
    pid = project["id"]
    field = client.post(f"/api/projects/{pid}/fields", json={"name": "Domain"}).json()
    base = f"/api/projects/{pid}/fields/{field['id']}/options"
    ids = {v: client.post(base, json={"value": v}).json()["id"] for v in ("ML", "NLP", "N/A")}

    # The issue's example: "Not applicable" first, without having to create it first.
    resp = client.put(f"{base}/order", json={"option_ids": [ids["N/A"], ids["ML"], ids["NLP"]]})
    assert resp.status_code == 200
    assert [o["value"] for o in resp.json()["options"]] == ["N/A", "ML", "NLP"]
    fields = client.get(f"/api/projects/{pid}/fields").json()
    listed = next(f for f in fields if f["id"] == field["id"])
    assert [o["value"] for o in listed["options"]] == ["N/A", "ML", "NLP"]


def test_reorder_subtopics_of_one_tag_only(client, project):
    pid = project["id"]
    field = client.post(f"/api/projects/{pid}/fields", json={"name": "Domain"}).json()
    base = f"/api/projects/{pid}/fields/{field['id']}/options"
    ml = client.post(base, json={"value": "ML"}).json()
    nlp = client.post(base, json={"value": "NLP"}).json()
    sub = {
        v: client.post(base, json={"value": v, "parent_option_id": ml["id"]}).json()["id"]
        for v in ("Trees", "Nets", "SVMs")
    }

    resp = client.put(
        f"{base}/order",
        json={"parent_option_id": ml["id"], "option_ids": [sub["SVMs"], sub["Trees"], sub["Nets"]]},
    )
    assert resp.status_code == 200
    topics = resp.json()["options"]
    assert [o["value"] for o in topics] == ["ML", "NLP"]  # the level above is untouched
    assert [o["value"] for o in topics[0]["children"]] == ["SVMs", "Trees", "Nets"]

    # A topic is not a subtopic of ML, so it cannot be ordered among them...
    mixed = client.put(
        f"{base}/order",
        json={"parent_option_id": ml["id"], "option_ids": [sub["SVMs"], sub["Trees"], nlp["id"]]},
    )
    assert mixed.status_code == 400
    # ...nor can subtopics be ordered among the topics.
    mixed = client.put(f"{base}/order", json={"option_ids": [ml["id"], nlp["id"], sub["Nets"]]})
    assert mixed.status_code == 400


def test_reorder_options_rejects_a_parent_from_another_field(client, project):
    pid = project["id"]
    a = client.post(f"/api/projects/{pid}/fields", json={"name": "A"}).json()
    b = client.post(f"/api/projects/{pid}/fields", json={"name": "B"}).json()
    topic_in_a = client.post(
        f"/api/projects/{pid}/fields/{a['id']}/options", json={"value": "X"}
    ).json()

    resp = client.put(
        f"/api/projects/{pid}/fields/{b['id']}/options/order",
        json={"parent_option_id": topic_in_a["id"], "option_ids": []},
    )
    assert resp.status_code == 404


def test_protected_field_tags_can_be_reordered(client, project):
    pid = project["id"]
    adherence = next(
        f for f in client.get(f"/api/projects/{pid}/fields").json() if f["name"] == "Adherence"
    )
    level = {o["value"]: o["id"] for o in adherence["options"]}

    resp = client.put(
        f"/api/projects/{pid}/fields/{adherence['id']}/options/order",
        json={"option_ids": [level["Sufficient"], level["Partial"], level["Insufficient"]]},
    )
    assert resp.status_code == 200
    assert [o["value"] for o in resp.json()["options"]] == ["Sufficient", "Partial", "Insufficient"]


def _tree(client, project_id, field_id):
    """The field's tags as nested (value, children) pairs, in order."""

    def walk(options):
        return [(o["value"], walk(o["children"])) for o in options]

    fields = client.get(f"/api/projects/{project_id}/fields").json()
    return walk(next(f for f in fields if f["id"] == field_id)["options"])


def _domain_with_topics(client, project_id, *values):
    field = client.post(f"/api/projects/{project_id}/fields", json={"name": "Domain"}).json()
    base = f"/api/projects/{project_id}/fields/{field['id']}/options"
    ids = {v: client.post(base, json={"value": v}).json()["id"] for v in values}
    return field["id"], base, ids


def test_move_topic_under_another_topic_with_its_subtree(client, project):
    pid = project["id"]
    fid, base, ids = _domain_with_topics(client, pid, "ML", "Deep Learning", "NLP")
    cnn = client.post(base, json={"value": "CNNs", "parent_option_id": ids["Deep Learning"]}).json()
    paper = client.post(f"/api/projects/{pid}/papers", json={"title": "P"}).json()["paper"]
    client.post(f"/api/projects/{pid}/papers/{paper['id']}/tags/{cnn['id']}")

    resp = client.put(f"{base}/{ids['Deep Learning']}/parent", json={"parent_option_id": ids["ML"]})
    assert resp.status_code == 200
    assert _tree(client, pid, fid) == [
        ("ML", [("Deep Learning", [("CNNs", [])])]),
        ("NLP", []),
    ]
    # The paper keeps its tag, now one level deeper, and still counts the field as filled.
    detail = client.get(f"/api/projects/{pid}/papers/{paper['id']}").json()
    assert detail["tags"][str(fid)] == [cnn["id"]]
    listed = client.get(f"/api/projects/{pid}/papers").json()[0]
    assert listed["filled_field_count"] == 1
    # Paths elsewhere follow the new place.
    dashboard = client.get(f"/api/projects/{pid}/dashboard").json()
    entry = next(e for e in dashboard["tag_distribution"] if e["option_id"] == cnn["id"])
    assert entry["option_path"] == "ML > Deep Learning > CNNs"


def test_move_subtopic_to_the_top_level_goes_last(client, project):
    pid = project["id"]
    fid, base, ids = _domain_with_topics(client, pid, "ML", "NLP")
    sub = client.post(base, json={"value": "Transformers", "parent_option_id": ids["ML"]}).json()

    resp = client.put(f"{base}/{sub['id']}/parent", json={"parent_option_id": None})
    assert resp.status_code == 200
    assert _tree(client, pid, fid) == [("ML", []), ("NLP", []), ("Transformers", [])]
    # And back under NLP this time, last among NLP's subtopics.
    client.post(base, json={"value": "Parsing", "parent_option_id": ids["NLP"]})
    client.put(f"{base}/{sub['id']}/parent", json={"parent_option_id": ids["NLP"]})
    assert _tree(client, pid, fid) == [("ML", []), ("NLP", [("Parsing", []), ("Transformers", [])])]


def test_moving_to_where_it_already_is_changes_nothing(client, project):
    pid = project["id"]
    fid, base, ids = _domain_with_topics(client, pid, "ML", "NLP")
    before = _tree(client, pid, fid)
    resp = client.put(f"{base}/{ids['ML']}/parent", json={"parent_option_id": None})
    assert resp.status_code == 200
    assert _tree(client, pid, fid) == before


def test_cannot_move_a_tag_under_itself_or_its_own_subtopics(client, project):
    pid = project["id"]
    fid, base, ids = _domain_with_topics(client, pid, "ML")
    sub = client.post(base, json={"value": "DL", "parent_option_id": ids["ML"]}).json()
    subsub = client.post(base, json={"value": "CNNs", "parent_option_id": sub["id"]}).json()
    before = _tree(client, pid, fid)

    for target in (ids["ML"], sub["id"], subsub["id"]):
        resp = client.put(f"{base}/{ids['ML']}/parent", json={"parent_option_id": target})
        assert resp.status_code == 400, target
    assert _tree(client, pid, fid) == before


def test_cannot_move_a_tag_next_to_one_with_the_same_name(client, project):
    pid = project["id"]
    fid, base, ids = _domain_with_topics(client, pid, "ML", "Other")
    twin = client.post(base, json={"value": "Other", "parent_option_id": ids["ML"]}).json()

    resp = client.put(f"{base}/{twin['id']}/parent", json={"parent_option_id": None})
    assert resp.status_code == 400
    assert _tree(client, pid, fid) == [("ML", [("Other", [])]), ("Other", [])]


def test_cannot_move_under_a_tag_of_another_field(client, project):
    pid = project["id"]
    _, base, ids = _domain_with_topics(client, pid, "ML")
    other = client.post(f"/api/projects/{pid}/fields", json={"name": "Venue"}).json()
    elsewhere = client.post(
        f"/api/projects/{pid}/fields/{other['id']}/options", json={"value": "Journal"}
    ).json()

    resp = client.put(f"{base}/{ids['ML']}/parent", json={"parent_option_id": elsewhere["id"]})
    assert resp.status_code == 404


def test_tags_in_protected_fields_cannot_change_level(client, project):
    pid = project["id"]
    adherence = next(
        f for f in client.get(f"/api/projects/{pid}/fields").json() if f["name"] == "Adherence"
    )
    level = {o["value"]: o["id"] for o in adherence["options"]}

    resp = client.put(
        f"/api/projects/{pid}/fields/{adherence['id']}/options/{level['Partial']}/parent",
        json={"parent_option_id": level["Sufficient"]},
    )
    assert resp.status_code == 400
    assert [o["value"] for o in client.get(f"/api/projects/{pid}/fields").json()[0]["options"]] == [
        "Insufficient",
        "Partial",
        "Sufficient",
    ]
