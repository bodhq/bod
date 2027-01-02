#!/usr/bin/env python3
"""kontrola zprav commitu lokalne i v pull requestech"""

import argparse
import re
import subprocess
import sys
from pathlib import Path

TYPES = "feat|fix|refactor|docs|test|chore|ci|perf|build"
HEADER = re.compile(
    rf"(?:{TYPES})(?:\([a-z][a-z0-9-]*\))?(?P<breaking>!)?: (?P<subject>[a-z].*)"
)
NON_IMPERATIVE = {
    "added",
    "adds",
    "fixed",
    "fixes",
    "updated",
    "updates",
    "removed",
    "removes",
    "changed",
    "changes",
    "implemented",
    "implements",
    "refactored",
    "refactors",
    "improved",
    "improves",
    "documented",
    "documents",
    "tested",
    "tests",
    "wip",
    "tmp",
}
VAGUE = {
    "fix bug",
    "fix bugs",
    "fix issue",
    "fix issues",
    "update",
    "changes",
    "wip",
    "tmp",
}


def validate_header(header: str) -> None:
    match = HEADER.fullmatch(header)
    if not match or not header.isprintable():
        raise ValueError(
            "use type(scope): imperative description with lowercase initials"
        )
    if len(header) > 72:
        raise ValueError("keep the complete header within 72 characters")
    subject = match["subject"]
    if subject != subject.strip() or subject.endswith("."):
        raise ValueError("omit trailing whitespace and the final period")
    words = subject.split()
    if len(words) < 2 or subject.lower() in VAGUE or words[0] in NON_IMPERATIVE:
        raise ValueError(
            "name a specific change with an English imperative verb, e.g. add or fix"
        )


def validate_message(message: str) -> None:
    lines = message.splitlines()
    if not lines:
        raise ValueError("provide a commit message")
    validate_header(lines[0])
    if len(lines) > 1 and lines[1]:
        raise ValueError("separate the header from the body with a blank line")
    breaking = lines[0].partition(": ")[0].endswith("!")
    footer = re.search(r"^BREAKING CHANGE: \S.*$", "\n".join(lines[2:]), re.MULTILINE)
    if breaking != bool(footer):
        raise ValueError(
            "use both ! and a BREAKING CHANGE: footer with migration details"
        )


def git(*args: str) -> str:
    return subprocess.check_output(["git", *args], text=True).rstrip("\n")


def check_commits(commits: list[str]) -> None:
    failed = False
    for commit in dict.fromkeys(commits):
        message = git("show", "-s", "--format=%B", commit)
        try:
            validate_message(message)
        except ValueError as error:
            header = message.splitlines()[0] if message else "(empty)"
            print(
                f"{commit[:12]}: {error}: {header}",
                file=sys.stderr,
            )
            failed = True
    if failed:
        raise ValueError(
            "rewrite the rejected messages before pushing; see CONTRIBUTING.md"
        )


def pre_push(remote: str, updates: str) -> None:
    commits = []
    for update in updates.splitlines():
        _, local, _, previous = update.split()
        if set(local) == {"0"}:
            continue
        tip = git("rev-parse", "--verify", f"{local}^{{commit}}")
        if set(previous) == {"0"}:
            refs = git(
                "for-each-ref", "--format=%(objectname)", f"refs/remotes/{remote}/"
            )
            if not refs:
                raise ValueError(
                    f"fetch the named remote {remote} before pushing a new ref"
                )
            commits.extend(
                git(
                    "rev-list", "--no-merges", tip, "--not", f"--remotes={remote}"
                ).splitlines()
            )
        else:
            commits.extend(
                git("rev-list", "--no-merges", f"{previous}..{tip}").splitlines()
            )
    check_commits(commits)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Validate commit messages locally and in pull request checks."
    )
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("message").add_argument("file", type=Path)
    commits = commands.add_parser("range")
    commits.add_argument("base")
    commits.add_argument("head")
    commands.add_parser("pre-push").add_argument("remote")
    args = parser.parse_args()
    try:
        if args.command == "message":
            validate_message(args.file.read_text(encoding="utf-8"))
        elif args.command == "range":
            check_commits(
                git("rev-list", "--no-merges", f"{args.base}..{args.head}").splitlines()
            )
        else:
            pre_push(args.remote, sys.stdin.read())
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"Commit convention: {error}\n")


if __name__ == "__main__":
    main()
