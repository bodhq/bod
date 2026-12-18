import pyotp
from bod_core.auth.models import AuthSession, MfaCredential
from bod_core.config import settings
from cryptography.fernet import Fernet
from pydantic import SecretStr
from sqlmodel import select

from tests.api.factories.accounts import create_user, login


def test_factor_challenge(client, db, monkeypatch):
    key = Fernet.generate_key()
    monkeypatch.setattr(settings, "credential_encryption_key", SecretStr(key.decode()))
    user = create_user(db)
    secret = pyotp.random_base32()
    db.add(
        MfaCredential(
            user_id=user.id,
            encrypted_secret=Fernet(key).encrypt(secret.encode()).decode(),
            enabled=True,
        )
    )
    db.commit()
    assert (
        login(client, user.username, "wrong").json()
        == login(client, "missing_user", "wrong").json()
    )
    password = "TestovaciHeslo123"
    response = login(client, user.username, password)
    assert response.status_code == 401
    assert response.json()["error"]["reason"] == "auth_second_factor_required"
    assert db.exec(select(AuthSession)).first() is None
    result = client.post(
        "/api/v1/auth/login",
        json=dict(
            username=user.username, password=password, otp=pyotp.TOTP(secret).now()
        ),
    )
    assert result.status_code == 200
