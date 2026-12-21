---
title: CI a vydávání
description: Od kontroly změny po platformní balíčky, attestace a nové vydání.
---

# CI a vydávání

GitHub zajišťuje kontroly a vydání, GitLab je školní mirror a sestavuje PDF.
Workflow volá stejné příkazy `pnpm` jako vývojář. Závislosti zamykají uv a pnpm.
V [scripts/ci.py](../../../scripts/ci.py) vybírá `ChangeSet` kontroly podle
změněných souborů a manifestů agend. Při vydání nebo chybě porovnání v Gitu
proběhnou všechny kontroly. Funkce `build_matrices` určuje kombinace balíčků,
architektur a variant správce pro sestavení i nasazení.

Formát nových commitů kontroluje `scripts/commit_conventions.py`, společný pro lokální
hooky a krátký PR job. Pravidla a zapnutí hooků popisuje
kořenový `CONTRIBUTING.md`.

Pull request spouští jen části ovlivněné změnou. Python a web se kontrolují
paralelně, každý pouze se svými nástroji. Změna `pnpm-lock.yaml` nespouští
testy API. Změna testu nebo zdrojového kódu agendy nesestavuje obraz jádra. Dokumentace
a školní PDF nástroje nesestavují aplikaci. Úprava názvu PR spustí jen krátký
workflow `pull-request.yml`, nerestartuje rozběhnuté kontroly kódu.

Jednotkové testy API běží přes pytest-xdist ve dvou procesech s oddělenými
databázemi a dočasnými adresáři. Pytest-cov vyhodnotí společné pokrytí.
Scénáře pro PostgreSQL a Redis běží pouze v samostatné integrační úloze.
Místní `pnpm test` spouští testy API sériově. Stejný paralelní režim jako v CI
lze zvolit pomocí `PYTEST_ADDOPTS="-n 2 -m 'not postgres and not redis'"`.

Pro pilotní řadu 0.2.x sleduje pytest-cov host API, jádro a agendy Škola,
Učebny, Rozvrh a Třídnice. Testy ostatních agend se spouštějí také, ale do
procenta pokrytí se zatím nezapočítávají. Rozsah určuje
[`pyproject.toml`](../../../pyproject.toml).

Pro pilotní řadu platí dočasný práh 50 % pro sledované balíčky.
Před dalším vydáním mimo pilotní řadu znovu posuďte hranici vůči
cílovým 80 % podle aktuálních výsledků CI.

Při vydání se navíc prověří uzamčené Python runtime závislosti přes pip-audit
a npm závislosti přes `pnpm audit --audit-level high`. Audit exportuje hashované
requirements z `uv.lock`, neinstaluje další knihovny do aplikace a při nálezu
blokuje navazující vydání. Běžné PR tyto síťové kontroly neopakují.

Pro pull request se dotčené balíčky sestavují v jednom prostředí pro amd64.
Změny webu dokumentace spouštějí kontrolu Astro a sestavení nápovědy.

Ruční spuštění CI provede kontroly bez publikování. Právo zapisovat do
registru mají pouze úlohy vydání při pushi verzovaného tagu.

Při vydání se balíčky sestavují paralelně pro amd64 a arm64 bez instalace
vývojových závislostí API. Web jádra vzniká jednou, obraz API jednou pro
každou architekturu. Úloha `check` shrnuje výsledky všech příslušných kontrol.

## Revize zdrojových souborů

[Web nápovědy](../../../apps/docs/src/repository.ts) používá pro odkazy do
kódu revizi z `VERCEL_GIT_COMMIT_SHA`. Při místním sestavení ji zjistí
z `HEAD`. Pokud sestavujete archiv bez údajů o revizi a bez Gitu, odkazy
vedou do větve `main`. Místní změny uvidíte na GitHubu až po odeslání commitu.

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
6. Úloha `deployment` nasadí sestavu přímo z registru pro každou architekturu.
   Pro každou variantu instalátoru navíc použije export popsaný níže.
   Při selhání některého průchodu se návrh vydání nevytvoří.
