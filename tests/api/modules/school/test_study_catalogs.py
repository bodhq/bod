import pytest

from tests.api.support.http import post


def enrollment(api, student):
    year = post(
        api,
        "school/school-years",
        {"name": "2026/2027", "starts_on": "2026-09-01", "ends_on": "2027-07-01"},
    )
    cls = post(api, "school/classes", {"school_year_id": year["id"], "name": "1.A"})
    payload = {
        "student_id": str(student.actor_id),
        "class_id": cls["id"],
        "valid_from": "2026-09-01",
    }
    return year, cls, payload


@pytest.mark.parametrize("catalogs", ["none", "field", "specialization", "both"])
def test_enrollment_allows_independent_optional_catalogs(api, student, catalogs):
    _, _, payload = enrollment(api, student)
    if catalogs in {"field", "both"}:
        field = post(api, "school/study-fields", {"code": "IT", "name": "Informatika"})
        payload["study_field_id"] = field["id"]
    if catalogs in {"specialization", "both"}:
        specialization = post(
            api,
            "school/specializations",
            {
                "code": "WEB",
                "name": "Webové aplikace",
                "study_field_id": payload.get("study_field_id"),
            },
        )
        payload["specialization_id"] = specialization["id"]
    result = post(api, "school/class-enrollments", payload)
    assert result["study_field_id"] == payload.get("study_field_id")
    assert result["specialization_id"] == payload.get("specialization_id")
    path = "/api/v1/school/class-enrollments/" + result["id"]
    response = api.patch(path, json={"study_field_id": None, "specialization_id": None})
    assert response.status_code == 200, response.text
    assert response.json()["study_field_id"] is None
    assert response.json()["specialization_id"] is None


def test_enrollment_and_catalog_edits_cannot_mismatch_field_and_specialization(
    api, student
):
    _, _, payload = enrollment(api, student)
    fields = [
        post(api, "school/study-fields", {"code": code, "name": code})
        for code in ("IT", "ELE")
    ]
    specialization = post(
        api,
        "school/specializations",
        {"code": "WEB", "name": "Web", "study_field_id": fields[0]["id"]},
    )
    payload["specialization_id"] = specialization["id"]
    for field_id in (None, fields[1]["id"]):
        response = api.post(
            "/api/v1/school/class-enrollments",
            json=payload | {"study_field_id": field_id},
        )
        assert response.status_code == 422, response.text
    payload["study_field_id"] = fields[0]["id"]
    post(api, "school/class-enrollments", payload)
    path = "/api/v1/school/specializations/" + specialization["id"]
    assert api.patch(path, json={"study_field_id": fields[1]["id"]}).status_code == 422
    assert api.get(path).json()["study_field_id"] == fields[0]["id"]
    assert (
        api.delete("/api/v1/school/study-fields/" + fields[0]["id"]).status_code == 409
    )


@pytest.mark.parametrize(
    "key,catalog",
    [("study_field_id", "study-fields"), ("specialization_id", "specializations")],
)
def test_new_enrollments_reject_inactive_catalog_entries(api, student, key, catalog):
    _, _, payload = enrollment(api, student)
    entry = post(
        api, "school/" + catalog, {"code": "OLD", "name": "Old", "is_active": False}
    )
    response = api.post(
        "/api/v1/school/class-enrollments", json=payload | {key: entry["id"]}
    )
    assert response.status_code == 422, response.text
    assert api.get("/api/v1/school/class-enrollments").json() == []


@pytest.mark.parametrize(
    "method,catalog,rules,key",
    [
        ("study_field", "study-fields", "group-study-field-rules", "study_field_id"),
        (
            "specialization",
            "specializations",
            "group-specialization-rules",
            "specialization_id",
        ),
    ],
)
def test_catalog_group_generation_uses_the_selected_catalog(
    api, student, method, catalog, rules, key
):
    year, cls, payload = enrollment(api, student)
    entry = post(api, "school/" + catalog, {"code": "IT", "name": "IT"})
    post(api, "school/class-enrollments", payload | {key: entry["id"]})
    division = post(
        api,
        "school/group-divisions",
        {
            "class_id": cls["id"],
            "name": "Dělení",
            "method": method,
            "effective_from": "2026-09-01",
        },
    )
    groups = [
        post(
            api,
            "school/teaching-groups",
            {
                "school_year_id": year["id"],
                "name": f"Skupina {index}",
                "membership_mode": "explicit",
                "division_id": division["id"],
                "position": index,
            },
        )
        for index in (1, 2)
    ]
    post(api, "school/" + rules, {"group_id": groups[0]["id"], key: entry["id"]})
    duplicate = api.post(
        "/api/v1/school/" + rules, json={"group_id": groups[1]["id"], key: entry["id"]}
    )
    assert duplicate.status_code == 409, duplicate.text
    response = api.post(
        f"/api/v1/school/group-divisions/{division['id']}/generate",
        json={"effective_from": "2026-09-01"},
    )
    assert response.status_code == 200, response.text
    assert [(row["student_id"], row["group_id"]) for row in response.json()] == [
        (str(student.actor_id), groups[0]["id"])
    ]


def test_catalog_deactivation_preserves_existing_enrollment(api, student):
    _, _, payload = enrollment(api, student)
    field = post(api, "school/study-fields", {"code": "IT", "name": "Informatika"})
    specialization = post(
        api,
        "school/specializations",
        {"code": "WEB", "name": "Web", "study_field_id": field["id"]},
    )
    row = post(
        api,
        "school/class-enrollments",
        payload
        | {"study_field_id": field["id"], "specialization_id": specialization["id"]},
    )
    for catalog, item in (("study-fields", field), ("specializations", specialization)):
        response = api.patch(
            f"/api/v1/school/{catalog}/{item['id']}", json={"is_active": False}
        )
        assert response.status_code == 200, response.text
    path = "/api/v1/school/class-enrollments/" + row["id"]
    assert api.get(path).json() == row
    response = api.patch(path, json={"valid_to": "2027-06-30"})
    assert response.status_code == 200, response.text
    assert response.json()["study_field_id"] == field["id"]
    assert response.json()["specialization_id"] == specialization["id"]
