---
title: CI a vydávání
description: Od kontroly změny po platformní balíčky, attestace a nové vydání.
---

# CI a vydávání

GitHub zajišťuje kontroly a vydání, GitLab je školní mirror a sestavuje PDF.
Workflow volá stejné příkazy `pnpm` jako vývojář. Závislosti zamykají uv a pnpm.
`scripts/ci.py` řeší metadata PR a výběr ovlivněných jobů. Formát nových
commitů kontroluje `scripts/commit_conventions.py`, společný pro lokální
hooky a krátký PR job. Pravidla a zapnutí hooků popisuje
kořenový `CONTRIBUTING.md`.

Pull request spouští jen části ovlivněné změnou. Python a web se kontrolují
paralelně, každý pouze se svým toolchainem. Změna npm locku nespouští backendové
testy; změna testu nebo kódu agendy nesestavuje obraz jádra. Dokumentace
a školní PDF nástroje nesestavují aplikaci. Úprava názvu PR spustí jen krátký
workflow `pull-request.yml`, nerestartuje rozběhnuté kontroly kódu.

Backendové unit testy běží přes pytest-xdist ve dvou procesech s oddělenými
databázemi a dočasnými adresáři; pytest-cov slučuje pokrytí do stejného limitu.
PostgreSQL a Redis scénáře mají vlastní integrační job a neopakují se v unit
jobu. Lokální `pnpm test` zůstává standardně sériové; stejný paralelní režim
lze zvolit pomocí `PYTEST_ADDOPTS="-n 2 -m 'not postgres and not redis'"`.

Pro pilotní řadu 0.2.x sleduje pytest-cov host API, jádro a agendy Škola,
Učebny, Rozvrh a Třídnice. Testy ostatních agend se spouštějí také, ale do
procenta pokrytí se zatím nezapočítávají. Rozsah určuje
[`pyproject.toml`](../../../pyproject.toml).

Minimální pokrytí sledovaných balíčků je dočasně 50 % místo
cílových 80 %. Výjimka umožňuje pilotní vydávání při doplňování regresních
testů nově rozšířeného API; platí pro celou testovanou sadu v repozitáři,
nejen pro studentské nasazení. Testy i měření pokrytí zůstávají povinné.
Naměřených 58,16 % není dokladem úplného ověření ani produkční připravenosti.
Cílem zůstává 80 %; před vydáním mimo pilotní řadu je nutné výjimku
znovu posoudit a doložit aktuální pokrytí.

Při vydání se navíc prověří uzamčené Python runtime závislosti přes pip-audit
a npm závislosti přes `pnpm audit --audit-level high`. Audit exportuje hashované
requirements z `uv.lock`, neinstaluje další knihovny do aplikace a při nálezu
blokuje navazující vydání. Běžné PR tyto síťové kontroly neopakují.

Balíčky agend se sestavují paralelně bez instalace backendových runtime
a testovacích knihoven. Na release každá agenda dostane nativní
amd64 a arm64 wheelhouse; frontend jádra se sestavuje jednou. Jádro API se sestavuje jednou pro danou
architekturu. Neexistuje matice kombinací modulů ani obraz API/web pro každou
sestavu. Job `check` shrnuje výsledek všech relevantních kontrol; chyba nebo
zrušený podřízený job nemůže dát zelený výsledek.

## Release

1. Nastav `deploy/VERSION` a verze změněných balíčků. API a web jedné agendy
   mají stejnou verzi; manifesty deklarují skutečné závislosti. Rozhoduje obsah
   výsledného OCI balíčku, nejen změny API. Také změna sdíleného frontendového
   SDK může změnit sestavený web agendy a vyžadovat novou verzi. Publikování
   odmítne přepsat existující verzi odlišným obsahem.
2. Po kontrole změn vytvoř tag odpovídající `deploy/VERSION`.
3. CI sestaví jádro na nativních amd64/arm64 runnerech a publikuje multiarch
   obraz `ghcr.io/bodhq/bod/api`.
