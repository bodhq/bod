import pytest

from tests.api.factories.forms import create_version


@pytest.mark.postgres
def test_work_overview_only_lists_forms_for_the_recipient(api, clients):
    permissions = {"profile.self.read", "forms.read", "forms.respond"}
    pupil = clients("student", permissions)
    other = clients("student", permissions)
    _, version = create_version(api, pupil)
    for client, expected in ((pupil, [version["id"]]), (other, [])):
        response = client.get("/api/v1/notifications/work")
        assert response.status_code == 200, response.text
        providers = response.json()["providers"]
        forms = next(row for row in providers if row["provider"] == "forms")
        assert [row["source_id"] for row in forms["items"]] == expected
