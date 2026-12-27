"""precteni prav pri kazdem dotazu ve stejne relaci."""

import json
import time
from uuid import uuid4

from bod_core.access.models import RolePermission
from bod_core.config import settings
from bod_core.modules import core_version
from fastapi.testclient import TestClient
from server.main import app
from sqlmodel import Session


def test_community_view_is_bound_to_school_plan_account_and_role(
    tmp_path, monkeypatch, api, teacher, clients, engine
):
    path = "/api/v1/system/community"
    with TestClient(app) as guest:
        assert guest.get(path).status_code == 401
    assert api.get(path).json() == []
    view = tmp_path / "current.json"
    grants = tmp_path / "visibility.json"
    monkeypatch.setattr(settings, "community_view_file", view)
    monkeypatch.setattr(settings, "community_visibility_file", grants)
    binding = {"format": 1, "school": "a" * 64, "plan": "b" * 64}
    module = {"id": "library", "version": "0.1.0", "title": "Knihovna"}
    now = int(time.time())
    source = dict(binding, checked=now, core=core_version, modules=[module])
    view.write_text(json.dumps(source))
    grant = {
        "user": str(api.actor_id),
        "role": "school_manager",
        "permission": "timetable.read",
        "module": "library",
    }

    def permit(**changes):
        grants.write_text(json.dumps(dict(binding, grants=[{**grant, **changes}])))

    permit()
    response = api.get(path)
    assert response.json() == [module], response.text
    assert "no-store" in response.headers["cache-control"]
    assert clients("school_manager").get(path).json() == []
    permit(user=str(teacher.actor_id), role="teacher")
    assert teacher.get(path).json() == []
    for changes in (
        {"user": str(uuid4())},
        {"role": "admin"},
        {"permission": "unknown.read"},
        {"module": "other"},
    ):
        permit(**changes)
        assert api.get(path).json() == []
    permit()
    for changes in (
        {"modules": [{**module, "title": "Knihovna\n"}]},
        {"modules": [{**module, "title": "Kni\u200bhovna"}]},
        {"school": "f" * 64},
        {"plan": "c" * 64},
        {"checked": now - 86401},
        {"checked": now + 300},
        {"core": "0.0.0"},
    ):
        view.write_text(json.dumps({**source, **changes}))
        assert api.get(path).json() == []
    view.write_text(json.dumps(source))
    assert api.get(path).json() == [module]
    grants.write_text("{}")
    assert api.get(path).json() == []
    permit()
    view.unlink()
    assert api.get(path).json() == []
    view.write_bytes(b" " * 1048577)
    assert api.get(path).json() == []
    view.write_text(json.dumps(source))
    assert api.get(path).json() == [module]
    with Session(engine) as db:
        item = db.get(RolePermission, ("school_manager", "school.manage"))
        assert item is not None
        db.delete(item)
        db.commit()
    assert api.get(path).json() == []
