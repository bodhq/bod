import json
from uuid import UUID

import pytest
from bod_core.auth.models import IdentityToken
from bod_core.config import settings
from bod_core.security import DUMMY_PASSWORD_HASH
from bod_core.users.models import User, utcnow
from server.scripts import transition_impact
from sqlmodel import Session

from tests.api.factories.registry import command
from tests.api.support.http import post


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_transition_inventory_excludes_replaced_events_and_stale_invites(
    api,
    registry,
    engine,
    monkeypatch,
    capsys,
):
    clerk = registry["clerk"]
    scope = dict(
        student_id=registry["student"]["id"],
        institution_id=registry["institution"]["id"],
    )
    path = "/api/v1/registry/study-events"
    before = clerk.get(path, params=scope).json()
    with Session(engine) as db:
        initial = transition_impact.study_events(db)
        assert initial["events_to_review"] == initial["current_events"] == 1
        assert initial["by_issue"] == {"reason_code_missing": 1}
        assert initial["by_event_type"] == {"started": 1}
    assert clerk.get(path, params=scope).json() == before
    post(
        clerk,
        "registry/study-events",
        command(
            **scope,
            event_type="started",
            effective_on="2026-09-01",
            field_code="7941K401",
            form_code="10",
            reason_code="A",
            corrects_event_id=before[0]["id"],
            expected_corrected_revision=before[0]["revision"],
            correction_reason="Důvod",
        ),
    )
    with Session(engine) as db:
        db.add(User(username="temporary-login", hashed_password=DUMMY_PASSWORD_HASH))
        db.commit()
    person = post(api, "people", command(first_name="Private", last_name="Example"))
    choice = dict(
        people=[
            dict(
                person_id=person["id"], username="pending-user", role_codes=["student"]
            )
        ]
    )
    url = "/api/v1/accounts/issue"
    preview = api.post(url + "-preview", json=choice).json()
    result = api.post(
        url, json=command(**choice, expected_revision=preview["revision"])
    )
    assert result.status_code == 200
    invitation = result.json()["people"][0]["invitation_id"]
    with Session(engine) as db:
        report = transition_impact.accounts(db)
        assert report["active_temporary_passwords"] == 1
        assert report["activation_pending"] == 1 and report["pending_to_review"] == 0
        assert report["encryption_key_configured"]
        token = db.get(IdentityToken, UUID(invitation))
        token.revoked_at = utcnow()
        db.commit()
    monkeypatch.setattr(settings, "credential_encryption_key", None)
    with Session(engine) as db:
        final = transition_impact.study_events(db)
        assert final["current_events"] == 1 and final["events_to_review"] == 0
        assert final["by_issue"] == {}
        report = transition_impact.accounts(db)
        assert report["pending_to_review"] == 1
        assert not report["encryption_key_configured"]
        assert not db.new and not db.dirty
    if engine.dialect.name == "postgresql":
        monkeypatch.setattr(transition_impact, "engine", engine)
        assert transition_impact.main() == 0
        out = capsys.readouterr().out
        assert json.loads(out) == {"access": report, "study_events": final}
        assert all(
            item not in out
            for item in (person["id"], invitation, "pending-user", "Private")
        )
