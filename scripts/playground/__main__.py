"""Samostatná místní škola s ukázkami práce jednotlivých rolí."""

import json
import os
import secrets
import socket
import subprocess
import sys
import time
import urllib.request
from argparse import ArgumentParser, Namespace
from contextlib import ExitStack
from datetime import date, datetime
from pathlib import Path
from threading import Thread
from zoneinfo import ZoneInfo

from scripts.playground.scenarios import populate
from scripts.playground.school import Api, DemoError, DemoSchool
from scripts.serve_modules import Assets, ModuleServer


# Oddělená ukázka zachová zveřejněné rozvrhy původní školy.
def demo_options():
    parser = ArgumentParser(
        prog="scripts/demo", description=__doc__, allow_abbrev=False
    )
    parser.add_argument(
        "--afternoon",
        action="store_true",
        help="Spustit samostatnou školu s obědem a odpolední výukou na portu 3101.",
    )
    parser.add_argument(
        "--api-only",
        action="store_true",
        help="Spustit jen API existující ukázky na portu 8000.",
    )
    parser.add_argument(
        "--web-port",
        type=int,
        help="Port místního webu, také pro samostatné Vite s --api-only.",
    )
    options = parser.parse_args()
    if options.web_port is not None and not 1 <= options.web_port <= 65535:
        parser.error("Port webu musí být v rozsahu 1 až 65535.")
    return options


OPTIONS = (
    demo_options()
    if __name__ == "__main__"
    else Namespace(afternoon=False, api_only=False, web_port=None)
)
AFTERNOON = OPTIONS.afternoon
PROJECT = "bod-demo-afternoon" if AFTERNOON else "bod-demo"
HOME = Path.home() / PROJECT
WEB_PORT = OPTIONS.web_port or (3101 if AFTERNOON else 3100)
API_PORT = 8000 if OPTIONS.api_only else (8101 if AFTERNOON else 8100)
ASSETS_PORT = 8181 if AFTERNOON else 8180
DB_PORT = 55435 if AFTERNOON else 55434
REDIS_PORT = 56381 if AFTERNOON else 56380
URL = f"http://127.0.0.1:{API_PORT}"
ACTIVITY_GRANTS = {
    "admin": "activities.manage activities.read",
    "teacher": "activities.write activities.read",
    "student": "activities.read activities.respond",
}
GRANTS = {
    "admin": """
        school.manage rooms.manage timetable.edit timetable.publish timetable.read
        timetable.substitute timetable.extra.review timetable.assignment.review
        classbook.manage classbook.read classbook.correct attendance.excuse
        grading.manage grading.read assignments.manage assignments.read
        forms.manage forms.read calendar.manage calendar.read calendar.write
        communication.manage communication.use reservations.manage
        reservations.use media.upload
    """,
    "teacher": """
        grading.read grading.write assignments.read assignments.write forms.read
        forms.write calendar.read calendar.write communication.use
        reservations.use media.upload
    """,
    "student": """
        grading.read assignments.read assignments.submit forms.read forms.respond
        calendar.read communication.use media.upload
    """,
    "parent": """
        grading.read forms.read forms.respond calendar.read communication.use
    """,
}


def configure_roles(grants):
    client = Api(URL)
    client.login(**json.loads((HOME / "admin.json").read_text()))
    for role in client.call("GET", "admin/roles"):
        code = role["code"]
        if code not in grants or set(grants[code].split()) <= set(
            role["permission_codes"]
        ):
            continue
        role.pop("code")
        role["expected_revision"] = role.pop("revision")
        role["permission_codes"] = sorted(
            set(role["permission_codes"]) | set(grants[code].split())
        )
        client.call("PUT", f"admin/roles/{code}", role)


