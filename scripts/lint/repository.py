"""kontrola zdrojovych souboru bez vypisu jejich obsahu"""

import ast
import hashlib
import re
import subprocess
from collections import defaultdict
from pathlib import Path

# vystup obsahuje jen misto a pravidlo, nikdy nalezenou hodnotu
RULES = {
    "local-home": re.compile(
        r"(?:/Users/|/home/|[A-Za-z]:[\\/]Users[\\/])[\w.-]+[\\/]"
    ),
    "private-host": re.compile(
        r"(?i)(?:https?|postgres(?:ql)?|redis|amqps?)://(?:[^/\s@]+@)?"
        r"(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+(?=[:/\s\"'`]|$)"
    ),
    "embedded-login": re.compile(
        r"(?i)(?:https?|postgres(?:ql)?|redis|amqps?)://[\w.-]+:[\w.+%-]+@"
        r"(?!localhost\b|127\.|\[::1\]|[\w.-]+\.(?:example|invalid|test)\b)[\w.-]+"
    ),
    "private-key": re.compile(r"-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----"),
}
LOCAL = re.compile(r"(?i)(?:https?|wss?)://(?:localhost|127\.0\.0\.1|0\.0\.0\.0)\b")
RUNTIME = re.compile(
    r"^(?:apps/(?:api/server|web/src)|"
    r"packages/[^/]+/(?:src|bod_\w+)|modules/[^/]+/(?:api|web/src))/"
)
# opakovana zakladni konfigurace neni kopie algoritmu
MIN_STATEMENTS = 12


def findings(name: str, text: str):
    for line, value in enumerate(text.splitlines(), 1):
        for rule, pattern in RULES.items():
            if pattern.search(value):
                yield rule, line
        if RUNTIME.match(name) and LOCAL.search(value):
            if name == "packages/core-api/bod_core/config.py" and re.fullmatch(
                r'\s*allowed_origins: list\[str\] = \["http://localhost:3000"\]', value
            ):
                continue
            yield "runtime-localhost", line


def functions(text: str):
    tree = ast.parse(text)
    for node in ast.walk(tree):
        if not isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef):
            continue
        body = node.body[1:] if ast.get_docstring(node) is not None else node.body
        if (
            sum(isinstance(item, ast.stmt) for stmt in body for item in ast.walk(stmt))
            < MIN_STATEMENTS
        ):
            continue
        canonical = "\n".join(ast.dump(statement) for statement in body)
        yield hashlib.sha256(canonical.encode()).digest(), node.lineno


def scan(paths: list[str], *, tracked_ignored: tuple[str, ...] = ()) -> int:
    copies: dict[bytes, list[str]] = defaultdict(list)
    problems = len(tracked_ignored)
    for name in tracked_ignored:
        print(f"{name!r}  tracked-ignored-file")
    count = 0
    for name in sorted(set(paths)):
        path = Path(name)
        if path.is_symlink() or not path.is_file():
            continue
        data = path.read_bytes()
        if b"\x00" in data:
            continue
        text = data.decode("utf-8", errors="replace")
        count += 1
        for rule, line in findings(name, text):
            print(f"{name}:{line}  {rule}")
            problems += 1
        if name.endswith(".py") and not name.startswith("tests/"):
            for key, line in functions(text):
                copies[key].append(f"{name}:{line}")
    for group in copies.values():
        if len(group) > 1:
            print("Shodné tělo funkce  " + ", ".join(group))
            problems += 1
    print(f"Textové soubory  {count}  Nálezy  {problems}")
    return problems


def check_repository() -> int:
    # I binární výstup přidaný přes git add -f je součástí veřejného archivu.
    # Používáme jen pravidla projektu, globální nastavení vývojáře se může lišit.
    ignored = subprocess.check_output(
        ["git", "ls-files", "-ci", "--exclude-per-directory=.gitignore", "-z"],
        text=True,
    )
    files = subprocess.check_output(
        ["git", "ls-files", "-co", "--exclude-standard", "-z"], text=True
    )
    return scan(
        files.split("\0"), tracked_ignored=tuple(filter(None, ignored.split("\0")))
    )


if __name__ == "__main__":
    raise SystemExit(int(bool(check_repository())))
