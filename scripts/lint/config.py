"""zakladni kontrola textu a syntaxe bez spusteni instalatoru"""

import subprocess
import tomllib
from pathlib import Path

# zdroje, ktere neprochazeji formatovanim Biome, Ruffu ani Prettieru
PATTERNS = (
    "*.toml",
    "*.sh",
    ".githooks/*",
    "*.sql",
    "*.html",
    "*.astro",
    "*.grit",
    "*.jq",
    "*Dockerfile",
    "*.service",
    "*.timer",
)


def check_text(path: Path) -> str:
    try:
        text = path.read_bytes().decode("utf-8")
    except UnicodeDecodeError:
        raise SystemExit(f"{path}  Očekáváno UTF-8.") from None
    if text.startswith("\ufeff") or "\r" in text or (text and not text.endswith("\n")):
        raise SystemExit(f"{path}  Použij UTF-8 bez BOM a LF včetně konce souboru.")
    for number, line in enumerate(text.split("\n"), 1):
        if line.endswith((" ", "\t")):
            raise SystemExit(f"{path}:{number}  Mezery na konci řádku.")
    return text


def main() -> None:
    files = subprocess.check_output(
        ["git", "ls-files", "-co", "--exclude-standard", "-z", "--", *PATTERNS],
        text=True,
    )
    for name in sorted(set(files.split("\0"))):
        path = Path(name)
        if path.is_symlink() or not path.is_file() or name.startswith("docs/project/"):
            continue
        text = check_text(path)
        if path.suffix == ".toml":
            try:
                tomllib.loads(text)
            except tomllib.TOMLDecodeError as error:
                raise SystemExit(f"{path}  {error}") from None
        elif path.suffix == ".sh" or path.parent == Path(".githooks"):
            header = text.partition("\n")[0].split()
            shell = "bash" if header and header[-1].endswith("bash") else "sh"
            subprocess.run([shell, "-n", str(path.resolve())], check=True)


if __name__ == "__main__":
    main()
