"""Extract only applicable secondary-school codes from the pinned MŠMT workbook."""

import hashlib
import json
import sys
from pathlib import Path

import xlrd

source = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(source).hexdigest() != (
    "0256ef6dc0308373ef4cc6f0e01d27f9e63497ff0d06d80b2d2c33e07ace05b2"
):
    raise ValueError("Unexpected code list workbook")
book = xlrd.open_workbook(file_contents=source)
codes = {}
for name in ("NAZP", "RAIP", "RAPP", "RATT", "RAZN", "RAZP"):
    sheet = book.sheet_by_name(name)
    if sheet.cell_value(3, 4).strip() != "SŠ":
        raise ValueError(name)
    codes[name] = [
        sheet.cell_value(i, 1)
        for i in range(4, sheet.nrows)
        if sheet.cell_value(i, 0) == name and sheet.cell_value(i, 4).strip()
    ]
print(json.dumps(codes, separators=(",", ":")))
