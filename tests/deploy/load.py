"""Zátěžová zkouška oddělené lokální instalace s fiktivními účty."""

import argparse
import base64
import json
import math
import os
import re
import secrets
import shutil
import subprocess
import tempfile
import time
import tomllib
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, contextmanager
from datetime import date, timedelta
from pathlib import Path
from threading import Barrier
from uuid import uuid4

import httpx

from deploy.manager.images import SERVICE_IMAGES
from tests.deploy.smoke import ROOT, free_port


def build(root, project):
    wheels = root / "wheels"
    wheels.mkdir()
    core, full = f"{project}:core", f"{project}:full"
    for command in (
        ["docker", "build", "-t", core, "-f", "apps/api/Dockerfile", "."],
        [
            "uv",
            "export",
            "--locked",
            "--no-dev",
            "--all-packages",
            "--no-emit-workspace",
            "--no-annotate",
            "--output-file",
            wheels / "requirements.txt",
        ],
        ["uv", "build", "--wheel", "--all-packages", "--out-dir", wheels],
        [
            "docker",
            "build",
            "-t",
            full,
            "--build-arg",
            f"CORE_IMAGE={core}",
            "-f",
            "tests/deploy/load.Dockerfile",
            wheels,
        ],
    ):
        subprocess.run(command, cwd=ROOT, check=True, stdout=subprocess.DEVNULL)


def prepare(root, memory, small_db):
    for name in ("compose.yml", "Caddyfile"):
        shutil.copyfile(ROOT / "deploy" / name, root / name)
    runtime = root / "runtime"
    web = runtime / "web"
    shutil.copytree(ROOT / "apps/web/dist", web / "core")
    modules = {}
    for manifest in sorted((ROOT / "modules").glob("*/module.json")):
        folder = manifest.parent
        version = tomllib.loads((folder / "api/pyproject.toml").read_text())["project"][
            "version"
        ]
        modules[folder.name] = {"version": version}
        if json.loads(manifest.read_text()).get("web", {}).get("enabled", True):
            shutil.copytree(
                folder / "web/dist", web / "modules" / folder.name / version
            )
    version = tomllib.loads((ROOT / "apps/api/pyproject.toml").read_text())["project"][
        "version"
    ]
    (runtime / "modules.json").write_text(
        json.dumps({"core_version": version, "modules": modules})
    )
    # soucet limitu odpovida jednomu jadru, swap by zkreslil vysledek
    limits = {
        "api": (0.65, 372),
        "db": (0.2, 80),
        "redis": (0.05, 24),
        "caddy": (0.1, 36),
    }
    services = {}
    for service, (cpus, share) in limits.items():
        limit = f"{memory * share // 512}m"
        services[service] = {
            "cpus": cpus,
            "mem_limit": limit,
            "memswap_limit": limit,
            "restart": "no",
        }
    if small_db:
        services["db"]["command"] = [
            "postgres",
            "-c",
            "shared_buffers=16MB",
            "-c",
            "work_mem=1MB",
            "-c",
            "maintenance_work_mem=16MB",
        ]
    (root / "limits.json").write_text(json.dumps({"services": services}))
    return len(modules)


