"""Deterministická pixelová regrese v pinovaném Linux Docker obrazu Playwrightu.

Zajišťuje identické vykreslování písem a subpixelů mezi lokálním macOS
a GitHub Actions (ubuntu-24.04). Na non-Linux OS běží Vite na hostiteli
(bez nutnosti překompilovávat macOS node_modules) a samotný Chromium
v pinovaném Linux kontejneru.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB_PORT = 3000


def playwright_version() -> str:
    pkg = json.loads((ROOT / "tests/e2e/package.json").read_text(encoding="utf-8"))
    return str(pkg["devDependencies"]["@playwright/test"]).lstrip("^~")


def server_ready(url: str) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=1.5):
            return True
    except OSError:
        return False


def wait_for_server(url: str, timeout: float = 60.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if server_ready(url):
            return
        time.sleep(0.4)
    raise RuntimeError(f"Server {url} neodpověděl do {timeout:.0f} s.")


def build_command(update: bool, in_docker: bool) -> list[str]:
    pw_args = [
        "node",
        "tests/e2e/node_modules/@playwright/test/cli.js",
        "test",
        "--config=tests/e2e/playwright.config.ts",
        "visual/pixel-regression.spec.ts",
        "--project=chromium",
        "--workers=2",
        "--reporter=line",
    ]
    if update:
        pw_args.append("--update-snapshots")

    if not in_docker:
        return pw_args

    image = f"mcr.microsoft.com/playwright:v{playwright_version()}-noble"
    return [
        "docker",
        "run",
        "--rm",
        "--ipc=host",
        "--add-host=host.docker.internal:host-gateway",
        "-e",
        "BOD_VISUAL_SNAPSHOTS=1",
        "-e",
        "PLAYWRIGHT_SKIP_WEBSERVER=1",
        "-e",
        f"PLAYWRIGHT_BASE_URL=http://host.docker.internal:{WEB_PORT}",
        "-e",
        "BOD_CACHE_DIR=/tmp/bod-cache",
        "-e",
        f"BOD_HOST_ROOT={ROOT}",
        "-v",
        f"{ROOT}:/work",
        "-w",
        "/work",
        image,
        *pw_args,
    ]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Spustí pixelovou regresi Playwrightu "
            "(výchozí: Linux Docker na non-Linux OS)."
        )
    )
    parser.add_argument(
        "--update",
        action="store_true",
        help="Aktualizuje referenční PNG snímky (baselines).",
    )
    parser.add_argument(
        "--native",
        action="store_true",
        help="Spustí přímo v hostitelském prostředí bez Dockeru (určeno pro Linux CI).",
    )
    args = parser.parse_args(argv)

    use_docker = not args.native and platform.system() != "Linux"
    cmd = build_command(update=args.update, in_docker=use_docker)
    env = os.environ.copy()
    env["BOD_VISUAL_SNAPSHOTS"] = "1"

    server: subprocess.Popen[bytes] | None = None
    health_url = f"http://127.0.0.1:{WEB_PORT}/login"
    try:
        if use_docker and not server_ready(health_url):
            server = subprocess.Popen(
                ["pnpm", "--filter", "@bod/web", "dev"],
                cwd=ROOT,
                env=env,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            wait_for_server(health_url)

        mode = "Docker Linux" if use_docker else "nativní Linux"
        print(f"Spouštím pixelovou regresi ({mode}):", " ".join(cmd))
        return subprocess.call(cmd, cwd=ROOT, env=env)
    finally:
        if server is not None:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()


if __name__ == "__main__":
    sys.exit(main())
