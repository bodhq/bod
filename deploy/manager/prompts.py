"""otazky pri prvni instalaci a kontrola odpovedi."""

from . import console
from .installation import Installation, school_domain
from .release import Release


def choose_modules(release: Release) -> str:
    catalog = release.modules
    identifiers = release.selection("all")
    console.notice("Dostupné agendy:")
    for number, name in enumerate(identifiers, start=1):
        title = catalog[name]["title"]
        if not release.web_enabled(name):
            title += " (bez webového rozhraní)"
        console.notice(f"  {number}. {title}")
    answer = input("Vyber čísla oddělená čárkou (0 = jádro, Enter = vše): ").strip()
    if not answer:
        return "all"
    if answer == "0":
        return "none"
    values = [part.strip() for part in answer.split(",")]
    if any(
        not value.isdigit() or not 1 <= int(value) <= len(identifiers)
        for value in values
    ):
        raise ValueError("Zvol čísla dostupných agend.")
    return ",".join(identifiers[int(value) - 1] for value in values)


def installation_options(
    installation: Installation, domain: str | None, proxy: bool | None, *, yes: bool
) -> tuple[str | None, bool | None]:
    if installation.config.exists():
        console.notice("Pokračuji se stávající konfigurací instalace.")
        return domain, proxy
    interactive = console.interactive()
    if not domain:
        if not interactive:
            raise ValueError("Bez interaktivního terminálu zadej doménu přes --domain.")
        domain = input("Doména školy, například bod.skola.cz: ")
    domain = school_domain(domain)
    if proxy is None and interactive:
        choice = (
            input("HTTPS: [1] automaticky přes Caddy, [2] školní proxy (1): ").strip()
            or "1"
        )
        if choice not in {"1", "2"}:
            raise ValueError("Zvol 1 pro automatické HTTPS nebo 2 pro školní proxy.")
        proxy = choice == "2"
    console.field("url", f"https://{domain}", "Adresa")
    console.notice(
        "HTTPS zajišťuje školní proxy."
        if proxy
        else "HTTPS zajistí Caddy na portech 80/443."
    )
    if (
        interactive
        and not yes
        and input("Pokračovat? [ano/ne]: ").strip().lower() != "ano"
    ):
        raise ValueError("Instalace nebyla potvrzena.")
    return domain, proxy
