"""Resolve a release lock and prepare immutable module installations using ORAS/pip."""

import hashlib
import json
import os
import re
import shutil
import subprocess
import tarfile
import tempfile
from pathlib import Path

from artifacts import Artifacts
from bod_module_kit import select, validate


def pinned(value: str) -> str:
    if not isinstance(value, str) or not re.fullmatch(
        r"[a-zA-Z0-9][a-zA-Z0-9._:/-]*@sha256:[0-9a-f]{64}", value
    ):
        raise ValueError("Vydání musí používat OCI odkazy připnuté na digest.")
    return value


def unpack(source: Path, destination: Path) -> None:
    destination.mkdir(parents=True, exist_ok=True)
    with tarfile.open(source) as archive:
        # Artifacts contain files and directories only; never links or devices.
        for member in archive.getmembers():
            if (
                member.name.startswith("/")
                or ".." in Path(member.name).parts
                or not (member.isfile() or member.isdir())
            ):
                raise ValueError("Balíček obsahuje neplatnou cestu nebo odkaz.")
        archive.extractall(destination, filter="data")


def check_frontend(folder: Path, identifier: str, version: str) -> None:
    manifest = json.loads((folder / "mf-manifest.json").read_text())
    if (
        manifest.get("name") != identifier
        or manifest.get("metaData", {}).get("buildInfo", {}).get("buildVersion")
        != version
    ):
        raise ValueError(f"Frontend neodpovídá verzi balíčku: {identifier}")


