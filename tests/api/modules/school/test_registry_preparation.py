from uuid import uuid4


def create(api, path, **values):
    response = api.post(path, json={"command_id": str(uuid4()), **values})
    assert response.status_code == 201, response.text
    return response.json()


def test_registry_profiles_and_collection_validation(api, student):
    base = "/api/v1/registry"
    org_payload = {"name": "Škola", "red_izo": "123456789", "founder": "Obec"}
    assert (
        student.post(
            base + "/organizations", json={"command_id": str(uuid4()), **org_payload}
        ).status_code
        == 403
    )
    org = create(api, base + "/organizations", **org_payload)
    assert org["verification_status"] == "unverified"
    organization_url = f"{base}/organizations/{org['id']}"
    update = {
        "command_id": str(uuid4()),
        "expected_revision": org["revision"],
        "name": "Školská organizace",
        "red_izo": org["red_izo"],
        "founder": org["founder"],
        "reason": "Oprava názvu",
    }
    updated = api.patch(organization_url, json=update)
    assert updated.status_code == 200, updated.text
    assert api.patch(organization_url, json=update).json() == updated.json()
    assert (
        api.patch(
            organization_url, json=update | {"command_id": str(uuid4())}
        ).status_code
        == 409
    )
    institution_payload = {
        "organization_id": org["id"],
        "name": "Střední škola",
        "izo": "987654321",
        "kind": "secondary",
        "activity_codes": ["school"],
    }
    institution = create(api, base + "/institutions", **institution_payload)
    assert institution["verification_status"] == "unverified"
    invalid = api.post(
        base + "/institutions",
        json={
            "command_id": str(uuid4()),
            **institution_payload,
            "izo": "987654322",
            "activity_codes": ["school", "school"],
        },
    )
    assert invalid.status_code == 422
    code = create(
        api,
        base + "/code-lists",
        code_list="fields",
        version_label="2027",
        source_reference="Pracovní zdroj",
        valid_from="2027-01-01",
        valid_to="2028-01-01",
        entries=[{"code": "IT", "label": "Informatika"}],
    )
    assert code["verified_official"] is False
    collection = create(
        api,
        base + "/collections",
        institution_id=institution["id"],
        collection_code="autumn",
        reference_date="2027-09-30",
        code_list_version_ids=[code["id"]],
    )
    assert collection["export_available"] is False
    validation = api.get(f"{base}/collections/{collection['id']}/validation")
    assert validation.status_code == 200
    assert {issue["code"] for issue in validation.json()["issues"]} == {
        "code_lists_unverified",
        "student_data_not_checked",
        "export_format_unavailable",
    }
    assert (
        student.get(f"{base}/collections/{collection['id']}/validation").status_code
        == 403
    )
    wrong_date = api.post(
        base + "/collections",
        json={
            "command_id": str(uuid4()),
            "institution_id": institution["id"],
            "collection_code": "winter",
            "reference_date": "2029-01-01",
            "code_list_version_ids": [code["id"]],
        },
    )
    assert wrong_date.status_code == 422


def test_registry_student_name_link_and_study_event_correction(api, student, teacher):
    base = "/api/v1/registry"
    org = create(
        api,
        base + "/organizations",
        name="Škola",
        red_izo="123456789",
        founder="Obec",
    )
    institution = create(
        api,
        base + "/institutions",
        organization_id=org["id"],
        name="Střední škola",
        izo="987654321",
        kind="secondary",
    )
    record = create(api, base + "/students", first_name=" Anna ", last_name=" Nová ")
    assert record["first_name"] == "Anna"
    assert record["account_name_status"] == "unlinked"
    link_url = f"{base}/students/{record['id']}/account"
    request = {
        "command_id": str(uuid4()),
        "expected_revision": record["revision"],
        "linked_user_id": str(teacher.actor_id),
        "reason": "Párování",
    }
    assert api.post(link_url, json=request).status_code == 422
    assert student.get(base + "/students").status_code == 403
    linked = api.post(
        link_url,
        json=request
        | {
            "command_id": str(uuid4()),
            "linked_user_id": str(student.actor_id),
            "same_person_confirmed": True,
        },
    )
    assert linked.status_code == 200, linked.text
    assert linked.json()["account_name_status"] == "incomplete"
    corrected = api.patch(
        f"{base}/students/{record['id']}",
        json={
            "command_id": str(uuid4()),
            "expected_revision": linked.json()["revision"],
            "first_name": "Anna Marie",
            "last_name": "Nová",
            "reason": "Oprava údajů",
        },
    )
    assert corrected.status_code == 200, corrected.text
    assert corrected.json()["linked_user_id"] == str(student.actor_id)
    assert student.get(base + "/students").status_code == 401
    event_url = base + "/study-events"
    event_payload = {
        "student_id": record["id"],
        "institution_id": institution["id"],
        "event_type": "started",
        "effective_on": "2026-09-01",
        "source_reference": "Rozhodnutí",
    }
    original = create(api, event_url, **event_payload)
    correction = event_payload | {
        "corrects_event_id": original["id"],
        "expected_corrected_revision": original["revision"],
        "correction_reason": "Opravené datum",
        "effective_on": "2026-09-02",
    }
    changed = create(api, event_url, **correction)
    assert changed["corrects_event_id"] == original["id"]
    duplicate = api.post(event_url, json={"command_id": str(uuid4()), **correction})
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["reason"] == "stale_revision"
    current = api.get(event_url, params={"student_id": record["id"]})
    assert [row["id"] for row in current.json()] == [changed["id"]]
    events = api.get(
        event_url, params={"student_id": record["id"], "include_superseded": True}
    )
    assert events.status_code == 200, events.text
    assert len(events.json()) == 2
    assert next(row for row in events.json() if row["id"] == original["id"])[
        "superseded"
    ]
