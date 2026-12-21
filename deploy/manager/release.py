"""Resolve a release lock and prepare immutable module installations using ORAS/pip."""

import filecmp
import hashlib
import json
import os
import re
import shutil
import subprocess
import tarfile
import tempfile
from pathlib import Path
from typing import Any

from bod_module_kit import select, validate

from . import console
from .artifacts import Artifacts, linux_platform
from .images import SERVICE_IMAGES


def pinned(value: str) -> str:
    if not isinstance(value, str) or not re.fullmatch(
        r"[a-zA-Z0-9][a-zA-Z0-9._:/-]*@sha256:[0-9a-f]{64}", value
    ):
        raise ValueError("Vydání musí používat OCI odkazy připnuté na digest.")
    return value


def unpack(source: Path, destination: Path) -> None:
    destination.mkdir(parents=True, exist_ok=True)
    with tarfile.open(source) as archive:
        # artefakty obsahuji jen soubory a adresare, nikoli odkazy nebo zarizeni
        for member in archive.getmembers():
            if (
                member.name.startswith("/")
                or ".." in Path(member.name).parts
                or not (member.isfile() or member.isdir())
            ):
                raise ValueError("Balíček obsahuje neplatnou cestu nebo odkaz.")
        archive.extractall(destination, filter="data")
    # filtr data neobnovuje prava adresaru z archivu; soukromy umask nesmi
    # znemoznit pruchod a cteni obnovenych souboru uzivatelum kontejneru
    for path in destination.rglob("*"):
        if path.is_dir():
            path.chmod(0o755)
    destination.chmod(0o755)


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
        self.platform = linux_platform()
        if self.data.get("platform", self.platform) != self.platform:
            raise ValueError("Offline vydání patří jiné architektuře.")
        self.modules = self.data["modules"]
        self.service_images = dict(self.data.get("services", SERVICE_IMAGES))
        if set(self.service_images) != set(SERVICE_IMAGES):
            raise ValueError("Vydání musí obsahovat všechny provozní obrazy.")
        for image in self.service_images.values():
            pinned(image)
        self.api_image = self.data["core"]["api"]
        validate(self.modules)
        pinned(self.data["core"]["api"])
        pinned(self.data["core"]["web"])
        for record in [self.data["core"], *self.modules.values()]:
            if not isinstance(record.get("version"), str) or not re.fullmatch(
                r"(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)",
                record["version"],
            ):
                raise ValueError("Vydání vyžaduje stabilní verze ve formátu X.Y.Z.")
        for record in self.modules.values():
            pinned(record["artifact"])

    def selection(self, value: str) -> list[str]:
        replacements = {
            "registry": "school",
            "incidents": "school",
            "activities": "assignments",
        }
        if value not in {"all", "none"}:
            value = ",".join(
                replacements.get(part.strip(), part.strip())
                if part.strip() not in self.modules
                else part.strip()
                for part in value.split(",")
            )
        return select(value, self.modules)

    def removal(
        self, installed: list[str], names: list[str], *, cascade: bool = False
    ) -> list[str]:
        """odvodime zavisle agendy a zachovame platnou sestavu."""
        removed = set(names)
        unknown = removed - set(installed)
        if unknown:
            raise ValueError(
                "Moduly nejsou nainstalované: " + ", ".join(sorted(unknown))
            )
        while True:
            dependents = {
                name
                for name in installed
                if name not in removed
                and removed.intersection(self.modules[name]["requires"])
            }
            if not dependents:
                break
            if not cascade:
                raise ValueError(
                    "Na odebíraných modulech závisí: "
                    + ", ".join(sorted(dependents))
                    + ". Odeber je také, nebo použij --cascade."
                )
            removed.update(dependents)
        return [name for name in installed if name not in removed]

    def check_upgrade(
        self, previous: dict[str, Any], names: list[str], *, allow_removal: bool = False
    ) -> None:
        installed = previous["modules"]
        replacements = {
            "registry": "school",
            "incidents": "school",
            "activities": "assignments",
        }
        retained = {
            replacements.get(name, name) if name not in self.modules else name
            for name in installed
        }
        if not allow_removal and not retained.issubset(names):
            raise ValueError("Instalované moduly nelze touto operací odebrat.")
        before = {"core": previous["core_version"]} | {
            name: record["version"] for name, record in installed.items()
        }
        after = {"core": self.data["core"]["version"]} | {
            name: self.modules[name]["version"] for name in names
        }
        for name, version in before.items():
            if name not in after:
                continue
            if tuple(map(int, after[name].split("."))) < tuple(
                map(int, version.split("."))
            ):
                raise ValueError(
                    f"Verzi {name} nelze snížit. Pro návrat použij bod restore."
                )

    def prepare(
        self, root: Path, names: list[str], *, offline: Path | None = None
    ) -> Path:
        # stejnou sestavu lze pripravovat opakovane i pri offline pridavani agend
        self.api_image = self.data["core"]["api"]
        self.service_images = dict(self.data.get("services", SERVICE_IMAGES))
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

        def fetch(reference: str, *, platform: str | None = None) -> Path:
            digest = reference.rpartition("@")[2].removeprefix("sha256:")
            destination = (
                packages / digest / (platform.replace("/", "-") if platform else "any")
            )
            if not destination.is_dir():
                artifacts.pull(reference, destination, layout=layout, platform=platform)
            return destination

        with console.step("images", "Příprava provozních obrazů"):
            if offline:
                self.load_offline_images(offline)
            else:
                for image in [self.api_image, *self.service_images.values()]:
                    present = console.run(
                        ["docker", "image", "inspect", image],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                    )
                    if present.returncode != 0:
                        console.run(["docker", "pull", image], check=True)
        if (target / ".complete").is_file():
            return target
        with tempfile.TemporaryDirectory(prefix=".prepare-", dir=target.parent) as temp:
            staging = Path(temp) / "runtime"
            staging.mkdir()
            with console.step("web", "Příprava webu"):
                core = fetch(self.data["core"]["web"])
                shutil.copyfile(core / "LICENSE", staging / "LICENSE")
                unpack(core / "web.tar.gz", staging / "web/core")
                check_frontend(
                    staging / "web/core", "bod", self.data["core"]["version"]
                )
            wheels = staging / "wheels"
            wheels.mkdir()
            for name in names:
                with console.step(f"module:{name}", f"Příprava agendy: {name}"):
                    record = self.modules[name]
                    package = fetch(record["artifact"], platform=self.platform)
                    manifest = json.loads((package / "module.json").read_text())
                    if (
                        manifest["id"] != name
                        or manifest["requires"] != record["requires"]
                        or manifest.get("web", {}).get("enabled", True)
                        != record.get("web", {}).get("enabled", True)
                    ):
                        raise ValueError(f"Manifest neodpovídá vydání: {name}")
                    wheel_files = list(package.glob("*.whl"))
                    own_wheels = list(
                        package.glob(f"bod_{name}-{record['version']}-*.whl")
                    )
                    if len(own_wheels) != 1:
                        raise ValueError(
                            f"Balíček {name} neobsahuje svůj verzovaný wheel."
                        )
                    for wheel in wheel_files:
                        target_wheel = wheels / wheel.name
                        if target_wheel.exists() and not filecmp.cmp(
                            target_wheel, wheel, shallow=False
                        ):
                            raise ValueError(f"Konfliktní sdílený wheel: {wheel.name}")
                        shutil.copyfile(wheel, target_wheel)
                    if manifest.get("web", {}).get("enabled", True):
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
            # runtime musi byt citelny i neprivilegovanymi uzivateli api a caddy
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
                "'from server.main import app; from bod_core.modules import installed; "
                "app.openapi(); print(installed)'",
            ]
            with console.step("runtime", "Ověření aplikace"):
                console.run(command, check=True)
            (staging / ".complete").touch(mode=0o644)
            staging.rename(target)
        return target

    def restore_images(
        self, saved: dict[str, str], bundle: Path | None
    ) -> dict[str, str]:
        origins = {"API_IMAGE": self.api_image, **self.service_images}
        if bundle:
            offline = Release(bundle / "release.json")
            # agendy a web se obnovi ze zalohy, z exportu potrebujeme jen obrazy
            if (
                offline.data.get("platform") != self.platform
                or offline.data["core"] != self.data["core"]
                or offline.service_images != self.service_images
            ):
                raise ValueError("Offline vydání neodpovídá sestavě v záloze.")
            offline.load_offline_images(bundle, saved=saved)
            return {"API_IMAGE": offline.api_image, **offline.service_images}

        restored = self.service_images | saved
        for key, reference in origins.items():
            if restored[key].startswith("sha256:"):
                present = console.run(
                    ["docker", "image", "inspect", restored[key]],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                if present.returncode != 0:
                    restored[key] = reference
        return restored

    def load_offline_images(
        self, source: Path, *, saved: dict[str, str] | None = None
    ) -> None:
        archive = source / "images.tar"
        if not archive.is_file():
            raise ValueError("Offline vydání neobsahuje images.tar.")
        records = json.loads((source / "images.json").read_text())
        origins = {"API_IMAGE": self.api_image, **self.service_images}
        if not isinstance(records, list):
            raise ValueError("Offline vydání má neplatný seznam obrazů.")
        images = {}
        for record in records:
            if (
                not isinstance(record, dict)
                or not all(
                    isinstance(record.get(key), str)
                    for key in ("id", "tag", "reference")
                )
                or not re.fullmatch(r"sha256:[0-9a-f]{64}", record["id"])
                or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.:/-]*", record["tag"])
                or record["reference"] in images
            ):
                raise ValueError("Offline vydání má neplatné odkazy na obrazy.")
            images[record["reference"]] = record["id"]
        if set(images) != set(origins.values()):
            raise ValueError(
                "Offline vydání neobsahuje přesně požadované provozní obrazy."
            )
        if saved and any(
            saved.get(key, reference) not in (reference, images[reference])
            for key, reference in origins.items()
        ):
            raise ValueError("Obrazy offline vydání neodpovídají záloze.")
        missing = any(
            console.run(
                ["docker", "image", "inspect", identity],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            ).returncode
            != 0
            for identity in images.values()
        )
        if missing:
            console.run(
                ["docker", "image", "load", "--input", str(archive)], check=True
            )
        for identity in images.values():
            result = console.run(
                ["docker", "image", "inspect", "--format", "{{.Id}}", identity],
                check=True,
                capture_output=True,
                text=True,
            )
            if result.stdout.strip() != identity:
                raise ValueError("Offline obraz neodpovídá kontrolovanému vydání.")
        self.api_image = images[self.api_image]
        self.service_images = {
            key: images[reference] for key, reference in self.service_images.items()
        }

    def export(self, destination: Path, names: list[str], cache: Path) -> None:
        """Export exact blobs and separately save the Docker runtime images."""
        if destination.exists() and any(destination.iterdir()):
            raise ValueError("Cíl offline vydání musí být prázdný.")
        destination.mkdir(parents=True, exist_ok=True)
        artifacts = Artifacts(cache)
        artifacts.export(self.data["core"]["web"], destination / "packages", "core-web")
        modules = {}
        for name in names:
            reference = artifacts.resolve(self.modules[name]["artifact"], self.platform)
            artifacts.export(reference, destination / "packages", name)
            modules[name] = self.modules[name] | {"artifact": reference}
        images = [self.data["core"]["api"], *self.service_images.values()]
        records = []
        saved = []
        for number, image in enumerate(images):
            console.run(["docker", "pull", image], check=True)
            result = console.run(
                ["docker", "image", "inspect", "--format", "{{.Id}}", image],
                check=True,
                capture_output=True,
                text=True,
            )
            identity = result.stdout.strip()
            if not re.fullmatch(r"sha256:[0-9a-f]{64}", identity):
                raise ValueError("Docker nevrátil platnou identitu obrazu.")
            # docker save/load zachova tagy a id obrazu, ale ne registry RepoDigests
            tag = f"bod-offline-{number}:{identity[7:]}"
            if tag != image:
                console.run(["docker", "image", "tag", image, tag], check=True)
            records.append({"reference": image, "tag": tag, "id": identity})
            saved.append(tag)
        console.run(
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
        data = dict(self.data, modules=modules, platform=self.platform)
        (destination / "release.json").write_text(json.dumps(data, indent=2) + "\n")