class Release:
    def __init__(self, path: Path):
        self.path = path.resolve()
        self.data = json.loads(path.read_text())
        if self.data.get("format") != 1:
            raise ValueError("Nepodporovaný formát vydání.")
        self.modules = self.data["modules"]
        self.api_image = self.data["core"]["api"]
        validate(self.modules)
        pinned(self.data["core"]["api"])
        pinned(self.data["core"]["web"])
        for record in self.modules.values():
            pinned(record["artifact"])

    def selection(self, value: str) -> list[str]:
        return select(value, self.modules)

    def prepare(
        self, root: Path, names: list[str], *, offline: Path | None = None
    ) -> Path:
        lock = {
            "format": 1,
            "core_version": self.data["core"]["version"],
            "core": self.data["core"],
            "modules": {name: self.modules[name] for name in names},
        }
        identity = hashlib.sha256(json.dumps(lock, sort_keys=True).encode()).hexdigest()
        target = root / "runtimes" / identity
        target.parent.mkdir(parents=True, exist_ok=True)
        artifacts = Artifacts(root / "cache" / "oras")
        packages = root / "cache" / "packages"
        layout = offline / "packages" if offline else None

        def fetch(reference: str) -> Path:
            digest = reference.rpartition("@")[2].removeprefix("sha256:")
            destination = packages / digest
            if not destination.is_dir():
                artifacts.pull(reference, destination, layout=layout)
            return destination

        if offline:
            archive = offline / "images.tar"
            if not archive.is_file():
                raise ValueError("Offline vydání neobsahuje images.tar.")
            subprocess.run(
                ["docker", "image", "load", "--input", str(archive)], check=True
            )
            records = json.loads((offline / "images.json").read_text())
            for record in records:
                if not re.fullmatch(
                    r"sha256:[0-9a-f]{64}", record["id"]
                ) or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.:/-]*", record["tag"]):
                    raise ValueError("Offline vydání má neplatné odkazy na obrazy.")
                result = subprocess.run(
                    [
                        "docker",
                        "image",
                        "inspect",
                        "--format",
                        "{{.Id}}",
                        record["tag"],
                    ],
                    check=True,
                    capture_output=True,
                    text=True,
                )
                if result.stdout.strip() != record["id"]:
                    raise ValueError("Offline obraz neodpovídá kontrolovanému vydání.")
            api = next(
                (record for record in records if record["reference"] == self.api_image),
                None,
            )
            if api is None:
                raise ValueError("Offline vydání neobsahuje obraz jádra.")
            self.api_image = api["id"]
        else:
            subprocess.run(["docker", "pull", self.data["core"]["api"]], check=True)
        if (target / ".complete").is_file():
            return target
        with tempfile.TemporaryDirectory(prefix=".prepare-", dir=target.parent) as temp:
            staging = Path(temp) / "runtime"
            staging.mkdir()
            core = fetch(self.data["core"]["web"])
            shutil.copyfile(core / "LICENSE", staging / "LICENSE")
            unpack(core / "web.tar.gz", staging / "web/core")
            check_frontend(staging / "web/core", "bod", self.data["core"]["version"])
            wheels = staging / "wheels"
            wheels.mkdir()
            for name in names:
                record = self.modules[name]
                package = fetch(record["artifact"])
                manifest = json.loads((package / "module.json").read_text())
                if manifest["id"] != name or manifest["requires"] != record["requires"]:
                    raise ValueError(f"Manifest neodpovídá vydání: {name}")
                wheel_files = list(package.glob("*.whl"))
                if len(wheel_files) != 1:
                    raise ValueError(
                        f"Balíček {name} musí obsahovat právě jeden wheel."
                    )
                shutil.copyfile(wheel_files[0], wheels / wheel_files[0].name)
                unpack(
                    package / "web.tar.gz",
                    staging / "web" / "modules" / name / record["version"],
                )
                check_frontend(
                    staging / "web/modules" / name / record["version"],
                    name,
                    record["version"],
                )
            (staging / "modules.json").write_text(json.dumps(lock, indent=2) + "\n")
            (staging / "python").mkdir()
            # Runtime files must be readable by the unprivileged API/Caddy users.
            for path in [staging, *staging.rglob("*")]:
                path.chmod(0o755 if path.is_dir() else 0o644)
            command = [
                "docker",
                "run",
                "--rm",
                "--network",
                "none",
                "--user",
                f"{os.getuid()}:{os.getgid()}",
                "--mount",
                f"type=bind,source={staging},target=/extensions",
                "--env",
                "HOME=/tmp",
                "--env",
                "PIP_NO_CACHE_DIR=1",
                "--env",
                "PIP_DISABLE_PIP_VERSION_CHECK=1",
                "--env",
                "PYTHONPATH=/extensions/python",
                "--env",
                "BOD_MODULES_FILE=/extensions/modules.json",
                "--env",
                "DATABASE_URL=sqlite://",
                "--env",
                "DEBUG=false",
                "--entrypoint",
                "sh",
                self.api_image,
                "-ec",
                "umask 022; "
                + (
                    "python -m pip install --no-index --no-deps --no-compile "
                    "--target /extensions/python "
                    "/extensions/wheels/*.whl; "
                    if names
                    else ""
                )
                + "python -m pip check; python -c "
                "'from bod_core.modules import installed; print(installed)'",
            ]
            subprocess.run(command, check=True)
            (staging / ".complete").touch(mode=0o644)
            staging.rename(target)
        return target

    def export(self, destination: Path, names: list[str], cache: Path) -> None:
        """Export exact blobs and separately save the Docker runtime images."""
        if destination.exists() and any(destination.iterdir()):
            raise ValueError("Cíl offline vydání musí být prázdný.")
        destination.mkdir(parents=True, exist_ok=True)
        artifacts = Artifacts(cache)
        artifacts.export(self.data["core"]["web"], destination / "packages", "core-web")
        for name in names:
            artifacts.export(
                self.modules[name]["artifact"], destination / "packages", name
            )
        images = [
            self.data["core"]["api"],
            "postgres:16-alpine",
            "redis:7-alpine",
            "caddy:2-alpine",
        ]
        records = []
        saved = []
        for number, image in enumerate(images):
            subprocess.run(["docker", "pull", image], check=True)
            result = subprocess.run(
                ["docker", "image", "inspect", "--format", "{{.Id}}", image],
                check=True,
                capture_output=True,
                text=True,
            )
            identity = result.stdout.strip()
            if not re.fullmatch(r"sha256:[0-9a-f]{64}", identity):
                raise ValueError("Docker nevrátil platnou identitu obrazu.")
            # Docker save/load preserves tags and image IDs, not registry RepoDigests.
            tag = f"bod-offline-api:{identity[7:]}" if number == 0 else image
            if tag != image:
                subprocess.run(["docker", "image", "tag", image, tag], check=True)
            records.append({"reference": image, "tag": tag, "id": identity})
            saved.append(tag)
        subprocess.run(
            [
                "docker",
                "image",
                "save",
                "--output",
                str(destination / "images.tar"),
                *saved,
            ],
            check=True,
        )
        (destination / "images.json").write_text(json.dumps(records, indent=2) + "\n")
        data = dict(self.data, modules={name: self.modules[name] for name in names})
        (destination / "release.json").write_text(json.dumps(data, indent=2) + "\n")
