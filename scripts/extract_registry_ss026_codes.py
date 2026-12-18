# extrakce z overeneho sesitu; makra se nespousti a zdroj se nestahuje

import argparse
import hashlib
import json
from pathlib import Path

import xlrd

SOURCE_SHA256 = "0256ef6dc0308373ef4cc6f0e01d27f9e63497ff0d06d80b2d2c33e07ace05b2"
LISTS = (
    "RAPO",
    "RAKO",
    "RAST",
    "RAUJ",
    "RAOR",
    "RAPZ",
    "RAKK",
    "RAZV",
    "RAUV",
    "RARO",
    "RAPV",
    "RASD",
    "RASO",
    "RADV",
    "RADS",
    "RAFS",
    "RAJO",
    "RACJ",
    "RAFZ",
    "RADZ",
    "RAVZ",
    "RAUN",
    "RAKZ",
    "RAKV",
)


def cell_text(value: object) -> str:
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Reprodukovatelná extrakce číselníků SS.026 ze sešitu MŠMT."
    )
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    content = args.source.read_bytes()
    if hashlib.sha256(content).hexdigest() != SOURCE_SHA256:
        parser.error("Zdrojový sešit neodpovídá ověřené verzi.")
    workbook = xlrd.open_workbook(file_contents=content)
    lists = {}
    for name in LISTS:
        sheet = workbook.sheet_by_name(name)
        if sheet.cell_value(2, 0) != "Pouze platné položky":
            parser.error(f"Neočekávaná struktura listu {name}.")
        headers = [cell_text(value) for value in sheet.row_values(3)]
        school_column = next(
            index for index, value in enumerate(headers) if value in {"SŠ", "SŠ *"}
        )
        entries = []
        for index in range(4, sheet.nrows):
            if cell_text(sheet.cell_value(index, 0)) != name:
                continue
            applicability = cell_text(sheet.cell_value(index, school_column))
            if not applicability:
                continue
            entry = {
                "code": cell_text(sheet.cell_value(index, 1)),
                "label": cell_text(sheet.cell_value(index, 2)),
                "applicability": applicability,
            }
            if name == "RAUJ":
                entry["district"] = cell_text(sheet.cell_value(index, 7))
            entries.append(entry)
        if len(entries) != len({entry["code"] for entry in entries}):
            parser.error(f"Duplicitní kódy v listu {name}.")
        lists[name] = {
            "source_note": cell_text(sheet.cell_value(1, 0)),
            "entries": entries,
        }
    result = {
        "profile_id": "cz_ss_026",
        "reference_date": "2026-09-30",
        "source_url": "https://sberdat.uiv.cz/login/ciselniky/ciselniky.xls",
        "source_sha256": SOURCE_SHA256,
        "source_updated_on": "2026-08-25",
        "lists": lists,
    }
    args.output.write_text(
        json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n"
    )


if __name__ == "__main__":
    main()
