import pytest


@pytest.mark.postgres
def test_demo_readiness_is_read_only(engine, clients, monkeypatch):
    from bod_core.config import settings
    from bod_core.migrations import migrate
    from cryptography.fernet import Fernet
    from pydantic import SecretStr
    from server.database import convert_legacy
    from server.scripts import check_demo

    clients("teacher", {"communication.use", "classbook.read"}, username="checkteacher")
    migrate(engine, legacy_upgrade=convert_legacy)
    monkeypatch.setattr(check_demo, "engine", engine)
    monkeypatch.setattr(
        settings, "credential_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    monkeypatch.setattr(settings, "smtp_host", None)
    result = check_demo.report(
        {"teacher": "checkteacher", "student": "notfound"}, email=True
    )
    assert result["credential_key_valid"]
    assert not result["smtp_configured"] and not result["ready"]
    assert "checkteacher" not in str(result)
    assert "accounts" in result["database"], result
    assert result["database"]["accounts"]["teacher"]["ready"], result
    assert result["database"]["accounts"]["student"]["reason"] == "account_missing"