4. Nezávisle sestaví wheels a frontendové balíčky. ORAS je publikuje jako OCI
   artefakty pod tagy v existujícím veřejném repozitáři `ghcr.io/bodhq/bod/web`.
5. OCI index spojí varianty agendy. Katalog `release.json` připne všechny artefakty na digest. Instalační
   binární soubory obsahují tento katalog, ORAS, licence a Compose šablony.
6. CI připraví draft GitHub release s instalátory pro amd64/arm64 a glibc/musl,
   bootstrap skriptem, katalogem a kontrolními součty. Zveřejnění draftu je
   poslední krok po ověření dostupnosti artefaktů.

Školní instalace nepoužívá zdrojový checkout ani sestavování. Offline vydání
připraví `bod export` ze stejných publikovaných artefaktů pro zvolenou
architekturu. Není nutné předem publikovat archivy všech kombinací modulů.

## Lokálně

```sh
pnpm install --frozen-lockfile
pnpm dev:setup
pnpm lint
pnpm typecheck
scripts/run uv run --all-packages python -m scripts.packages build school
```

Lint a typy mají vlastní příkazy. `pnpm test` spouští jednotkové sady,
`pnpm test:e2e` scénáře prohlížeče. `pnpm build` sestaví produkční frontend.

Instalátory sestavuje `scripts/run python3 -m scripts.packages installer --arch arm64 --libc musl`
(nebo `amd64` a `gnu`). Docker dodá sestavovací toolchain; výsledky patří do
`dist`. Školní správce používá hotový binární instalátor.

Po sestavení katalogu release ověří instalaci jádra, přidání agend,
přihlášení přes HTTPS, aktualizaci, zálohu a obnovu na obou Linux architekturách.
Tento job se do registry nepřihlašuje: ověřuje dostupnost stejnou cestou jako
škola bez GitHub účtu. Instalátory se mezitím sestavují paralelně; draft vydání
čeká na úspěch obou větví. Katalog přebírá jen malé JSON soubory s digesty;
už publikované OCI balíčky se nepřenášejí znovu přes GitHub artifacts. Pro
katalog se neinstaluje Node ani aplikační backend.

API i instalátory používají standardní BuildKit cache přes
`docker/build-push-action`, oddělenou podle architektury a u instalátorů také
libc. Nástroje pro PyInstaller se sestavují před kopírováním měnícího se kódu.
Export cache má limit dvě minuty a jeho výpadek nezneplatní úspěšné sestavení.
Instalační soubory, kontrolní součty i offline ověření binárky vznikají ve
stejném Docker buildu pro lokální vývoj i CI.

První běh nebo cache miss stále vyžaduje stažení závislostí. GitHub cache má
pravidla viditelnosti podle větve a tagu; samotný název cache nezaručuje její
dostupnost v dalším vydání.

Release přidává [GitHub attestace původu](https://github.com/actions/attest)
platformních OCI balíčků, katalogu a hotových instalátorů. Podepisování používá
OIDC identitu workflow; repozitář neukládá soukromý podpisový klíč. Modulové
API balíčky skenuje Syft přes oficiální Anchore akci z nainstalovaných wheel
metadat do SPDX. Webový build dodává CycloneDX seznam skutečně zabalených
knihoven přes `rollup-plugin-sbom`.
Oba seznamy mají vlastní attestaci a vydání je přikládá v `sbom.tar.gz`.
SBOM není součástí identity balíčku, aby čas skenování neměnil neměnnou verzi.
SBOM a provenance obrazu API generuje také BuildKit. Podepisování a skenování
backendu se provádí pouze při vydání. Frontendový seznam vzniká při sestavení
balíčku přímo z grafu bundleru.

Kontrola před deploymentem ověří podpis katalogu včetně identity workflow
a tagu. Po sestavení se každá instalační binárka spustí bez sítě na své libc
baseline (Rocky Linux 8 nebo Alpine), načte vestavěný katalog a ověří se její
attestace. Po úspěchu těchto kontrol vznikne draft release.
