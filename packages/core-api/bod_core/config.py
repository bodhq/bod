import os
from importlib.metadata import version
from pathlib import Path

from pydantic import AliasChoices, Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(os.environ.get("BOD_PROJECT_ROOT", Path.cwd())).resolve()


class Settings(BaseSettings):
    database_url: str
    redis_url: str | None = None

    session_cookie_name: str = "session_id"
    session_idle_days: int = 7
    session_refresh_threshold_days: int = 2
    login_max_failures: int = 5
    login_lock_minutes: int = 15
    # Shared school NAT: count failed credentials only, across all accounts.
    login_ip_max_failures: int = Field(
        default=100,
        gt=0,
        validation_alias=AliasChoices("LOGIN_IP_MAX_FAILURES", "LOGIN_IP_MAX_REQUESTS"),
    )
    session_activity_interval_seconds: int = Field(default=300, gt=0)

    oidc_issuer: str = ""
    oidc_client_id: str = ""
    smtp_host: str | None = None
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_sender: str | None = None
    smtp_username: str | None = None
    smtp_password: SecretStr | None = None
    credential_encryption_key: SecretStr | None = None
    require_privileged_mfa: bool = False
    require_account_invitations: bool = False
    require_complete_study_events: bool = False
    community_view_file: Path | None = None
    community_visibility_file: Path | None = None
    community_worker_directory: Path | None = None
    audit_receipts_file: Path | None = None
    audit_receipts_directory: Path | None = None
    push_enabled: bool = False
    push_vapid_private_key: SecretStr | None = None
    push_vapid_subject: str | None = None
    push_allowed_hosts: list[str] = [
        "fcm.googleapis.com",
        "updates.push.services.mozilla.com",
        "web.push.apple.com",
    ]

    cookie_secure: bool = True
    cookie_samesite: str = "lax"
    allowed_origins: list[str] = ["http://localhost:3000"]
    clamav_host: str | None = None
    clamav_port: int = Field(default=3310, ge=1, le=65535)
    media_root: Path = PROJECT_ROOT / "var" / "media"

    project_name: str = "bod API"
    version: str = version("bod-core")
    debug: bool = True

    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    @model_validator(mode="after")
    def _bind_audit_register(self) -> "Settings":
        directory = self.audit_receipts_directory
        if directory is None:
            return self
        # A restored config can predate the first batch. Always consult the
        # independent mount, even when that config contains no explicit path.
        register = directory / "receipts.json"
        if not directory.is_dir() or self.audit_receipts_file not in (None, register):
            raise ValueError("Neplatná cesta k nezávislému registru údržby auditu.")
        try:
            register.lstat()
        except FileNotFoundError:
            # A fresh installation needs no file. An explicit path remains
            # mandatory and verify_register will reject the missing file.
            return self
        if register.is_symlink() or not register.is_file():
            raise ValueError("Registr údržby auditu musí být běžný soubor.")
        self.audit_receipts_file = register
        return self

    @model_validator(mode="after")
    def _fix_database_url(self) -> "Settings":
        """Oprava pro psycopg 3 — automaticky přidá +psycopg driver."""
        if self.database_url.startswith("postgresql://"):
            self.database_url = self.database_url.replace(
                "postgresql://", "postgresql+psycopg://", 1
            )
        if self.require_privileged_mfa and self.credential_encryption_key is None:
            raise ValueError(
                "REQUIRE_PRIVILEGED_MFA vyžaduje CREDENTIAL_ENCRYPTION_KEY."
            )
        if not self.media_root.is_absolute():
            self.media_root = PROJECT_ROOT / self.media_root
        return self


# `database_url` is supplied at runtime through the environment / .env file.
# Mypy cannot infer that Pydantic Settings provides this required field.
settings = Settings()  # type: ignore[call-arg]