@contextmanager
def installation(root, project, memory, *, small_db=False):
    count = prepare(root, memory, small_db)
    port = free_port()
    origin = f"http://127.0.0.1:{port}"
    password = secrets.token_hex(24)
    env = {
        **os.environ,
        **SERVICE_IMAGES,
        "BOD_PROJECT": project,
        "BOD_BIND": "127.0.0.1",
        "BOD_RUNTIME": str(root / "runtime"),
        "BOD_HTTP_PORT": str(port),
        "BOD_HTTPS_PORT": "0",
        "SITE_ADDRESS": ":80",
        "API_IMAGE": f"{project}:full",
        "POSTGRES_USER": "bod",
        "POSTGRES_DB": "bod",
        "POSTGRES_PASSWORD": password,
        "DOCKER_DATABASE_URL": f"postgresql://bod:{password}@db:5432/bod",
        "CREDENTIAL_ENCRYPTION_KEY": base64.urlsafe_b64encode(
            secrets.token_bytes(32)
        ).decode(),
        "COOKIE_SECURE": "false",
        "ALLOWED_ORIGINS": json.dumps([origin]),
        "PUSH_ENABLED": "false",
        "SMTP_HOST": "",
        "REQUIRE_PRIVILEGED_MFA": "false",
    }

    def compose(*args):
        return subprocess.check_output(
            [
                "docker",
                "compose",
                "-p",
                project,
                "-f",
                "compose.yml",
                "-f",
                "limits.json",
                *args,
            ],
            cwd=root,
            env=env,
            text=True,
        )

    try:
        compose("up", "-d", "--wait", "db", "redis")
        output = compose(
            "run",
            "--rm",
            "-T",
            "--no-deps",
            "api",
            "python",
            "-m",
            "server.scripts.bootstrap_admin",
        )
        temporary = re.search(r"Dočasné heslo: (\S+)", output)
        if not temporary:
            raise RuntimeError("Nepodařilo se založit prvního správce.")
        compose("up", "-d", "--wait", "--wait-timeout", "120")
        with httpx.Client(base_url=origin, trust_env=False, timeout=3) as client:
            for _ in range(40):
                try:
                    health = client.get("/health").raise_for_status().json()
                    if health == {"status": "ok"}:
                        break
                except httpx.HTTPError:
                    pass
                time.sleep(0.5)
            else:
                raise RuntimeError("Caddy nezpřístupnil API.")
        yield origin, temporary[1], count
        services = ("api", "db", "redis", "caddy")
        running = compose("ps", "--status", "running", "--services").splitlines()
        stopped = [name for name in services if name not in running]
        if stopped:
            details = compose(
                "ps", "-a", "--format", "{{.Service}} {{.Status}}", *stopped
            )
            raise RuntimeError(f"Během testu se zastavily služby.\n{details}")
        for service in services:
            peak = compose(
                "exec",
                "-T",
                service,
                "sh",
                "-c",
                "cat /sys/fs/cgroup/memory.peak 2>/dev/null || true",
            ).strip()
            if peak.isdigit():
                print(f"{service}: maximum {int(peak) / 2**20:.1f} MiB")
    finally:
        compose("down", "--volumes", "--remove-orphans")


def prepare_users(stack, origin, password, count, modules):
    def login(name, initial, *, activation=False):
        client = stack.enter_context(
            httpx.Client(
                base_url=origin,
                trust_env=False,
                timeout=15,
                headers={"Origin": origin, "X-Requested-With": "bod"},
            )
        )
        path = "/api/v1/auth/login"
        new = secrets.token_urlsafe(24)
        if activation:
            client.post(
                "/api/v1/auth/activation/complete",
                json={"token": initial, "new_password": new},
            ).raise_for_status()
        else:
            client.post(
                path, json={"username": name, "password": initial}
            ).raise_for_status()
            client.post(
                "/api/v1/auth/change-password",
                json={"current_password": initial, "new_password": new},
            ).raise_for_status()
        client.post(path, json={"username": name, "password": new}).raise_for_status()
        return client

    admin = login("root", password)
    if (
        len(admin.get("/api/v1/system/plugins").raise_for_status().json()["modules"])
        != modules
    ):
        raise RuntimeError("Nenačetly se všechny moduly.")
    for role in admin.get("/api/v1/admin/roles").raise_for_status().json():
        if role["code"] in ("teacher", "student"):
            admin.put(
                f"/api/v1/admin/roles/{role['code']}",
                json={
                    "expected_revision": role["revision"],
                    "name": role["name"],
                    "description": role["description"],
                    "permission_codes": sorted(
                        {*role["permission_codes"], "communication.use"}
                    ),
                },
            ).raise_for_status()
    users = []
    member_ids = []
    for i in range(count):
        role = "teacher" if i % 4 == 0 else "student"
        name = f"test.user{i:03}"
        data = {
            "username": name,
            "first_name": "Test",
            "last_name": f"Osoba {i}",
            "display_name": f"Test Osoba {i}",
            "role_codes": [role],
        }
        issued = admin.post("/api/v1/admin/users", json=data).raise_for_status().json()
        users.append(login(name, issued["activation_code"], activation=True))
        member_ids.append(issued["user"]["id"])
    if len(users) > 1:
        path = "/api/v1/communication/conversations"
        conversation = (
            users[0]
            .post(
                path,
                json={
                    "command_id": str(uuid4()),
                    "title": "Výuka",
                    "member_ids": member_ids[1:],
                },
            )
            .raise_for_status()
            .json()
        )
        users[0].post(
            f"{path}/{conversation['id']}/messages",
            json={"command_id": str(uuid4()), "body": "Zítra se sejdeme v učebně 101."},
        ).raise_for_status()
    return users


