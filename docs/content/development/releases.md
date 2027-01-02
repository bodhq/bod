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

Hook `commit-msg` předá soubor zprávy příkazu `message`. Hook `pre-push`
předává jméno vzdáleného repozitáře a seznam aktualizovaných referencí
příkazu `pre-push`. Na GitHubu kontroluje příkaz `range` nové commity
mezi základní a koncovou revizí. Větev a titulek kontroluje
`python3 -m scripts.ci metadata` s proměnnými `BOD_BRANCH`, `BOD_TITLE` a `BOD_BODY`.

Příkaz `python3 scripts/checks.py unit --suite metadata` zopakuje rychlé
kontroly pull requestu bez instalace závislostí aplikace. Na dočasném
repozitáři porovná chování obou hooků a kontroly rozsahu commitů.
Ověří také výběr úloh a úplnost [přehledu příkazů](setup.md#přehled-příkazů-z-kořene).
Běží i u změn dokumentace bez testů API. Návratový kód odlišný od nuly
znamená neúspěch kontroly.

### Místní kontrola před vydáním

Pro výběr úloh podle commitů spusťte z kořene repozitáře
`BOD_BASE=origin/develop python3 -m scripts.ci scope`. Git porovnává
zadanou revizi s HEAD. Nezahrne necommitované změny. Bez dostupné
základní revize se vybere plná sada. Pro místní kontrolu matice vydání
použijte následující příkazy v Bashi s Pythonem 3.11 nebo novějším a jq.

```bash
set -eo pipefail
BOD_RELEASE=true BOD_VERSION="$(cat deploy/VERSION)" python3 -m scripts.ci scope
python3 -m scripts.packages preview | python3 -m scripts.packages modules-table
```

První příkaz ověří verzi instalátoru a vypíše plán sestavení. Druhý
ověří shodu verzí jádra a agend a z manifestů v pracovním stromu vykreslí
tabulku pro poznámky k vydání. Oba fungují bez přístupu do registru.
Výsledný katalog s otisky vzniká až po publikaci balíčků.

### Ověření přenosu balíčku

Po vygenerování klienta a instalaci závislostí webu můžete místně zopakovat
přípravu balíčku hostitele. Sestavení přepíše jeho předchozí výstupy.
Příkazy nevyžadují přihlášení do registru.

```bash
set -e
scripts/run python3 -m scripts.packages build core-web --arch any
scripts/run python3 -m scripts.packages checksums core-web --arch any
scripts/run python3 -m scripts.packages checksums core-web --arch any --check
```

První kontrola uloží do `dist/staged.sha256` seznam souborů jednoho balíčku
a soupisů závislostí s otisky SHA-256. Pro každou architekturu používá CI
samostatný pracovní adresář. Po přenosu spusťte pouze variantu `--check`,
která původní seznam nepřepisuje. Při chybějícím, přidaném nebo změněném
souboru vrátí chybu. U agendy použijte její název a `amd64` nebo `arm64`.
Před vytvořením seznamu musí být připraven také soupis `api.spdx.json`
z kroku Syft v úloze `build-packages`. Agendy bez webu nevyžadují webový archiv
ani webový soupis.

Příkaz `scripts/run python3 scripts/checks.py unit --suite tooling` prověří
opakované zabalení stejných vstupů a chování při chybě přenosu na fiktivních
datech. Komunikaci s registrem v těchto testech nahrazují místní odpovědi.

### Kontrola instalátoru před sestavením

Z kořene repozitáře spusťte `python3 scripts/checks.py infra`. Potřebujete
shell sh, Docker s Compose a Buildx. Spouštěč postupně ověří syntaxi
`deploy/install.sh`, strukturu `deploy/compose.yml` a cílovou fázi
`artifact` v Dockerfile správce. Při chybě se zastaví a vrátí neúspěšný stav.

Compose ověřuje cesty svazků a další povinné hodnoty na fiktivní konfiguraci.
Nepřebírá údaje školy z prostředí terminálu ani z místního souboru `.env`.
Buildx může stáhnout metadata základních obrazů. Kontrola nespouští
kontejnery a neověřuje skutečnou instalaci. Dockerfile API můžete zkontrolovat
samostatně přes `docker buildx build --check -f apps/api/Dockerfile .`.

### Výběr a výsledky kontrol

Pull request spouští jen části ovlivněné změnou. Python a web se kontrolují
paralelně, každý pouze se svými nástroji. Změna `pnpm-lock.yaml` nespouští
testy API. Změna testu nebo zdrojového kódu agendy nesestavuje obraz jádra. Dokumentace
a školní PDF nástroje nesestavují aplikaci. Úprava názvu PR spustí jen krátký
workflow `pull-request.yml`, nerestartuje rozběhnuté kontroly kódu.
Tento postup ověří pravidla commitů a výběr úloh bez instalace závislostí API.
Celá sada nástrojů má vlastní krok v úloze `api`. Samotná změna katalogu hlášení
`scripts/quality/messages.json` vyvolá kontroly API a webu bez sestavení obrazů a balíčků.
Úprava manifestu agendy ověří sestavení všech balíčků kvůli sdílení modulů.

Spouštěč `scripts/checks.py` hlásí začátek a výsledek kontroly na standardní
chybový výstup. Čas uvádí v milisekundách. Pro anglická hlášení spouštěče
nastavte `BOD_LANG=en`. V GitHub Actions se do souhrnu kroku zapisuje výsledek
bez argumentů příkazu a bez výpisu nástroje. U testů souhrn přidá počty
případů, dostupné součty časů jednotlivých fází a naměřené pokrytí pytest.
Názvy pomalých a neúspěšných scénářů zůstávají v logu kroku.
Při neúspěchu se další kontroly v příkazu nespustí. Spouštěč vrací kód nástroje,
při ukončení signálem 128 plus číslo signálu. Pokud příkaz nenajde, vrátí 127,
při jiném selhání spuštění 126.

Generování klienta, přehled formátů příloh, sestavení webu a agend mají
samostatné výsledky. Pro běh bez hlaviček správce balíčků použijte
`corepack pnpm --silent build`. Při chybě sestavení webu spouštěč nabídne
příkaz pro podrobný místní výpis. Při jeho sdílení zkontrolujte citlivá data.
Příkazy `scripts.packages` posílají stav na standardní chybový výstup.
Cesta k sestavenému balíčku nebo katalogu zůstává na standardním výstupu.
Publikace ukládá odkaz s otiskem do metadat v `dist/metadata`.

U kontrol `ruff check`, Banditu, `mypy`, Biome a TypeScriptu spouštěč vypisuje dostupné
údaje o místě chyby, závažnost, kód pravidla a zprávu nástroje. Čísla řádků
a sloupců začínají jedničkou. Kontrola `ruff format --check` uvádí soubory,
které vyžadují úpravu. Bandit předává nálezy dočasným souborem JSON.
Spouštěč vypíše závažnost a míru jistoty bez ukázky zdrojového kódu.
Výjimky `nosec` bez odpovídajícího nálezu zobrazí jako varování.
Přeskočený soubor v seznamu chyb Banditu znamená neúplnou kontrolu a neúspěch.
Jazyk samotné zprávy určuje nástroj. Spouštěč zobrazí nejvýše 100 hlášení,
text delší než 500 znaků zkrátí a při čtení po řádcích přeskočí záznamy
nad 64 KiB. Počet
vynechaných nebo nerozpoznaných hlášení uvede zvlášť. Pro zobrazení
podrobností použijte v kořeni repozitáře příkaz uvedený pod výpisem.
Původní výstup kontrol před sdílením zkontrolujte.

Testy API mají dvě části `api-part` a společné vyhodnocení `api-tests`. Testy nasazení a vývojových nástrojů
zůstávají v samostatných krocích úlohy `api`.
Při změně pouze v `tests/tooling/` se z těchto tří sad vyberou nástroje,
při změně pouze v `tests/deploy/` nasazení. Při změnách v obou adresářích
se výběry spojí. Lint a kontrola typů zůstávají společné. Samotná úprava
instalátoru nevyžaduje kontrolu schématu ani integrační úlohu s PostgreSQL
a Redisem. Změny API, společného spouštěče kontrol nebo závislostí Pythonu
vyberou všechny tři sady i integraci. Stejný rozsah platí pro vydání
a nedostupný základ porovnání.

Testy API běží souběžně s kontrolou schématu, lintem a kontrolou typů.
Po výběru značek seřadí pytest úplné identifikátory případů včetně parametrů.
Sudé a liché pozice zpracují dvě úlohy. Každá používá čtyři procesy
s oddělenými databázemi a dočasnými adresáři a vynucuje práh pokrytí.
Pro měření řádků v obou částech používá CI na Pythonu 3.12
`COVERAGE_CORE=sysmon`. Místní výchozí režim zůstává beze změny.
Každá část předá vedle pokrytí i otisk původního výběru a otisky případů,
u nichž pytest zaznamenal přípravu i úklid. Chybějící potvrzení od libovolného
procesu nebo chybějící úklid způsobí chybu. Započítá se i případ přeskočený během
přípravy. Názvy případů ani hodnoty parametrů se do tohoto seznamu neukládají.
Úloha `api-tests` ověří shodu původního výběru, úplnost obou částí dohromady
a absenci duplicit. Teprve poté spojí zasažené řádky zdrojů.
Při selhání některé části se kontrola vyžadující `api-tests` neuzavře úspěšně.
Integrační úloha vybírá scénáře označené `postgres` nebo `redis`. Nahrazení
zveřejněného rozvrhu běží v rychlé sadě na SQLite a v integrační úloze
dvakrát na PostgreSQL. První varianta vytváří aktuální schéma od začátku,
druhá převádí historické schéma přes stejné migrace jako při startu aplikace.
Místní `pnpm test` spouští testy API sériově. Paralelní režim pro všechny případy
včetně měření lze spustit samostatně z kořene repozitáře.

```sh
COVERAGE_CORE=sysmon PYTEST_ADDOPTS="-n 4 --dist=load --maxschedchunk=2 -p tests.api.support.timings --durations=10" \
  scripts/run python3 scripts/checks.py unit --suite api
```

Pro opakování jedné části přidejte do `PYTEST_ADDOPTS` volby
`-p tests.api.support.partition --api-part=even` nebo použijte `odd`.

Souhrn sčítá dobu přípravy, provedení a úklidu napříč procesy. Části testů
běží souběžně, takže součet může přesáhnout délku kroku v CI. Řádek Procesy uvádí počet
aktivních procesů a nejmenší a největší součet dob testů na jednom procesu.
Nezahrnuje start procesu ani čekání na práci. Výpis uvádí také deset
nejpomalejších fází. Pro samostatné spuštění dalších sad použijte
`--suite deploy`, `--suite tooling` nebo `--suite web` bez nastavení `PYTEST_ADDOPTS`.

V souhrnu testů jsou počty všech, neúspěšných a přeskočených případů.
U selhání spouštěč vypíše název případu a příkaz pro místní diagnostiku.
Pytest a Vitest ukládají dočasný report JUnit. Spouštěč ho po zpracování
odstraní. U sady unittest čte závěrečný výpis. Pokud testy nevrátí platný
výsledek nebo se žádný případ nespustí ani nepřeskočí, krok neprojde.
Selhání nástroje, včetně nedosažení požadovaného pokrytí, má přednost
před počtem úspěšných testů.

Pro samostatnou integrační sadu nastavte `TEST_POSTGRES_URL` a `TEST_REDIS_URL`
na izolované testovací služby. Spouštěč vyžaduje obě adresy místně i v CI.
Pokud se přeskočí všechny integrační scénáře, kontrola selže. V CI se také
u integrací měří doba přípravy, provedení a úklidu. Dva procesy používají
samostatné databáze ve stejné dočasné službě PostgreSQL. Každý scénář má
vlastní schéma. Tím se procesy při migraci vzájemně neblokují na stejném
databázovém zámku. V CI předává pytest integrační případy procesům v opačném
pořadí než při běžném místním sběru. Dokončení souběžných případů může mít jiné
pořadí. Po doběhnutí nesmí v žádné z obou databází zůstat schéma s předponou
`bod_test_`. Místní běh je standardně sériový. Pro souběh vytvořte
dvě prázdné testovací databáze na určeném serveru. Jejich názvy předejte
v `BOD_TEST_DATABASES` oddělené čárkou a nastavte `PYTEST_ADDOPTS="-n 2 --maxschedchunk=2 -p tests.api.support.reverse"`.
Testy databáze samy nevytvářejí ani neodstraňují.

```sh
scripts/run python3 scripts/checks.py unit --suite integration
```

## Povinné pokrytí

Pro PR do `main`, frontu sloučení do této větve, běh na `main` a značky
vydání `v*` musí projít všechny tři kontroly i při úpravě samotné dokumentace.
[Společné minimum](../../../scripts/quality/coverage_policy.py) vyhodnocuje CI pro každou sadu zvlášť.

| Sada | Podmínka pro main                  | Co kontroluje                                                                                                                                      |
| ---- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web  | Alespoň 80 % řádků                 | Vitest a V8 měří TS a TSX hostitele, sdíleného jádra a agend. Mimo jsou deklarace a generovaný klient. Chybějící zdroj v souhrnu zastaví kontrolu. |
| API  | Alespoň 80 % spustitelných příkazů | pytest a coverage.py měří server, jádro, sadu pro moduly a Python v agendách. Počítá se sjednocení zásahů obou částí.                              |
| E2E  | Úspěšný samostatný běh v Chromiu   | Playwright ověřuje celé postupy. Výsledky nepřičítáme k pokrytí webu ani API.                                                                      |

Kontrola `check` vyžaduje úspěch úloh `web`, `api-tests` a `browser`.
Pro API jsou navíc povinné integrace PostgreSQL a Redis. Do procenta se nezapočítávají.

Na vývojových větvích platí výběr podle změn a minima 19 % řádků webu
a 75 % příkazů API. Pro web ve všech větvích platí ještě 18,5 % příkazů,
15,5 % funkcí a 14,5 % větví podle [konfigurace Vitestu](../../../apps/web/vitest.config.ts).
Jedna část API vyžaduje 50 %. Společné vývojové minimum určuje
[nastavení API](../../../pyproject.toml). Vyšší pokrytí jedné sady nevyrovnává nižší pokrytí druhé.

## Další kontroly vydání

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
každou architekturu. Změna metadat Pythonu v `apps/api/pyproject.toml` nebo
`packages/core-api/pyproject.toml` vyvolá sestavení webu jádra i balíčků agend.
Kontroluje se shoda verzí jádra a při výběru závislostí agend se zohledňují
knihovny obsažené v API.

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
3. Úlohy `build-packages` a `build-api-image` sestaví balíčky a obrazy OCI
   bez práva zápisu do registru. Výstupy včetně soupisu závislostí uloží na
   sedm dní mezi artefakty běhu. Na tagu vyžaduje `check` úspěch obou matic,
   obou částí testů API, jejich společného vyhodnocení, kontrol API, webu,
   dokumentace, integrace a prohlížeče. U pull requestu určí povinné úlohy
   rozsah změn. Pokud některá povinná úloha chybí, selže, je zrušena nebo
   přeskočena, kontrola `check` neprojde.
4. Po úspěchu `check` úlohy `packages` a `api-image` převezmou hotové výstupy.
   První před publikací porovná seznam souborů balíčku a soupisů závislostí
   včetně jejich kontrolních součtů. Druhá přenese obraz z archivu přes ORAS,
   jen pokud značka pro danou architekturu ještě neexistuje. V obou případech
   musí digest obrazu v registru odpovídat sestavení. Obě úlohy vytvoří doklady původu.
5. Pro sestavení indexu API se použijí ověřené digesty obou architektur.
   U nového i existujícího indexu se porovnají digesty všech položek včetně
   dokladů původu a soupisů závislostí. Vlastní index spojí také varianty každé agendy.
   Katalog `release.json` připne všechny artefakty na digest. Instalační
   binární soubory obsahují tento katalog, ORAS, licence a Compose šablony.
6. Úloha `deployment` nasadí sestavu přímo z registru pro každou architekturu.
   Pro každou variantu instalátoru navíc použije export popsaný níže.
   Při selhání některého průchodu se návrh vydání nevytvoří.
7. CI připraví draft GitHub release s instalátory pro amd64/arm64 a glibc/musl,
   bootstrap skriptem, katalogem a kontrolními součty. Zveřejnění draftu je
   poslední krok po ověření dostupnosti artefaktů.

### Když se vydání zastaví

Při selhání publikace, sestavení katalogu nebo instalace mohou v registru
zůstat dílčí artefakty. Zaznamenejte tag, revizi, číslo běhu a zveřejněné
digesty. Ověřte, které verze už používají existující katalogy. Zachovejte je.
Pro přechodnou chybu zopakujte neúspěšné úlohy stejného běhu, dokud jsou
dostupné původní artefakty. U již nahraného balíčku se musí shodovat vrstvy.
Při neshodě obrazu API nebo indexu ponechte původní značky beze změny
a připravte nové vydání s novou verzí v `deploy/VERSION`. Pokud se změnil
obsah balíčku, zvyšte také jeho verzi.
Při chybějících artefaktech nebo nejasném původu nepokračujte ručním sestavením
katalogu. Spusťte znovu celý postup pro nové vydání.

Školní instalace nepoužívá zdrojový checkout ani sestavování. Offline vydání
připraví `bod export` ze stejných publikovaných artefaktů pro zvolenou
architekturu. Není nutné předem publikovat archivy všech kombinací modulů.

### Jak číst výsledky nasazení

Řádky s názvem binárky používají instalační soubor ze stejného běhu CI.
Po stažení se kontroluje součet SHA-256 a doklad původu pro daný tag a workflow.
Správce běží ve stejném základním obrazu jako při sestavení. Příkaz
`bod export` přečte vestavěný katalog a připraví všechny agendy pro danou
architekturu. Export vyžaduje připojení k registru a přístup k Dockeru
jednorázového runneru. Balíček zůstává na tomto runneru.

Před instalací CI odstraní z Dockeru na runneru exportovaný obraz API
a ověří, že není dostupný podle ID. Správce tak musí načíst archiv
`images.tar`. Kontejner správce běží s `--network none` a export má
připojený jen pro čtení. Přes místní socket ovládá Docker hostitele.
Toto omezení sítě se nevztahuje na démona Dockeru ani na služby školy.

Příkaz `bod install` připraví samotné jádro v dočasném adresáři.
Pak `bod modules add` přidá agendy z exportu a `bod update` znovu
použije stejné vydání. CI porovná stav instalace, identifikátory,
verze, závislosti a dostupnost webu z `bod modules list --json` s původním katalogem.

Stejná binárka vytvoří zálohu mimo instalaci a příkazem
`bod verify --max-age-hours 1` ověří její obsah a stáří. CI odstraní dočasnou
instalaci včetně svazků a přes `bod restore` obnoví školu do nového adresáře
se stejným exportem. Porovná obnovený katalog se zálohou, znovu zkontroluje
agendy vůči vydání a odstraní obnovenou instalaci. Tento průchod ověřuje
obnovu stejné verze. Přechod mezi vydáními vyžaduje samostatnou zkoušku.

Nezávisle na tom provede `tests.deploy.smoke` aktivaci jádra, přidání agend,
aktualizaci, zálohu a obnovu. Při použití `--bundle` získá balíčky z exportu.
Aktivaci provádí přímo přes Python. Při záloze v tomto režimu správce
vyžaduje místní obraz API. Při obnově použije stejný export a chybějící
obrazy načte z jeho archivu. Na runneru ale mohou zůstat obrazy z exportu.
Úspěšný výsledek proto sám o sobě nedokládá načtení všech obrazů na prázdném
serveru, instalaci přes `install.sh` ani výměnu správce.

## Zkouška aktualizace na Linuxu

Workflow `Deployment rehearsal` se spouští ručně nebo při změnách v pull requestu.
Sleduje `deploy/`, sestavení balíčků v `scripts/packages.py`, kontrolu původu obrazu,
vlastní definici a soubory zkoušky uvedené ve workflow. Po obnově ověřuje,
že v původním projektu nezůstaly běžet žádné služby. Používá stejné čtyři
varianty správce jako vydání. Každá má vlastní dočasný registr přístupný
jen na místním rozhraní runneru. Úloha nemá oprávnění zapisovat do GHCR
ani vytvářet vydání.

Výchozí sestava používá obrazy a balíčky jádra a Školy 0.2.1 připnuté
na konkrétní otisky. Oba zkušební katalogy používají současné provozní
služby včetně ClamAV. Cílová sestava obsahuje Školu a Učebny ze zdrojů
kontrolované revize.

Před prvním zápisem dostane stejná kontrola jako při vydání postupně
simulované výsledky selhání, zrušení a přeskočení testů API. Registr musí
zůstat prázdný. Po úspěšné kontrole a přenosu obrazu API se registr zastaví.
Přenos webu musí selhat bez potvrzení. Po opětovném spuštění se porovnají
otisky, metadata, zdrojová revize balíčků a vazba záznamu BuildKit na obraz
dané architektury. Tato kontrola nenahrazuje ověření podpisu vydání.

Po exportu obou sestav se registr zastaví. Zabalený správce bez sítě
nainstaluje jádro. Zkouška v kontejneru API ověří výchozí hodnoty i při
odlišných proměnných prostředí správce. Potom v konfiguraci školy změní
šest limitů přihlášení a relací, zapne povinné MFA pro privilegované role
a přidá Školu. Tyto volby, bezpečné nastavení cookie a vypnuté ladění
se kontrolují po změnách agend, aktualizaci a obou obnovách.

Po vytvoření zálohy zkouška přeruší kontejner
správce po uložení automatické zálohy před spuštěním nové sestavy.
Další aktualizace musí skončit pokynem k obnově. Po obnově se kontroluje
původní verze agendy, fiktivní objekt v PostgreSQL a soubor médií.

Po úspěšné aktualizaci musí její opakování ohlásit `changed=false`.
Zkouška přidá Učebny, ověří odmítnutí odebrání povinné Školy a odebere
pouze Učebny. Aktivní agendy musí odpovídat výběru a jejich databázové revize
migracím v balíčku. Po odebrání Učeben musí zůstat jejich revize a tabulky.
Obě obnovy porovnávají revize s původním stavem školy.

Po změně dat a odstranění zkušební instalace včetně svazků
správce obnoví starší verzi do prázdného adresáře. Kontroluje se katalog,
obsah zálohy, dostupnost API a verze webových manifestů. Docker hostitele
má během zkoušky přístup k síti. Zkouška nepokrývá výměnu samotné binárky.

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

Příkaz `pnpm test:visual` spouští Stylelint, všechny sady z `tests/e2e/visual/`
včetně pixelových kontrol a axe, všechny scénáře z `tests/e2e/controls/` a
`settings-layout`. Výchozím prohlížečem je Chromium. Pro výběr scénářů ve WebKitu
přidejte `BOD_WEBKIT_UI=1` stejně jako v CI. Stylelint kontroluje
zdrojové CSS webu, jádra a modulů včetně pravidel pro barvy a typografii.
Výjimky pro masky, tisk a definice tokenů jsou ve `stylelint.config.mjs`.
Prohlížeč porovnává velikost, tloušťku, rodinu a barvu vykresleného textu
s hodnotami motivu. U karet měří také hrany obsahu, včetně začátku textu
ve vnořených řádcích. Karty natažené do společné výšky mohou mít dole
volné místo. Kontrola palety neposuzuje význam barvy. Axe ověřuje
přístupnost veřejných formulářů ve světlém a tmavém režimu.

Rozestupy ověří `pnpm test:spacing`. Playwright měří vykreslené prvky v šířkách
390 a 1440 px s tolerancí půl pixelu. Veřejné stránky, vzorky ovladačů, náhled oznámení
s testovacími daty a všechny ukázky v `apps/web/tests/*.tsx` a
`modules/*/web/tests/*.tsx` běží i bez účtu. Novou ukázku exportujte jako
výchozí React komponentu. Pravidla jsou v `tests/e2e/support/visual-scan.ts`.

U izolovaných ukázek Playwright zablokuje volání školního API a sestaví
seznam viditelných aktivních tlačítek s `aria-haspopup` pro dialog,
nabídku či seznam a tlačítek s rolí `combobox`. Každé otevře, změří
celou stránku se zobrazeným překryvem a ověří zavření klávesou Escape.
Příloha `visual-specimen` uvádí plán a výsledky po šířkách a pravidlech.
Vnořené nabídky, editory bez takového spouštěče a stavy po uložení
potřebují vlastní scénář. V přihlášené škole tento automat tlačítka nezkouší.

Navigace obou úrovní, samostatné přepínače a filtry sdílejí okraj
`--track-inset` (6 px). U vnořeného přepínače zajišťuje okraj rodič.
Kontrola navigace měří všechny čtyři vzdálenosti mezi hranami, u přepínačů
započítává také rámeček. Mezi navigací, nadpisem a obsahem drží stránka
`--layout-gap`. Nadpis už nepřidává další horní odsazení.

U viditelných flexboxů a gridů se dvěma a více dětskými prvky se kontrolují
vypočtené mezery v pixelech proti stupnici motivu. V navigaci, nabídkách
a výběrových seznamech test navíc měří svislou vzdálenost mezi řádky,
které se na šířku překrývají alespoň z 90 %. Filtry a seznam pod nimi
tvoří jednu řadu s mezerami `--nav-gap` (6 px), i když jsou v různých obalech.

Pro průchod přihlášenou aplikací nastavte `BOD_DEMO_STORAGE_STATE` na cestu
k soukromé relaci Playwrightu mimo repozitář a spusťte stejný příkaz nad lokálním
demem. Použijte správce s přístupem ke všem dodávaným agendám.
Bez relace chráněná část skončí chybou. Test sbírá odkazy v navigaci
na obou šířkách a otevírá náhled oznámení. V každém průchodu porovnává
navštívené vstupy agend s identifikátory v `modules/*/module.json`.
Pokud některá agenda na jedné ze šířek chybí, test selže. Pole
`moduleInventory` uvádí počet očekávaných a změřených agend, procento
a seznam chybějících identifikátorů. Tento podíl se týká vstupů do agend. Stavy dostupné
jen po dalších akcích vyžadují scénář nebo ukázku. Vizuální měření se nezapočítávají
do pokrytí řádků webu ani příkazů API.

Každý průchod vypíše souhrn `visual-scan` a přiloží JSON k výsledku testu.
Příkaz `pnpm test:visual` vypíše i cestu ke společnému `report.json`
v soukromé složce Playwrightu. Pole `tests` uvádí pro každý prohlížeč počet
naplánovaných testů, očekávaných a neočekávaných výsledků, nestabilních
a přeskočených testů. Pole `reports` obsahuje měření z posledního pokusu
scénářů se skenerem. Při chybě může část měření chybět. Jednotlivé průchody
měří stejnou stránku různými pravidly, takže součet návštěv neudává počet
unikátních obrazovek.
Položka `discoveredStatePercent` udává podíl změřených kombinací stránky,
stavu a šířky ze všech kombinací objevených tímto během. Nevyjadřuje podíl
celé aplikace. Počet prvků se počítá jednou na prvek v každém vzorku.
Počet kontrol zahrnuje i různá pravidla na stejném prvku. Porušení se
počítají zvlášť. Procento proto může dosáhnout 100 i při chybách vzhledu.
Pro porovnání se samostatnou referenční verzí nastavte `BOD_UI_REFERENCE`.

Instalátory sestavuje `scripts/run python3 -m scripts.packages installer --arch arm64 --libc musl`
(nebo `amd64` a `gnu`). Docker dodá sestavovací toolchain; výsledky patří do
`dist`. Školní správce používá hotový binární instalátor.

## Co ověřuje CI před vydáním

Úloha `browser` spouští přes Playwright místní `pnpm demo` s PostgreSQL
a Redisem. V proměnné `BOD_E2E_DEMO_PASSWORD_FILE` předává cestu k souboru
vytvořenému při založení školy. Příprava otevře dvě samostatné relace.
Správce prochází agendy, učitel ověřuje živou aktivitu. Soubory relací
jsou v soukromé dočasné složce mimo repozitář a při ukončení běhu se smažou.
Při ručním spuštění nad vlastní ukázkou můžete vedle `BOD_DEMO_STORAGE_STATE`
zadat `BOD_TEACHER_STORAGE_STATE` pro učitele. Používejte výhradně testovací účty.

Úloha `deployment` volá přímo správce instalace v Pythonu. Na amd64 i arm64
ověřuje instalaci jádra, přidání agend, přihlášení přes HTTPS, aktualizaci,
zálohu a obnovu. Do registru se nepřihlašuje, takže potřebuje veřejně dostupné
balíčky. Tento průchod doplňuje kontrolu binárky popsanou výše.
Spuštění `install.sh` na novém serveru se ověřuje samostatně.

Úloha `installer` sestaví každou kombinaci architektury a knihovny libc.
V čistém obrazu bez sítě ověří kontrolní součet, porovná údaj `bod --version` se souborem `version.txt`
a načte vestavěný katalog přes `bod modules list`. Ověří původ binárky,
kontrolního součtu, instalačního skriptu a verze.

Před vytvořením návrhu vydání úloha `release` zpracuje čtyři výstupy odděleně.
Pro každý porovná skript se zdrojovým `deploy/install.sh`, verzi s tagem
a soubor `.sha256` s nově vypočteným součtem a názvem binárky.
Chybějící nebo rozdílný soubor vydání zastaví. Názvy pro sestavení,
CI a automatickou aktualizaci určuje `deploy/manager/platforms.py`.
Samostatný `deploy/install.sh` vybírá stejnou variantu bez Pythonu.

Pro místní přípravu stáhněte artefakty daného tagu do samostatných složek
`dist/installers/installer-<arch>-<libc>`. V odpovídajícím checkoutu spusťte

```sh
scripts/run python3 -m scripts.packages assemble --version "$(cat deploy/VERSION)"
```

Příkaz připraví novou složku `dist/verified-installers` až po kontrole všech
čtyř variant. Existující složku nepřepíše. Tento krok nic nepublikuje.
Ověření původu přes GitHub se provádí samostatně.

Do poznámek návrhu přidá CI tabulku agend z přiloženého katalogu.
Stejnou tabulku zobrazíte z kořene repozitáře příkazem
`python3 -m scripts.packages modules-table dist/release.json`.
Při ručním převzetí ještě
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
