from uuid import uuid4

import pytest
from bod_core.config import settings
from cryptography.fernet import Fernet
from pydantic import SecretStr

from tests.api.support.http import post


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
    expert = clients("registry_expert", {"profile.self.read"})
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
            activity_codes=["SS"],
        ),
    )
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
    return {
        "clerk": clerk,
        "expert": expert,
        "student": student,
        "institution": institution,
    }