def seed():
    state = HOME / "state.json"
    if not state.exists():
        configure_roles(
            {
                code: codes + " " + ACTIVITY_GRANTS.get(code, "")
                for code, codes in GRANTS.items()
            }
        )
    os.environ["BOD_DEMO_PASSWORD"] = (HOME / "password").read_text().strip()
    day = (
        date.fromisoformat(json.loads(state.read_text())["date"])
        if state.exists()
        else datetime.now(ZoneInfo("Europe/Prague")).date()
    )
    school = DemoSchool(
        Namespace(
            url=URL,
            credentials=HOME / "admin.json",
            state=state,
            date=day,
            cover_demo_weeks=True,
        )
    )
    if "counts" not in school.state:
        school.run()
    else:

        class Clients(dict):
            def __missing__(self, username):
                client = Api(URL)
                client.login(username, school.password)
                self[username] = client
                return client

        school.clients = Clients()
    populate(school)


WEB = f"http://127.0.0.1:{WEB_PORT}"
ROOT = Path(__file__).resolve().parents[2]
DATABASE = f"postgresql+psycopg://bod:bod@127.0.0.1:{DB_PORT}/bod"


def bootstrap():
    from bod_core.access.repository import AccessRepository
    from bod_core.access.service import AccessService
    from bod_core.database import engine
    from sqlmodel import Session

    if engine.url.render_as_string(hide_password=False) != DATABASE:
        raise DemoError("Připojení nevede do vyhrazené databáze ukázky.")
    credentials = HOME / "admin.json"
    if not credentials.exists():
        if (HOME / "state.json").exists() or (HOME / "password").exists():
            raise DemoError("Chybí původní přístup správce ukázky.")
        with Session(engine) as session:
            issued = AccessService(AccessRepository(session)).bootstrap("demo.root")
        if not issued:
            raise DemoError("Databáze už má správce. Obnov původní soubory ukázky.")
        credentials.write_text(
            json.dumps(dict(username="demo.root", password=issued.temporary_password))
        )
    client = Api(URL)
    login = json.loads(credentials.read_text())
    client.login(**login)
    if client.call("GET", "auth/me")["must_change_password"]:
        new = secrets.token_urlsafe(20)
        client.call(
            "POST",
            "auth/change-password",
            dict(current_password=login["password"], new_password=new),
        )
        credentials.write_text(
            json.dumps(dict(username=login["username"], password=new))
        )
    password = HOME / "password"
    if not password.exists():
        if (HOME / "state.json").exists():
            raise DemoError("Chybí soubor s heslem ukázkových účtů.")
        password.write_text(secrets.token_urlsafe(12))


def stop(process):
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=8)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def launch(stack, command, url):
    process = subprocess.Popen(command)
    stack.callback(stop, process)
    for _ in range(180):
        if process.poll() is not None:
            break
        try:
            with urllib.request.urlopen(url + "/health", timeout=2) as response:
                if json.load(response)["status"] == "ok" and process.poll() is None:
                    return process
        except (OSError, ValueError):
            pass
        time.sleep(0.5)
    raise DemoError(f"Služba {url} není připravená.")


def demo_key(home: Path) -> str | None:
    from cryptography.fernet import Fernet

    path = home / "identity.key"
    # Starší ukázky šifrovaly pomocí nastavení vývojového API.
    # Po restartu jim nesmíme podstrčit jiný klíč.
    if not path.exists() and any(
        (home / name).exists()
        for name in ("admin.json", "state.json", "ready", "password")
    ):
        return None
    try:
        if not path.exists():
            with os.fdopen(
                os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb"
            ) as stream:
                stream.write(Fernet.generate_key())
        if path.is_symlink() or not path.is_file() or path.stat().st_mode & 0o077:
            raise DemoError("Klíč ukázky musí být soukromý soubor.")
        key = path.read_bytes()
        Fernet(key)
        return key.decode("ascii")
    except (OSError, ValueError):
        raise DemoError(
            "Nelze načíst klíč ukázky. Obnov původní identity.key."
        ) from None


