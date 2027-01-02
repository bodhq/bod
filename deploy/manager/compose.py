"""spousteni Docker Compose pro aktivni skolu i oddelenou obnovu."""

import os
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from . import console
from .files import read_env
from .service_logs import stream_logs

# hodnoty, ktere mohou mit v sablone vychozi nastaveni i bez zaznamu v config.env
SCHOOL_PREFIXES = (
    "BOD_",
    "SMTP_",
    "OIDC_",
    "PUSH_",
    "SESSION_",
    "LOGIN_",
    "COMMUNITY_",
)
SCHOOL_DEFAULTS = {"COOKIE_SECURE", "REQUIRE_PRIVILEGED_MFA", "CADDY_DEFAULT_SNI"}


def validate_limits(config: dict[str, str]) -> None:
    # chybu hlasime pred odstavenim sluzeb, hodnoty nastaveni nevypisujeme
    for name in (
        "LOGIN_MAX_FAILURES",
        "LOGIN_IP_MAX_FAILURES",
        "LOGIN_LOCK_MINUTES",
        "SESSION_IDLE_DAYS",
        "SESSION_REFRESH_THRESHOLD_DAYS",
        "SESSION_ACTIVITY_INTERVAL_SECONDS",
    ):
        value = config.get(name)
        if value is not None and (
            not value.isascii() or not value.isdecimal() or not value.strip("0")
        ):
            raise ValueError(f"{name} v config.env musí být kladné celé číslo.")


@dataclass(frozen=True)
class ComposeProject:
    root: Path
    config: Path
    images: Path
    definition: Path

    def environment(self, config: dict[str, str]) -> dict[str, str]:
        # shell ma v Compose prednost pred --env-file i u nepovinnych hodnot
        # promenne klienta Dockeru ponechame kvuli pripojeni ke spravnemu serveru
        env = {
            key: value
            for key, value in os.environ.items()
            if not key.startswith(SCHOOL_PREFIXES) and key not in SCHOOL_DEFAULTS
        }
        reporter = console.current()
        for values in (config, read_env(self.images)):
            for key, value in values.items():
                env.pop(key, None)
                if (
                    reporter
                    and len(value) > 3
                    and any(
                        token in key
                        for token in ("PASSWORD", "SECRET", "TOKEN", "URL", "KEY")
                    )
                ):
                    reporter.secrets.add(value)
        return env

    def run(
        self,
        *args: str,
        project: str | None = None,
        display: bool = False,
        **kwargs: Any,
    ) -> subprocess.CompletedProcess[Any]:
        # konfiguraci cteme pri kazdem volani, obnova ji muze mezi kroky vymenit
        config = read_env(self.config)
        if args and args[0] in {"up", "start", "restart"}:
            validate_limits(config)
        command = [
            "docker",
            "compose",
            "--project-directory",
            str(self.root),
            "--env-file",
            str(self.config),
            "--env-file",
            str(self.images),
            "-f",
            str(self.definition),
            "-p",
            project or config["BOD_PROJECT"],
            *args,
        ]
        kwargs.setdefault("timeout", 300)
        env = self.environment(config)
        if display:
            return stream_logs(command, args[-1], env, kwargs["timeout"])
        return console.run(command, env=env, check=True, **kwargs)
