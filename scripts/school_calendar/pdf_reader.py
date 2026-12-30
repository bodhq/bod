"""Porovnání údajů plánu s termíny a územním členěním v PDF MŠMT."""

import re
from datetime import date, timedelta
from io import BytesIO

from pypdf import PdfReader

MONTHS = [
    "ledna",
    "února",
    "března",
    "dubna",
    "května",
    "června",
    "července",
    "srpna",
    "září",
    "října",
    "listopadu",
    "prosince",
]
WRITTEN_DATE = re.compile(r"(\d{1,2})\.(" + "|".join(MONTHS) + r")(\d{4})?")
WEEK = re.compile(r"(\d{1,2})\.(\d{1,2})\.[–-](\d{1,2})\.(\d{1,2})\.(\d{4})")


def between(text, start, end):
    section, marker, _ = text.partition(start)[2].partition(end)
    if not marker or not section:
        raise ValueError(f"Nelze určit část {start}")
    return section


def dates(text, start, end, year):
    matches = WRITTEN_DATE.findall(between(text, start, end))
    return [
        date(int(explicit or year), MONTHS.index(month) + 1, int(day)).isoformat()
        for day, month, explicit in matches
    ]


def spring_starts(text, groups):
    table = between(text, "městaPrahy", "Poznámky:")
    notes = between(text, "Poznámky:", "Velikonočníprázdniny")
    boroughs = {
        key: between(notes, key + "jsouměstskéčásti:", ".").split(",")
        for key in ("Praha1až5", "Praha6až10")
    }
    starts = {}
    rows = list(WEEK.finditer(table))
    if len(rows) != len(groups) or rows[0].start() != 0:
        raise ValueError("Neznámá struktura tabulky jarních prázdnin")
    for i, row in enumerate(rows):
        day, month, last, last_month, year = map(int, row.groups())
        first = date(year, month, day)
        if date(year, last_month, last) != first + timedelta(days=6):
            raise ValueError("Jarní prázdniny nemají délku jednoho týdne")
        stop = rows[i + 1].start() if i + 1 < len(rows) else len(table)
        for label in table[row.end() : stop].split(","):
            for name in boroughs.get(label, [label]):
                if not name or name in starts:
                    raise ValueError("Nejednoznačné sídlo školy v PDF")
                starts[name] = first.isoformat()
    result = []
    for group in groups:
        assigned = {starts.pop("".join(name.split()), None) for name in group}
        if len(assigned) != 1 or None in assigned:
            raise ValueError("Rozdělení okresů nebo částí Prahy nesouhlasí s PDF")
        result.append(assigned.pop())
    if starts:
        raise ValueError("V kalendáři chybí okresy nebo části Prahy")
    return result


def read_schedule(data, year, groups):
    pdf = PdfReader(BytesIO(data))
    # extrakce muze rozdelit i slovo nebo letopocet uprostred
    text = "".join("".join(page.extract_text() for page in pdf.pages).split())
    autumn = dates(text, "Podzimníprázdniny", "Vánočníprázdniny", year)
    winter_start, winter_end = dates(text, "Vánočníprázdniny", "Vyučování", year)
    (midyear,) = dates(text, "pololetníprázdniny", "Jarníprázdniny", year + 1)
    (easter,) = dates(text, "Velikonočníprázdniny", "Vyučování", year + 1)
    summer_start, summer_end = dates(text, "Hlavníprázdniny", "Vyučování", year + 1)
    if not autumn or any(not day.startswith(f"{year}-") for day in autumn):
        raise ValueError("Chybí podzimní termíny pro zadaný ročník")
    return {
        "autumn": autumn,
        "christmasStart": winter_start,
        "christmasEnd": winter_end,
        "midyear": midyear,
        "springStarts": spring_starts(text, groups),
        "easterThursday": easter,
        "summerStart": summer_start,
        "summerEnd": summer_end,
    }
