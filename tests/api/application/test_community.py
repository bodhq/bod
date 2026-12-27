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
        {"modules": [{**module, "publisher": "other", "official": True}]},
        {"modules": [{**module, "official": True}]},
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


def test_form_requires_explicit_grant_and_current_plan(tmp_path, monkeypatch, api):
    import socket
    import tempfile
    from concurrent.futures import ThreadPoolExecutor
    from pathlib import Path

    path = "/api/v1/system/community"
    view = tmp_path / "current.json"
    grants = tmp_path / "visibility.json"
    monkeypatch.setattr(settings, "community_view_file", view)
    monkeypatch.setattr(settings, "community_visibility_file", grants)
    binding = {"format": 1, "school": "a" * 64, "plan": "b" * 64}
    module = {"id": "library", "version": "0.1.0", "title": "Knihovna"}
    view.write_text(
        json.dumps(
            dict(binding, checked=int(time.time()), core=core_version, modules=[module])
        )
    )
    grant = {
        "user": str(api.actor_id),
        "role": "school_manager",
        "permission": "school.manage",
        "module": "library",
    }

    def permit(run):
        grants.write_text(json.dumps(dict(binding, grants=[dict(grant, run_form=run)])))

    def post(**changes):
        request = {
            "module": "library",
            "version": "0.1.0",
            "plan": binding["plan"],
            **changes,
        }
        return api.post(path + "/form", json=request)

    permit(True)
    assert post().status_code == 403
    with tempfile.TemporaryDirectory() as work, socket.socket(socket.AF_UNIX) as server:
        monkeypatch.setattr(settings, "community_worker_directory", Path(work))
        server.bind(str(Path(work) / "library.sock"))
        server.listen(1)
        server.settimeout(8)
        permit(False)
        assert api.get(path).json() == [module]
        assert post().status_code == 403
        permit(True)
        assert api.get(path).json() == [dict(module, form_plan=binding["plan"])]
        assert post(plan="0" * 64).status_code == 403
        assert post(version="1.0.0").status_code == 403

        def respond(revoke):
            connection, _ = server.accept()
            with connection:
                packet = json.loads(connection.recv(4096))
                if revoke:
                    permit(False)
                connection.sendall(b'{"outputs":{"count":"Count"},"data":{"count":2}}')
                return packet

        with ThreadPoolExecutor(max_workers=1) as pool:
            for revoke in (False, True):
                reply = pool.submit(respond, revoke)
                response = post(values={"fields": "a b"})
                assert response.status_code == (403 if revoke else 200), response.text
                assert reply.result() == {
                    "selection": "library@0.1.0",
                    "school": binding["school"],
                    "plan": binding["plan"],
                    "values": {"fields": "a b"},
                }
