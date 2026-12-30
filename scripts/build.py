"""sestaveni webu a vystup prikazu, jejichz stdout necte dalsi nastroj."""

import argparse
import os
import re
import subprocess
import sys
from collections.abc import Mapping
from pathlib import Path

from scripts.quality.reports import MAX_DIAGNOSTICS, records
from scripts.quality.runner import MESSAGES, PNPM, operation, safe_text

WEB = (*PNPM, "--filter", "@bod/web", "build")
MODULES = (*PNPM, "--filter", "./modules/*/web", "build")


def capture(*args: str, cwd: Path | None = None) -> str:
    # stdout cte dalsi krok, nevypisujeme jej ani pri chybe
    result = subprocess.run(args, capture_output=True, text=True, cwd=cwd)
    if result.stderr and not result.returncode:
        print(
            MESSAGES["unknown"].format(
                tool=args[0], count=len(result.stderr.splitlines())
            ),
            file=sys.stderr,
        )
    result.check_returncode()
    return result.stdout


def command(*args: str, env: Mapping[str, str] | None = None, retry: str = "") -> None:
    # sem nepatri JSON, archivy ani prihlasovaci udaje z registru
    tool = args[1] if args[0] == "corepack" else args[0]
    shown = omitted = 0
    with subprocess.Popen(
        args,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        env={**(os.environ if env is None else env), "NO_COLOR": "1"},
    ) as process:
        assert process.stdout is not None
        for record in records(process.stdout):
            if record is None:
                omitted += 1
                continue
            text = record.decode("utf-8", "replace").strip()
            # pnpm opakuje argumenty vite vcetne hodnoty --logLevel warn
            if text.startswith(">") or " build$ " in text or " build: >" in text:
                continue
            level = re.search(
                r"\b(error|failed|warn(?:ing)?|ERR_[A-Z_]+|ENOENT|command not found)\b",
                text,
                re.I,
            )
            if not level:
                continue
            if shown >= MAX_DIAGNOSTICS:
                omitted += 1
                continue
            label = "warning" if level[1].lower().startswith("warn") else "error"
            # protokoly kontejneru a registru mohou obsahovat neverejne udaje
            if tool == "docker":
                text = tool
            print(f"  {MESSAGES[label]}  {safe_text(text)}", file=sys.stderr)
            shown += 1
        code = process.wait()
    if omitted:
        print(MESSAGES["omitted"].format(count=omitted), file=sys.stderr)
    if retry and (code or shown or omitted):
        print(MESSAGES["retry"].format(command=retry), file=sys.stderr)
    if code:
        raise subprocess.CalledProcessError(code, args)


def web(env: Mapping[str, str] | None = None) -> None:
    command(*WEB, "--logLevel", "warn", env=env, retry="pnpm --filter @bod/web build")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=("client", "web", "modules"))
    parser.add_argument("extra", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    extra = args.extra
    if args.target == "client":
        with operation("client.generate"):
            config = "packages/api-client/openapi-ts.config.ts"
            command(
                *PNPM,
                "exec",
                "openapi-ts",
                "--file",
                config,
                "--no-log-file",
                retry=f"pnpm exec openapi-ts --file {config}",
            )
        with operation("client.media"):
            command(
                "node",
                "packages/api-client/media-formats.mjs",
                *extra,
                retry="node packages/api-client/media-formats.mjs",
            )
        return
    if args.target == "web":
        with operation("host.build"):
            web()
    with operation("modules.build"):
        command(
            *MODULES,
            "--logLevel",
            "warn",
            *extra,
            retry='corepack pnpm --filter "./modules/*/web" build'
            + (" --mode development" if extra == ["--mode", "development"] else ""),
        )


if __name__ == "__main__":
    main()
