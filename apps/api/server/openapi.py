import argparse
import json
import os
from pathlib import Path

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["DEBUG"] = "false"
os.environ["BOD_MODULES"] = "all"
os.environ.pop("BOD_MODULES_FILE", None)

from server.main import app  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Export or verify the full API schema."
    )
    parser.add_argument(
        "output_path",
        nargs="?",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "schema" / "openapi.json",
    )
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    output_path: Path = args.output_path
    schema = json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n"
    if args.check:
        if (
            not output_path.is_file()
            or output_path.read_text(encoding="utf-8") != schema
        ):
            parser.error(f"Schema mismatch at {output_path}. Run pnpm gen:api.")
        return

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(schema, encoding="utf-8")
    print(f"Wrote OpenAPI schema to {output_path}")


if __name__ == "__main__":
    main()
