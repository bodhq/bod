import json
from pathlib import Path
from uuid import uuid4

from tests.api.support.http import post

FIXTURE = Path(__file__).parents[1] / "fixtures" / "registry_ss026"
PROFILE = "registry/report-profiles/cz_ss_026"


def command(**values):
    return {"command_id": str(uuid4()), **values}


def attributes(**changes):
    return json.loads((FIXTURE / "input.json").read_text())["attributes"] | changes


def record(registry, **changes):
    return post(
        registry["clerk"], PROFILE + "/records", record_command(registry, **changes)
    )


def record_command(registry, **changes):
    return (
        command(
            student_id=registry["student"]["id"],
            institution_id=registry["institution"]["id"],
            school_part="01",
            effective_from="2026-09-01",
            attributes=attributes(),
            source_reference="synthetic-test",
        )
        | changes
    )


def confirm(registry, *, applicable=True):
    common = {
        "institution_id": registry["institution"]["id"],
        "expected_profile_revision": registry["profile"]["revision"],
        "evidence_reference": "synthetic-test-attestation",
    }
    post(
        registry["clerk"],
        PROFILE + "/confirmations",
        command(
            **common,
            role="school",
            primary_file_only_applicable=applicable,
            supplementary_files={
                "ssa_026": dict(required=not applicable, reason="synthetic A"),
                "po_026": dict(required=False, reason="synthetic B"),
            },
        ),
    )
    return post(
        registry["expert"], PROFILE + "/confirmations", command(**common, role="expert")
    )


def preview(registry):
    response = registry["clerk"].post(
        "/api/v1/registry/collections/"
        + registry["collection"]["id"]
        + "/snapshot-preview"
    )
    assert response.status_code == 200, response.text
    return response.json()


def snapshot(registry, request=None):
    if request is None:
        request = command(expected_source_revision=preview(registry)["source_revision"])
    return post(
        registry["clerk"],
        "registry/collections/" + registry["collection"]["id"] + "/snapshots",
        request,
    )


def export(registry, saved):
    return registry["clerk"].get(
        "/api/v1/registry/collections/"
        + registry["collection"]["id"]
        + "/snapshots/"
        + saved["id"]
        + "/export"
    )
