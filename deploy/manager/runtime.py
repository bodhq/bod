"""priprava nemenne sestavy webu a balicku Pythonu mimo bezici skolu."""

import filecmp
import hashlib
import json
import os
import shutil
import sys
import tarfile
import tempfile
from pathlib import Path
from typing import Any

from . import console
from .artifacts import Artifacts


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


class RuntimeBuilder:
    def __init__(self, root: Path, platform: str, offline: Path | None):
        self.runtimes = root / "runtimes"
        self.artifacts = Artifacts(root / "cache/oras")
        self.packages = root / "cache/packages"
        self.layout = offline / "packages" if offline else None
        self.platform = platform

    def build(
        self, api_image: str, core: dict[str, Any], modules: dict[str, dict[str, Any]]
    ) -> Path:
        lock = {
            "format": 1,
            "core_version": core["version"],
            "core": core,
            "modules": modules,
        }
        identity = hashlib.sha256(json.dumps(lock, sort_keys=True).encode()).hexdigest()
        target = self.runtimes / identity
        if (target / ".complete").is_file():
            return target

        # do ciloveho adresare presuneme jen kompletni a overenou sestavu
        self.runtimes.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=".prepare-", dir=self.runtimes) as temp:
            staging = Path(temp) / "runtime"
            staging.mkdir()
            with console.step("web", "Příprava webu"):
                self._core(staging, core)
            (staging / "wheels").mkdir()
            for name, record in modules.items():
                with console.step(f"module:{name}", f"Příprava agendy: {name}"):
                    self._module(staging, name, record)

            (staging / "modules.json").write_text(json.dumps(lock, indent=2) + "\n")
            (staging / "python").mkdir()
            # runtime musi byt citelny i neprivilegovanymi uzivateli API a Caddy
            for path in [staging, *staging.rglob("*")]:
                path.chmod(0o755 if path.is_dir() else 0o644)
            with console.step("runtime", "Ověření aplikace"):
                install_wheels(staging, api_image, has_modules=bool(modules))
            # Docker Desktop muze po prejmenovani pripojeneho adresare na macOS
            # stale hledat soubory pod puvodni cestou. publikujeme nove inody.
            if sys.platform == "darwin":
                staging = shutil.copytree(
                    staging, Path(temp) / "verified", symlinks=True
                )
            (staging / ".complete").touch(mode=0o644)
            staging.rename(target)
        return target

    def _fetch(self, reference: str, *, platform: str | None = None) -> Path:
        digest = reference.rpartition("@")[2].removeprefix("sha256:")
        destination = (
            self.packages / digest / (platform.replace("/", "-") if platform else "any")
        )
        if not destination.is_dir():
            self.artifacts.pull(
                reference, destination, layout=self.layout, platform=platform
            )
        return destination

    def _core(self, staging: Path, core: dict[str, Any]) -> None:
        package = self._fetch(core["web"])
        shutil.copyfile(package / "LICENSE", staging / "LICENSE")
        unpack(package / "web.tar.gz", staging / "web/core")
        check_frontend(staging / "web/core", "bod", core["version"])

    def _module(self, staging: Path, name: str, record: dict[str, Any]) -> None:
        package = self._fetch(record["artifact"], platform=self.platform)
        manifest = json.loads((package / "module.json").read_text())
        has_web = manifest.get("web", {}).get("enabled", True)
        if (
            manifest["id"] != name
            or manifest["requires"] != record["requires"]
            or has_web != record.get("web", {}).get("enabled", True)
        ):
            raise ValueError(f"Manifest neodpovídá vydání: {name}")

        version = record["version"]
        copy_wheels(package, staging / "wheels", name, version)
        if has_web:
            web = staging / "web/modules" / name / version
            unpack(package / "web.tar.gz", web)
            check_frontend(web, name, version)


def copy_wheels(package: Path, wheels: Path, name: str, version: str) -> None:
    if len(list(package.glob(f"bod_{name}-{version}-*.whl"))) != 1:
        raise ValueError(f"Balíček {name} neobsahuje svůj verzovaný wheel.")
    for wheel in package.glob("*.whl"):
        target = wheels / wheel.name
        # dve agendy mohou dodat stejnou knihovnu, pokud souhlasi i obsah
        if target.exists():
            if not filecmp.cmp(target, wheel, shallow=False):
                raise ValueError(f"Konfliktní sdílený wheel: {wheel.name}")
            continue
        shutil.copyfile(wheel, target)


def install_wheels(staging: Path, api_image: str, *, has_modules: bool) -> None:
    # pip i sestaveni OpenAPI musi probehnout v obrazu cilove verze API
    steps = ["umask 022"]
    if has_modules:
        steps.append(
            "python -m pip install --no-index --no-deps --no-compile "
            "--target /extensions/python /extensions/wheels/*.whl"
        )
    steps.append("python -m pip check")
    steps.append(
        "python -c 'from server.main import app; "
        "from bod_core.modules import installed; "
        "app.openapi(); print(installed)'"
    )
    command = [
        "docker",
        "run",
        "--rm",
        "--pull",
        "never",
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
        api_image,
        "-ec",
        "\n".join(steps),
    ]
    console.run(command, check=True)