def main():
    os.chdir(ROOT)
    os.umask(0o077)
    HOME.mkdir(mode=0o700, exist_ok=True)
    federated = os.environ.get("BOD_FEDERATED") == "1"
    ports = (WEB_PORT, API_PORT, ASSETS_PORT) if federated else (WEB_PORT, API_PORT)
    if OPTIONS.api_only:
        if not (HOME / "ready").exists():
            raise DemoError("Nejprve připrav ukázkovou školu pomocí scripts/demo.")
        ports = (API_PORT,)
    for port in ports:
        with socket.socket() as probe:
            if probe.connect_ex(("127.0.0.1", port)) == 0:
                raise DemoError(f"Port {port} je obsazený. Zkontroluj běžící ukázku.")
    key = demo_key(HOME)
    if key is not None:
        os.environ["CREDENTIAL_ENCRYPTION_KEY"] = key
    os.environ.update(
        DATABASE_URL=DATABASE,
        REDIS_URL=f"redis://127.0.0.1:{REDIS_PORT}/0",
        POSTGRES_PORT=str(DB_PORT),
        REDIS_PORT=str(REDIS_PORT),
        COOKIE_SECURE="false",
        SESSION_COOKIE_NAME="bod_afternoon_session"
        if AFTERNOON
        else "bod_demo_session",
        ALLOWED_ORIGINS=json.dumps([f"http://localhost:{WEB_PORT}", WEB, URL]),
        MEDIA_ROOT=str(HOME / "media"),
        SMTP_HOST="",
        PUSH_ENABLED="false",
        BOD_MODULE_ASSETS_URL=f"http://127.0.0.1:{ASSETS_PORT}",
        BOD_API_URL=URL,
    )
    api_command = [
        sys.executable,
        "-m",
        "uvicorn",
        "server.main:app",
        "--host",
        "127.0.0.1",
        "--port",
        str(API_PORT),
        "--no-access-log",
    ]
    if OPTIONS.api_only:
        os.execv(sys.executable, api_command)
    subprocess.run(
        [
            "docker",
            "compose",
            "-p",
            PROJECT,
            "-f",
            "deploy/compose.dev.yml",
            "up",
            "-d",
            "--wait",
            "db",
            "redis",
        ],
        check=True,
    )
    if federated and any(
        not (p.parent / "web/dist/mf-manifest.json").exists()
        for p in Path("modules").glob("*/module.json")
    ):
        subprocess.run(["pnpm", "modules:build:dev"], check=True)
    with ExitStack() as stack:
        if federated:
            assets = stack.enter_context(
                ModuleServer(("127.0.0.1", ASSETS_PORT), Assets)
            )
            Thread(target=assets.serve_forever, daemon=True).start()
            stack.callback(assets.shutdown)
        api = launch(stack, api_command, URL)
        activities_ready = HOME / "activity-roles-v1"
        if not (HOME / "ready").exists():
            bootstrap()
            seed()
            (HOME / "ready").write_text("1")
        else:
            from bod_core.database import engine
            from sqlalchemy import text

            with engine.connect() as connection:
                exists = connection.scalar(
                    text("select 1 from users where username = 'demo.root'")
                )
            if not exists or not (HOME / "state.json").exists():
                raise DemoError("Chybí databáze nebo stav původní ukázky.")
            if not activities_ready.exists():
                configure_roles(ACTIVITY_GRANTS)
        activities_ready.touch()
        os.chdir(ROOT / "apps/web")
        os.environ["BOD_CACHE_DIR"] = str(HOME / "cache")
        web = launch(
            stack,
            [
                "node_modules/.bin/vite",
                "--host",
                "127.0.0.1",
                "--port",
                str(WEB_PORT),
                "--strictPort",
            ],
            WEB,
        )
        print(f"Ukázková škola  {WEB}  Heslo v souboru {HOME / 'password'}", flush=True)
        while api.poll() is None and web.poll() is None:
            time.sleep(1)
        raise DemoError("Jedna ze služeb se zastavila.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except (DemoError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(f"Ukázková škola  {error}")