7. CI připraví draft GitHub release s instalátory pro amd64/arm64 a glibc/musl,
   bootstrap skriptem, katalogem a kontrolními součty. Zveřejnění draftu je
   poslední krok po ověření dostupnosti artefaktů.

Školní instalace nepoužívá zdrojový checkout ani sestavování. Offline vydání
připraví `bod export` ze stejných publikovaných artefaktů pro zvolenou
architekturu. Není nutné předem publikovat archivy všech kombinací modulů.

### Jak číst výsledky nasazení

Řádky s názvem binárky používají instalační soubor ze stejného běhu CI.
Po stažení se kontroluje součet SHA-256 a doklad původu pro daný tag a workflow.
Správce běží ve stejném základním obrazu jako při sestavení. Příkaz
`bod export` přečte vestavěný katalog a připraví všechny agendy pro danou
architekturu. Export vyžaduje připojení k registru a přístup k Dockeru
jednorázového runneru. Balíček zůstává na tomto runneru. Samostatný krok
`docker image load` načte `images.tar` i v případě, že všechny provozní obrazy
už jsou místně dostupné a správce by načtení přeskočil.

V obou případech provede `tests.deploy.smoke` aktivaci jádra, přidání agend,
aktualizaci, zálohu a obnovu. Při použití `--bundle` získá balíčky z exportu.
Aktivaci provádí přímo přes Python. Při záloze v tomto režimu správce
vyžaduje místní obraz API. Při obnově použije stejný export a chybějící
obrazy načte z jeho archivu. Na runneru ale mohou zůstat obrazy z exportu.
Úspěšný výsledek proto sám o sobě nedokládá načtení všech obrazů na prázdném
serveru, instalaci přes `install.sh` ani výměnu správce.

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

## Co ověřuje CI před vydáním

Úloha `deployment` volá přímo správce instalace v Pythonu. Na amd64 i arm64
ověřuje instalaci jádra, přidání agend, přihlášení přes HTTPS, aktualizaci,
zálohu a obnovu. Do registru se nepřihlašuje, takže potřebuje veřejně dostupné
balíčky. Tento průchod nezahrnuje spuštění `install.sh` ani instalaci školy
přes zabalený příkaz `bod install`.

Úloha `installer` sestaví každou kombinaci architektury a knihovny libc.
V čistém obrazu bez sítě porovná údaj `bod --version` se souborem `version.txt`
a načte vestavěný katalog přes `bod modules list`. Ověří původ binárky,
kontrolního součtu, instalačního skriptu a verze.

Před vytvořením návrhu vydání úloha `release` zpracuje čtyři výstupy odděleně.
Pro každý porovná skript se zdrojovým `deploy/install.sh`, verzi s tagem
a soubor `.sha256` s nově vypočteným součtem a názvem binárky.
Chybějící nebo rozdílný soubor vydání zastaví. Při ručním převzetí ještě
ověřte stažení pro konkrétní server, instalaci z binárky a
[obnovu v odděleném prostředí](../operations/deployment.md#zkouška-obnovy).

Pro sestavení katalogu stačí malé JSON soubory s digesty. Už publikované
OCI balíčky se nepřenášejí přes GitHub artifacts. Pro katalog se neinstaluje
Node ani aplikační backend.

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

Před instalací v CI se ověří původ katalogu včetně identity workflow
a tagu. Pro glibc se binárka sestavuje a ověřuje na Rocky Linuxu 8,
pro musl na Alpine.

## Licence webu

Vite přidá do kořene každého `web.tar.gz` kopii licence projektu
(`license.txt`) a přehled licencí přibalených závislostí
(`third-party-licenses.txt`). Správce tyto soubory rozbalí spolu s aplikací.
U hostitele jsou dostupné přímo pod `/`, u agendy pod
`/modules/<id>/<verze>/`. Licence písma je na `/fonts/OFL.txt`.

Při změně závislostí porovnejte názvy a verze s `sbom/web.cdx.json` ze
stejného sestavení s `BOD_SBOM=1`. Zkontrolujte i obsah oznámení. Vite může
u balíčku bez licenčního souboru vypsat jen identifikátor licence.
U samostatně kopírovaných souborů zkontrolujte původ, podmínky šíření
a případná další povinná oznámení zvlášť.