def percentile(times, q):
    return times[math.ceil(q * len(times)) - 1] if times else float("inf")


def measure(users, seconds, p95):
    today = date.today()
    end = today + timedelta(days=6)
    paths = [
        "/app",
        "/api/v1/auth/me",
        "/api/v1/notifications",
        "/api/v1/communication/conversations",
        f"/api/v1/timetable/schedule?date_from={today}&date_to={end}",
    ]
    ready = Barrier(len(users) + 1, timeout=30)

    def visit(user, index):
        results = []
        ready.wait()
        until = time.monotonic() + seconds
        while time.monotonic() < until:
            path = paths[index % len(paths)]
            start = time.monotonic()
            try:
                response = user.get(path)
                status = response.status_code
                if status == 200:
                    if path == "/app":
                        if "text/html" not in response.headers.get("content-type", ""):
                            status = 0
                    else:
                        response.json()
            except (httpx.HTTPError, ValueError):
                status = 0
            results.append((path, status, (time.monotonic() - start) * 1000))
            index += 1
        return results

    with ThreadPoolExecutor(max_workers=len(users)) as pool:
        tasks = [pool.submit(visit, user, i) for i, user in enumerate(users)]
        ready.wait()
        start = time.monotonic()
        results = [item for task in tasks for item in task.result()]
        elapsed = time.monotonic() - start
    print(
        f"{len(users)} uživatelů, {len(results)} požadavků, "
        f"{len(results) / elapsed:.1f} požadavků/s"
    )
    passed = True
    for path in paths:
        times = sorted(
            ms for url, status, ms in results if url == path and status == 200
        )
        errors = [status for url, status, _ in results if url == path and status != 200]

        latencies = "  ".join(
            f"p{q} {percentile(times, q / 100):.0f} ms" for q in (50, 95, 99)
        )
        print(
            f"{path.split('?')[0]}  OK {len(times)}  chyby {len(errors)} "
            f"{set(errors) or ''}  {latencies}"
        )
        passed &= not errors and percentile(times, 0.95) <= p95
    return passed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--users", type=int, default=8)
    parser.add_argument("--seconds", type=int, default=20)
    parser.add_argument("--memory", type=int, default=512, choices=[512, 1024, 2048])
    parser.add_argument("--p95", type=int, default=1000)
    parser.add_argument(
        "--small-db",
        action="store_true",
        help="V testovací databázi zmenšit vyrovnávací paměť a paměť pro dotazy.",
    )
    args = parser.parse_args()
    if not 1 <= args.users <= 64 or min(args.seconds, args.p95) < 1:
        parser.error("Zadejte 1 až 64 uživatelů, kladný čas a kladný limit p95.")
    if not (ROOT / "apps/web/dist/index.html").is_file():
        parser.error("Nejprve sestavte web a moduly příkazem pnpm build.")
    project = "bod-load-" + secrets.token_hex(6)
    with tempfile.TemporaryDirectory(prefix=project) as folder:
        root = Path(folder)
        try:
            build(root, project)
            with (
                installation(root, project, args.memory, small_db=args.small_db) as (
                    origin,
                    password,
                    count,
                ),
                ExitStack() as stack,
            ):
                users = prepare_users(stack, origin, password, args.users, count)
                if not measure(users, args.seconds, args.p95):
                    raise SystemExit("Naměřené hodnoty nesplnily limit.")
        finally:
            subprocess.run(
                ["docker", "image", "rm", f"{project}:full", f"{project}:core"],
                stdout=subprocess.DEVNULL,
                check=False,
            )


if __name__ == "__main__":
    main()
