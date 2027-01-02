"""katalog vydani, vyber agend a prenos provoznich obrazu."""

import json
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from bod_module_kit import select, validate

from . import console
from .artifacts import Artifacts
from .images import LEGACY_SERVICE_KEYS, SERVICE_IMAGES
from .platforms import host_architecture
from .runtime import RuntimeBuilder


def pinned(value: str) -> str:
    if not isinstance(value, str) or not re.fullmatch(
        r"[a-zA-Z0-9][a-zA-Z0-9._:/-]*@sha256:[0-9a-f]{64}", value
    ):
        raise ValueError("Vydání musí používat OCI odkazy připnuté na digest.")
    return value


class Release:
    def __init__(self, path: Path):
        self.path = path.resolve()
        self.data = json.loads(path.read_text())
        if self.data.get("format") != 1:
            raise ValueError("Nepodporovaný formát vydání.")
        self.platform = f"linux/{host_architecture()}"
        if self.data.get("platform", self.platform) != self.platform:
            raise ValueError("Offline vydání patří jiné architektuře.")
        self.modules = self.data["modules"]
        self.service_images = dict(self.data.get("services", SERVICE_IMAGES))
        if set(self.service_images) not in (set(SERVICE_IMAGES), LEGACY_SERVICE_KEYS):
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

    def web_enabled(self, name: str) -> bool:
        # stejne jako pri priprave balicku je web ve vychozim stavu zapnuty
        return self.modules[name].get("web", {}).get("enabled", True) is not False

    def module_name(self, name: str) -> str:
        # starsi instalace mohou mit v manifestu puvodni nazvy sloucenych agend
        if name in self.modules:
            return name
        replacements = {
            "registry": "school",
            "incidents": "school",
            "activities": "assignments",
        }
        return replacements.get(name, name)

    def selection(self, value: str) -> list[str]:
        if value not in {"all", "none"}:
            value = ",".join(
                self.module_name(part.strip()) for part in value.split(",")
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
        retained = {self.module_name(name) for name in installed}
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

        builder = RuntimeBuilder(root, self.platform, offline)
        return builder.build(
            self.api_image,
            self.data["core"],
            {name: self.modules[name] for name in names},
        )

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
        """preneseme presne vybrane balicky a zvlast ulozime obrazy Dockeru."""
        destination.mkdir(parents=True, exist_ok=True)
        if any(destination.iterdir()):
            raise ValueError("Cíl offline vydání musí být prázdný.")
        # cil muze byt pripojeny disk. katalog zverejnime az po presunu vsech dat
        with tempfile.TemporaryDirectory(dir=destination, prefix=".export-") as temp:
            staging = Path(temp)
            self._export_files(staging, names, cache)
            for name in ("packages", "images.tar", "images.json", "release.json"):
                (staging / name).rename(destination / name)

    def _export_files(self, destination: Path, names: list[str], cache: Path) -> None:
        artifacts = Artifacts(cache)
        packages = destination / "packages"
        packages.mkdir()
        artifacts.export(self.data["core"]["web"], packages, "core-web")
        modules = {}
        for name in names:
            reference = artifacts.resolve(self.modules[name]["artifact"], self.platform)
            artifacts.export(reference, packages, name)
            modules[name] = self.modules[name] | {"artifact": reference}
        # i starsi katalog bez services musi na jinem stroji pouzit stejne obrazy
        services = self.data.get("services", SERVICE_IMAGES)
        images = [self.data["core"]["api"], *services.values()]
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
        data = dict(
            self.data, services=services, modules=modules, platform=self.platform
        )
        (destination / "release.json").write_text(json.dumps(data, indent=2) + "\n")
