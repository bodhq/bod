from uuid import uuid4

import pytest
from bod_core.config import settings
from cryptography.fernet import Fernet
from pydantic import SecretStr

from tests.api.support.http import post

_REGISTRY_PROFILE = "registry/report-profiles/cz_ss_026"


@pytest.fixture
def clerk(clients, monkeypatch):
    monkeypatch.setattr(
        settings, "credential_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    return clients(
        "record_clerk",
        {"school.manage", "people.manage", "accounts.issue", "accounts.roles.assign"},
    )


def _registry_command(**values):
    return {"command_id": str(uuid4()), **values}


@pytest.fixture
def registry(clients, monkeypatch):
    monkeypatch.setattr(
        settings, "credential_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    clerk = clients("registry_clerk", {"registry.manage"})
    expert = clients("registry_expert", {"registry.profile.approve"})
    organization = post(
        clerk,
        "registry/organizations",
        _registry_command(
            name="Testovací organizace",
            red_izo="987654321",
            founder="Testovací zřizovatel",
        ),
    )
    institution = post(
        clerk,
        "registry/institutions",
        _registry_command(
            organization_id=organization["id"],
            name="Testovací střední škola",
            izo="123456789",
            kind="ss",
            activity_codes=["M8"],
        ),
    )
    grant = clerk.post(
        "/api/v1/registry/report-profiles/institutions/"
        + institution["id"]
        + "/experts",
        json=_registry_command(
            user_id=str(expert.actor_id), active=True, expected_version=0
        ),
    )
    assert grant.status_code == 200, grant.text
    student = post(
        clerk,
        "registry/students",
        _registry_command(first_name="Testovací", last_name="Žák"),
    )
    post(
        clerk,
        "registry/study-events",
        _registry_command(
            student_id=student["id"],
            institution_id=institution["id"],
            event_type="started",
            effective_on="2026-09-01",
            field_code="7941K401",
            form_code="10",
            source_reference="synthetic-test",
        ),
    )
    profile = clerk.get("/api/v1/registry/report-profiles").json()[0]
    codes = post(
        clerk,
        _REGISTRY_PROFILE + "/code-lists/import",
        _registry_command(expected_bundle_revision=profile["code_bundle_revision"]),
    )
    collection = post(
        clerk,
        "registry/collections",
        _registry_command(
            institution_id=institution["id"],
            collection_code="M8",
            reference_date="2026-09-30",
            profile_id=profile["id"],
            school_part="01",
            contact_name="Testovací správce",
            contact_email="matrika@example.com",
            contact_phone="000000000",
            code_list_version_ids=[row["id"] for row in codes],
        ),
    )
    return {
        "clerk": clerk,
        "expert": expert,
        "student": student,
        "profile": profile,
        "institution": institution,
        "codes": codes,
        "collection": collection,
    }
