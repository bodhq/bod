"""vyber vydani, interaktivni volby a nasazeni do jedne skolni instalace."""

from dataclasses import dataclass
from pathlib import Path

from . import DEPLOY_ROOT, console
from .installation import Installation, doctor, prepare, school_domain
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


@dataclass(frozen=True)
class Deployment:
    school: Installation
    release: Release
    bundle: Path | None = None

    @classmethod
    def open(
        cls,
        school: Installation,
        *,
        catalog: Path | None = None,
        bundle: Path | None = None,
    ) -> "Deployment":
        if catalog is None:
            catalog = (bundle or DEPLOY_ROOT) / "release.json"
        return cls(school, Release(catalog), bundle)

    @classmethod
    def for_modules(
        cls, school: Installation, bundle: Path | None = None
    ) -> "Deployment":
        # pridani agendy nema samo povysit skolu na verzi noveho spravce
        installed = school.root / "release.json"
        if bundle is None and installed.is_file():
            return cls.open(school, catalog=installed)
        return cls.open(school, bundle=bundle)

    def installed_modules(self) -> list[str]:
        if not self.school.images.exists():
            return []
        manifest = self.school.installed_state()
        return self.release.selection(",".join(manifest["modules"]) or "none")

    def export(self, destination: Path, modules: str) -> None:
        # export se ridi vybranym vydanim a nezavisi na agendach mistni skoly
        names = self.release.selection(modules)
        with console.step("export", "Příprava offline vydání"):
            self.release.export(destination, names, self.school.root / "cache/oras")
        console.field("bundle", str(destination), "Vydání")
        console.outcome("Offline vydání je připravené.")

    def install(
        self, modules: str | None, *, domain: str | None, proxy: bool | None, yes: bool
    ) -> None:
        if (self.school.root / ".initialized").exists():
            raise ValueError("Instalace už existuje. Použij bod update.")

        if modules is None and console.interactive():
            modules = choose_modules(self.release)
        names = self._selection(modules)
        self._show_selection(modules, names, self.installed_modules())
        domain, proxy = installation_options(self.school, domain, proxy, yes=yes)
        self._activate(names, updating=False, domain=domain, proxy=proxy)

    def update(self, modules: str | None) -> None:
        self._activate(self._selection(modules), updating=True)

    def add_modules(self, requested: list[str]) -> None:
        previous = self.installed_modules()
        names = self.release.selection(",".join([*previous, *requested]))
        self._show_selection(",".join(requested), names, previous)
        changed = self._activate(names, updating=True)
        console.outcome(
            "Agendy jsou přidané."
            if changed
            else "Vybrané agendy už jsou nainstalované."
        )

    def _selection(self, value: str | None) -> list[str]:
        if value is not None:
            return self.release.selection(value)
        # nova instalace nabidne vse, aktualizace zachova i samotne jadro
        if (self.school.root / "release.json").exists():
            return self.installed_modules()
        return self.release.selection("all")

    def _show_selection(
        self, value: str | None, names: list[str], previous: list[str]
    ) -> None:
        if value is None or value == "all":
            requested = names
        elif value == "none":
            requested = []
        else:
            parts = (part.strip() for part in value.split(","))
            requested = list(dict.fromkeys(part for part in parts if part))
        dependencies = [
            name for name in names if name not in requested and name not in previous
        ]
        console.field("root", str(self.school.root), "Instalace")
        console.field("requested_modules", requested, "Vybráno")
        console.field("dependencies", dependencies, "Nové závislosti")
        if not names:
            console.notice("Instaluje se samotné jádro.")

    def _activate(
        self,
        names: list[str],
        *,
        updating: bool,
        domain: str | None = None,
        proxy: bool | None = None,
    ) -> bool:
        with console.step("environment", "Ověření prostředí"):
            doctor(self.school.root)
        prepare(self.school.root, DEPLOY_ROOT)
        with self.school.lock():
            # od vyberu agend mohl jiny spravce zmenit sestavu
            if self.school.images.exists():
                self.release.check_upgrade(self.school.installed_state(), names)
            runtime = self.release.prepare(self.school.root, names, offline=self.bundle)
            return self.school.activate(
                self.release,
                runtime,
                offline=self.bundle is not None,
                updating=updating,
                domain=domain,
                proxy=proxy,
            )
