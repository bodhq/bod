"""overeni vydani na docasnych projektech Dockeru bez skolnich dat."""

import argparse
import contextlib
import hashlib
import http.cookiejar
import io
import json
import os
import re
import secrets
import shutil
import socket
import ssl
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

from deploy.manager import installation as bod

ROOT = Path(__file__).resolve().parents[2]


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def assert_project_stopped(project: str) -> None:
    running = subprocess.check_output(
        [
            "docker",
            "ps",
            "--filter",
            f"label=com.docker.compose.project={project}",
            "--format",
            "{{.Names}}",
        ],
        text=True,
    )
    assert not running.strip(), f"Services left running after restore: {running}"


def main(bundle=None, modules="all"):
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="bod-production-") as temporary:
        root = Path(temporary)
        release = bod.Release((bundle or ROOT / "dist") / "release.json")
        runtime = release.prepare(root, release.selection("none"), offline=bundle)
        for name in bod.TEMPLATES:
            shutil.copyfile(ROOT / "deploy" / name, root / name)
        school = bod.Installation(root)
        prefix = "bod-ci-" + secrets.token_hex(6)
        port = free_port()
        origin = f"https://localhost:{port}"
        password = secrets.token_hex(24)
        bod.write_env(
            school.config,
            {
                "BOD_PROJECT": prefix,
                "BOD_BIND": "127.0.0.1",
                "BOD_HTTP_PORT": str(free_port()),
                "BOD_HTTPS_PORT": str(port),
                "SITE_ADDRESS": "localhost",
                "POSTGRES_USER": "bod",
                "POSTGRES_DB": "bod",
                "POSTGRES_PASSWORD": password,
                "DOCKER_DATABASE_URL": f"postgresql://bod:{password}@db:5432/bod",
                "ALLOWED_ORIGINS": json.dumps([origin]),
            },
        )
        bod.write_env(
            school.images,
            {
                "API_IMAGE": release.api_image,
                "BOD_RUNTIME": str(runtime),
                **release.service_images,
            },
        )
        jar = http.cookiejar.CookieJar()
        client = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(jar),
            urllib.request.HTTPSHandler(context=ssl._create_unverified_context()),
        )

        def request(path, payload=None):
            data = None if payload is None else json.dumps(payload).encode()
            req = urllib.request.Request(
                origin + path,
                data=data,
                headers={
                    "Origin": origin,
                    "Content-Type": "application/json",
                    "X-Requested-With": "bod",
                },
            )
            with client.open(req, timeout=30) as response:
                assert response.status == 200 and response.url == origin + path
                assert response.headers.get("X-Content-Type-Options") == "nosniff"
                assert response.headers.get("X-Frame-Options") == "DENY"
                return response.read()

        def login(value):
            jar.clear()
            request("/api/v1/auth/login", {"username": "root", "password": value})
            assert any(cookie.secure for cookie in jar)

        def schema(names):
            result = school.compose(
                "exec",
                "-T",
                "api",
                "python",
                "-",
                *names,
                input=Path(__file__).with_name("check_schema.py").read_bytes(),
                stdout=subprocess.PIPE,
            )
            revisions = json.loads(result.stdout)
            print("Verified migrations", revisions)
            return revisions

        def media(value=None):
            script = (
                "from pathlib import Path; import hashlib; "
                'p=Path("/var/lib/bod/media/smoke.bin"); '
                + (
                    f'p.write_bytes(bytes.fromhex("{value.hex()}"))'
                    if value is not None
                    else "print(hashlib.sha256(p.read_bytes()).hexdigest())"
                )
            )
            return school.compose(
                "exec",
                "-T",
                "api",
                "python",
                "-c",
                script,
                capture_output=True,
                text=True,
            ).stdout.strip()

        services = ["caddy", "api", "db", "redis"]
        if "CLAMAV_IMAGE" in release.service_images:
            services.append("clamav")
        passed = False
        try:
            with contextlib.redirect_stdout(io.StringIO()) as output:
                school.activate(
                    release, runtime, domain="localhost", offline=bool(bundle)
                )
            installation_output = output.getvalue()
            networks = {}
            for service in services:
                identifier = school.compose(
                    "ps", "-q", service, capture_output=True, text=True
                ).stdout.strip()
                container = json.loads(
                    subprocess.check_output(
                        ["docker", "inspect", identifier], text=True
                    )
                )[0]
                networks[service] = set(container["NetworkSettings"]["Networks"])
                if service == "api":
                    assert container["Config"]["User"] not in {"", "root", "0"}
                    assert "ALL" in container["HostConfig"]["CapDrop"]
                    options = container["HostConfig"]["SecurityOpt"]
                    assert "no-new-privileges:true" in options
            assert networks["caddy"].isdisjoint(networks["db"] | networks["redis"])
            scanner = networks.get("clamav", set())
            if "clamav" in networks:
                assert scanner and scanner.isdisjoint(
                    networks["caddy"] | networks["db"] | networks["redis"]
                )
            assert networks["api"] == networks["caddy"] | networks["db"] | scanner
            for network in networks["db"] | networks["redis"]:
                definition = json.loads(
                    subprocess.check_output(
                        ["docker", "network", "inspect", network], text=True
                    )
                )[0]
                assert definition["Internal"]
            deadline = time.monotonic() + 30
            while True:
                try:
                    assert json.loads(request("/health"))["status"] == "ok"
                    break
                except (OSError, urllib.error.URLError):
                    if time.monotonic() >= deadline:
                        raise
                    time.sleep(0.5)
            try:
                request("/api/v1/auth/me")
                raise AssertionError("Anonymous auth/me returned success")
            except urllib.error.HTTPError as error:
                assert error.code == 401
            html = request("/login").decode()
            assets = set(re.findall(r'(?:src|href)="(/assets/[^"]+)"', html))
            assert assets
            for asset in assets:
                request(asset)
            temporary_password = re.search(
                r"Dočasné heslo: (\S+)", installation_output
            ).group(1)
            login(temporary_password)
            current_password = secrets.token_urlsafe(24)
            request(
                "/api/v1/auth/change-password",
                {
                    "current_password": temporary_password,
                    "new_password": current_password,
                },
            )
            login(current_password)
            request("/api/v1/auth/me")
            request("/app")
            original_media = b"school-media\x00\n"
            media(original_media)
            selected = []
            revisions = schema(selected)
            rollback = None
            snapshots = set((root / "backups").glob("*/.complete"))
            initial_image = bod.read_env(school.images)["API_IMAGE"]
            for identifier in release.selection(modules):
                selected.append(identifier)
                updated = release.prepare(root, selected, offline=bundle)
                changed = school.activate(
                    release, updated, updating=True, offline=bool(bundle)
                )
                assert changed
                current = set((root / "backups").glob("*/.complete"))
                (created,) = current - snapshots
                rollback = created.parent, revisions
                revisions = schema(selected)
                snapshots = current
                assert (
                    json.loads(request("/api/v1/system/modules"))["modules"] == selected
                )
                assert bod.read_env(school.images)["API_IMAGE"] == initial_image
                login(current_password)
            changed = school.activate(
                release,
                updated if selected else runtime,
                updating=True,
                offline=bool(bundle),
            )
            assert not changed
            assert set((root / "backups").glob("*/.complete")) == snapshots
            assert json.loads(request("/health"))["status"] == "ok"
            # stejny zdroj obrazu musi vydrzet az do obnovy medii
            backup = school.backup(root / "backup", offline=bool(bundle))
            media(b"after-backup")
            if bundle:
                # Pri offline obnove nesmi byt potreba puvodni instalace ani svazky.
                copy = shutil.copytree(backup, root / "independent")
                bod.Backup(copy).validate(max_age_hours=1)
                if bod.read_env(school.config)["BOD_PROJECT"] != prefix:
                    raise RuntimeError("Neočekávaný název testovacího projektu.")
                school.compose("down", "--volumes", "--remove-orphans")
                recipient = root / "clean-target"
                recipient.mkdir()
                restored = bod.Installation(recipient)
                restored.restore(copy, bundle=bundle)
                school = restored
            else:
                school.restore(backup)
            login(current_password)
            request("/app")
            assert media() == hashlib.sha256(original_media).hexdigest()
            recovered = bod.read_env(school.config)["BOD_PROJECT"]
            assert recovered != prefix
            assert_project_stopped(prefix)
            assert json.loads(request("/api/v1/system/modules"))["modules"] == selected
            assert schema(selected) == revisions
            if rollback:
                # Ověříme i automatickou zálohu před poslední změnou.
                snapshot, previous_revisions = rollback
                bod.Backup(snapshot).validate(max_age_hours=1)
                media(b"after-recovery")
                school.restore(snapshot, bundle=bundle)
                assert_project_stopped(recovered)
                assert bod.read_env(school.config)["BOD_PROJECT"] not in (
                    prefix,
                    recovered,
                )
                login(current_password)
                active = json.loads(request("/api/v1/system/modules"))["modules"]
                assert active == selected[:-1]
                assert schema(active) == previous_revisions
                assert media() == hashlib.sha256(original_media).hexdigest()
                print("Verified rollback to the previous module selection.")
            passed = True
            print(
                "Production smoke passed: HTTPS, assets, secure login, "
                "update, backup and restore."
            )
        finally:
            # mazeme pouze projekty s nahodnym prefixem tohoto behu
            result = subprocess.run(
                ["docker", "compose", "ls", "--all", "--format", "json"],
                check=True,
                capture_output=True,
                text=True,
            )
            for project in json.loads(result.stdout):
                if project["Name"] == prefix or project["Name"].startswith(
                    prefix + "-r-"
                ):
                    if not passed:
                        # chyba diagnostiky nesmi zabranit uklidu projektu
                        for service in services:
                            with contextlib.suppress(
                                subprocess.SubprocessError, OSError
                            ):
                                school.compose(
                                    "logs",
                                    "--no-color",
                                    "--no-log-prefix",
                                    "--tail",
                                    "80",
                                    service,
                                    project=project["Name"],
                                    display=True,
                                    timeout=10,
                                )
                    school.compose(
                        "down", "--volumes", "--remove-orphans", project=project["Name"]
                    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", type=Path)
    parser.add_argument("--modules", default="all")
    args = parser.parse_args()
    main(args.bundle.resolve() if args.bundle else None, args.modules)
