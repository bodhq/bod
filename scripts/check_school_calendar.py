"""Porovná veřejné zdroje českého kalendáře bez přístupu k datům školy."""

import argparse
import hashlib
import json
import re
from datetime import date, timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, build_opener

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "modules/timetable/web/src/preparation/calendar/czech-terms.json"
BASELINE = ROOT / "scripts/school-calendar-sources.json"
MAX_BYTES = 5 * 1024 * 1024


def digest(data):
    return hashlib.sha256(data).hexdigest()


def validate_url(url):
    address = urlsplit(url)
    if address.scheme != "https" or address.netloc not in {
        "msmt.gov.cz",
        "ppropo.mpsv.cz",
    }:
        raise ValueError("Nepovolený zdroj")


class OfficialRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        validate_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url):
    validate_url(url)
    with build_opener(OfficialRedirect).open(url, timeout=20) as response:
        data = response.read(MAX_BYTES + 1)
    if not data or len(data) > MAX_BYTES:
        raise ValueError("Neočekávaná velikost dokumentu")
    return data


class Article(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.links = []
        self.ignore = False

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style"}:
            self.ignore = True
        if tag == "a":
            link = dict(attrs).get("href") or ""
            if re.search(r"organizace[-_]skolniho[-_]roku.*\.pdf", link, re.I):
                self.links.append(link)

    def handle_endtag(self, tag):
        if tag in {"script", "style"}:
            self.ignore = False

    def handle_data(self, data):
        if not self.ignore:
            self.parts.append(data)


def sections(text, labels):
    result = {}
    for name, start, end in labels:
        _, marker, tail = text.partition(start)
        content, stop, rest = tail.partition(end)
        text = end + rest
        if not marker or not stop or not content.strip():
            raise ValueError(f"Chybí část {name}")
        result[name] = {
            "sha256": digest(content.strip().encode()),
            "numbers": [int(n) for n in re.findall(r"\b\d{1,4}\b", content)],
        }
    return result


def district_digest(groups):
    return digest(json.dumps([sorted(group) for group in groups]).encode())


def inspect_source(key, url, groups):
    data = fetch(url)
    if key.isdigit():
        if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-2048:]:
            raise ValueError("Chybí platný soubor PDF")
        from school_calendar_pdf import read_schedule

        return {
            "pdf": digest(data),
            "districts": district_digest(groups),
            "terms": read_schedule(data, int(key), groups),
        }
    article = Article()
    article.feed(data.decode("utf-8"))
    text = " ".join(" ".join(article.parts).split())
    if key == "law":
        return sections(
            text,
            [
                ("statni", "Dny 1. leden", "Ostatní svátky"),
                ("ostatni", "Ostatními svátky jsou", "Významné dny"),
            ],
        )
    result = sections(
        text.partition("Vyučování ve školním roce")[2],
        [
            ("podzim", "Podzimní prázdniny", "Vánoční prázdniny"),
            ("vanoce", "Vánoční prázdniny", "Vysvědčení"),
            ("pololeti", "pololetní prázdniny", "Jarní prázdniny"),
            ("jaro", "Jarní prázdniny", "Velikonoční prázdniny"),
            ("velikonoce", "Velikonoční prázdniny", "Hlavní prázdniny"),
            ("leto", "Hlavní prázdniny", "Vyučování"),
        ],
    )
    if not article.links:
        raise ValueError("Na stránce není odkaz na školní rok")
    result["documents"] = sorted({urljoin(url, path) for path in article.links})
    return result


def validate_calendar(config):
    groups = config["groups"]
    districts = sum(groups, [])
    if len(set(districts)) != len(districts) or len(districts) != 133:
        raise ValueError("Neúplné nebo duplicitní okresy a městské části")
    for key, year in config["schedules"].items():
        spring = sorted(date.fromisoformat(d) for d in year["springStarts"])
        if (
            len(spring) != len(groups)
            or spring[0].weekday() != 0
            or any(
                day != spring[0] + timedelta(weeks=i) for i, day in enumerate(spring)
            )
        ):
            raise ValueError(f"Nesouvislé týdny jarních prázdnin {key}")
        easter = date.fromisoformat(year["easterThursday"])
        if easter.weekday() != 3 or easter.year != int(key) + 1:
            raise ValueError(f"Neplatný velikonoční čtvrtek {key}")


def compare_schedules(config, sources):
    different = False
    for key, year in config["schedules"].items():
        source = sources.get(key, {})
        expected = source.get("terms", {})
        if not expected or year["source"] != source.get("url"):
            print(f"{key}: chybí odpovídající dokument")
            different = True
            continue
        if source.get("districts") != district_digest(config["groups"]):
            print(f"{key}: jiné rozdělení okresů nebo částí Prahy")
            different = True
        for field in sorted((year.keys() | expected.keys()) - {"source"}):
            if year.get(field) != expected.get(field):
                print(
                    f"{key} {field}: plán {year.get(field)}, PDF {expected.get(field)}"
                )
                different = True
    return different


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--candidate", type=Path)
    parser.add_argument(
        "--offline", action="store_true", help="Porovnat s přijatými termíny bez sítě"
    )
    args = parser.parse_args()
    if args.offline and args.candidate:
        parser.error("Návrh vyžaduje kontrolu živých zdrojů.")
    config = json.loads(DATA.read_text())
    validate_calendar(config)
    sources = {key: config[key] for key in ("index", "law")}
    sources.update({key: v["source"] for key, v in config["schedules"].items()})
    previous = json.loads(BASELINE.read_text()) if BASELINE.exists() else {}
    if args.offline:
        if any(previous.get(k, {}).get("url") != url for k, url in sources.items()):
            raise SystemExit("Zdroj se liší od poslední kontroly.")
        if set(sources) != set(previous) or compare_schedules(config, previous):
            raise SystemExit("Data neodpovídají ověřeným ročníkům.")
        print("Ověřené ročníky odpovídají datům aplikace.")
        return
    current = {}
    for key, url in sources.items():
        try:
            current[key] = {"url": url, **inspect_source(key, url, config["groups"])}
        except (OSError, ValueError) as error:
            print(f"{key}: zdroj nelze ověřit ({type(error).__name__})")
            continue
        old = previous.get(key, {})
        changed = [
            k
            for k in sorted(old.keys() | current[key].keys())
            if old.get(k) != current[key].get(k)
        ]
        print(key, ", ".join(changed) if changed else "OK")
        for field in changed:
            if field in {"pdf", "url", "documents", "terms", "districts"}:
                continue
            before = old.get(field, {}).get("numbers", [])
            after = current[key].get(field, {}).get("numbers", [])
            if before != after:
                print(f"  {field}: {before} -> {after}")
    if len(current) != len(sources):
        raise SystemExit(
            "Neúplná kontrola. Původní termíny zůstávají platné v aplikaci."
        )
    if args.candidate:
        if args.candidate.resolve() in {BASELINE, DATA}:
            raise SystemExit("Návrh musí být samostatný soubor.")
        args.candidate.write_text(
            json.dumps(current, indent=2, ensure_ascii=False) + "\n"
        )
    if compare_schedules(config, current):
        raise SystemExit("Rozpor mezi aplikací a dokumentem MŠMT.")
    if previous != current:
        raise SystemExit("Zdroje se změnily. Zkontrolujte termíny před přijetím změn.")


if __name__ == "__main__":
    main()
