---
title: Testování
description: Kontrolní příkazy, testovací prostředí a rozdělení scénářů.
---

# Testování

Příkazy spouštěj z kořene repozitáře po instalaci podle
[vývojového návodu](setup.md). Testy používají dočasné databáze
nebo explicitní `TEST_*` adresy.

## Kam patří prohlížečový test

V `tests/e2e` vybírá Playwright soubory `*.spec.ts` i v podadresářích.
Do `application` patří tok aplikace, relace a účty. Do `controls` patří
chování sdílených ovladačů. Do `visual` patří průřezová pravidla vzhledu
a přístupnosti. Scénáře nad přihlášenou ukázkovou školou jsou v `demo`.
Pomůcky sdílené několika sadami patří do `support`. Samostatné průchody
v `scenarios` mají vlastní vstup a Playwright je jako testy neobjeví.

Po přesunu porovnejte výstup `BOD_WEBKIT_UI=1 pnpm --filter @bod/e2e exec playwright test --list`
pro každý prohlížeč podle názvů testů. Při přejmenování souborů zkontrolujte
i výběr WebKitu v `playwright.config.ts`.

## Kontrolní příkazy

| Příkaz           | Rozsah                                                                       |
| ---------------- | ---------------------------------------------------------------------------- |
| `pnpm lint`      | Python a frontendové zdroje                                                  |
| `pnpm typecheck` | Python, web včetně scénářů Playwrightu v TypeScriptu a generovaný API klient |
| `pnpm test`      | Testy API, instalátoru, vývojových nástrojů a webu                           |
| `pnpm build`     | Produkční frontend a samostatné agendy                                       |
| `pnpm check`     | Shoda OpenAPI, lint, typy, testy a sestavení webu                            |
| `pnpm test:e2e`  | Prohlížečové scénáře                                                         |
| `pnpm test:load` | Souběžné čtení v dočasné škole se všemi agendami                             |

## Kontrola pevných hodnot a opakovaného kódu

`pnpm audit:repo` projde textové soubory v Gitu i nové neignorované soubory.
Přeskočí symbolické odkazy a binární soubory. Hledá cesty do uživatelských
adresářů, privátní adresy IPv4 v URL, vybrané přihlašovací údaje v URL a
hlavičky soukromých klíčů. V běhovém kódu hlídá také odkazy na místní server.
Výchozí povolený původ pro vývoj patří do nastavení API. Nález vypíše cestu,
řádek a pravidlo. Pro kontrolu tajemství používejte také Gitleaks.

Pravidlo `tracked-ignored-file` označí také soubor, který Git sleduje,
ačkoli ho projektový `.gitignore` vylučuje. Platí i pro binární výstupy
přidané přes `git add -f`. Vypíše jen cestu a název pravidla. Seznam
ověříte příkazem `git ls-files -ci --exclude-per-directory=.gitignore`.
Lokální nastavení ignorovaných cest jednotlivých vývojářů tuto kontrolu neovlivní.

Mimo testy kontroluje shodná těla funkcí Pythonu od 12 příkazů. Součástí je
`pnpm audit:ui`, který kontroluje přímá formulářová pole mimo sdílené
prvky a stejné stromy JSX od pěti prvků i uvnitř jednoho souboru.
Pouhá podobnost rozložení slouží k revizi. Před sdílením komponenty ověřte,
že obě místa mají stejná pravidla přístupu, interakce a chybové stavy.

## Výběr jedné sady

Po úvodním nastavení projektu můžete spustit stejnou sadu jako konkrétní krok CI.
Například pro ověření instalátoru použijte
`scripts/run python3 scripts/checks.py unit --suite deploy`.

| Hodnota `--suite` | Co ověří                                       | Co potřebuje                                                    |
| ----------------- | ---------------------------------------------- | --------------------------------------------------------------- |
| `api`             | Rychlé scénáře bez značek `postgres` a `redis` | uv a balíčky Pythonu                                            |
| `integration`     | Scénáře s alespoň jednou z těchto značek       | uv a obě testovací služby                                       |
| `deploy`          | Instalátor a správa nasazení                   | uv a balíčky Pythonu                                            |
| `tooling`         | Vývojové nástroje včetně pravidel CI           | uv a balíčky Pythonu                                            |
| `metadata`        | Pravidla commitů a výběr úloh pro PR           | Pouze Python, bez instalace projektu                            |
| `web`             | Webové testy ve Vitestu                        | Corepack, závislosti pnpm a aktuální klient z `pnpm gen:client` |

Bez `--suite` se postupně spustí `api`, `deploy`, `tooling` a `web`.
Pro běžnou práci použijte `pnpm test`, který nejdřív vygeneruje klienta.
Rychlá sada API nepřebírá adresy integračních služeb ani z prostředí terminálu.
Přímé volání pytest tento výběr obchází.

Proměnná `BOD_API=false` vypíná pythonové kontroly, `BOD_WEB=false` webové.
Výchozí hodnota obou je `true`. Překlep v hodnotě, vypnutí obou částí nebo
výslovný výběr zakázané sady ukončí spouštěč s kódem 2.

### Matrika a výkazy

Testy školy ověřují evidenci osob, historii studia a zachování archivních
tabulek při aktualizaci. Scénáře zpracování výkazů a vzorová XML patří
do samostatného modulu msmt. Běžné testy školy jeho instalaci nevyžadují.

## Uspořádání scénářů

| Složka                   | Odpovědnost                                            |
| ------------------------ | ------------------------------------------------------ |
| `tests/api/core`         | Identity, oprávnění, ochrana dat a společné API služby |
| `tests/api/modules`      | API jedné školní agendy, rozdělené podle modulu        |
| `tests/api/application`  | Spuštění a provoz hostitelské aplikace                 |
| `tests/api/workflows`    | Průchody přes více agend a společné kontrakty          |
| `tests/api/architecture` | Registrace modulů a architektonické hranice            |
| `tests/api/factories`    | Sdílené sestavení doménových dat pro API scénáře       |
| `tests/api/support`      | Pomocné funkce pro HTTP, SQLite a náhrada Redis        |
| `tests/tooling`          | Kontrola formátu commitů a pravidel nástrojů           |
| `tests/deploy`           | Instalátor, balíčky, aktivace, zálohy a obnova         |
| `tests/web/core`         | Přístupy, účty, API klient, přihlášení a sdílené UI    |
| `tests/web/architecture` | Kontrola hranic mezi jádrem, hostem a agendami         |
| `tests/web/modules`      | Chování školních agend                                 |
| `tests/web/application`  | Zapojení agend a společné přehledy                     |
| `tests/web/fixtures`     | Sdílená testovací data pro Vitest                      |
| `tests/e2e/application`  | Přihlášení, relace a chování hostitelské aplikace      |
| `tests/e2e/controls`     | Chování a rozložení sdílených ovládacích prvků         |
| `tests/e2e/visual`       | Vizuální pravidla a přístupnost napříč agendami        |
| `tests/e2e/demo`         | Průchody vyžadující přihlášení do ukázkové školy       |
| `tests/e2e/support`      | Pomůcky Playwrightu, načítání příkladů a měření        |
| `tests/e2e/scenarios`    | Samostatné scénáře nad oddělenou školou                |
| `apps/web/tests`         | Příklady hostitele a ovladačů pro prohlížeč            |
| `modules/*/web/tests`    | Příklady a testovací data jedné agendy                 |

Test ukládejte k vrstvě a agendě, jejíž chování ověřuje. Například scénáře
konverzací patří do `tests/api/modules/communication`, i když pro založení
konverzace potřebujete třídu. Do `tests/api/workflows` patří scénáře, které
ověřují přímo spolupráci agend, například dopad přesunu akce na rezervace.

Testovací soubory neimportují jiné testovací soubory. Opakovanou přípravu
dat uložte do `tests/api/factories`. Fixture pro pytest definujte v nejbližším
společném `conftest.py` pro testy, které ji potřebují. Pro kontrolu oprávnění
použijte API, pro výběr v editoru webový test. V prohlížeči ověřujte
celý průchod, například přihlášení a otevření rozvrhu. Stejnou sadu
okrajových případů stačí pokrýt v nejnižší vrstvě, kde se rozhoduje.

V Pythonu používejte `test_<oblast>.py`, na webu `<oblast>.test.ts(x)`
a v Playwrightu `<průchod>.spec.ts`. Vstupy musí být smyšlené.
Pravidla commitů a výběr úloh CI ověříte bez instalace závislostí aplikace
příkazem `python3 scripts/checks.py unit --suite metadata`. Celou sadu nástrojů
spustíte přes `scripts/run python3 scripts/checks.py unit --suite tooling`.
Část kontrol používá skutečné nástroje z prostředí uv.

## API

```sh
scripts/run uv run --all-packages pytest
scripts/run uv run --all-packages pytest tests/api/modules --no-cov
```

Konfiguraci vlastní kořenový `pyproject.toml`. Jednotkové testy používají
SQLite a lokální limiter. Práh pokrytí určuje `pyproject.toml`;
povinné minimum a cílové pokrytí popisuje
[CI a vydávání](releases.md).

Pro rychlé testy vytvoří každý proces pytest jednu šablonu SQLite se
schématem a výchozími oprávněními. Po uzavření všech spojení dostane
každý test vlastní soubor v dočasné složce. Zápisy uvnitř testu jsou
viditelné i z dalšího spojení, do jiného scénáře se nepřenesou.
Pro porovnání s vytvořením databáze od začátku nastavte
`BOD_TEST_SQLITE_TEMPLATE=false`. Výběr testů a příprava PostgreSQL
zůstávají stejné.

Scénáře označené `postgres` nebo `redis` používají skutečné služby. Nastav
`TEST_POSTGRES_URL` a `TEST_REDIS_URL` na testovací prostředí a spusť:

```sh
scripts/run python3 scripts/checks.py unit --suite integration
```

PostgreSQL testy vytvářejí schémata s náhodným názvem a po testu je odstraní;
role potřebuje právo vytvořit schéma. Redis testy používají vlastní náhodné
klíče. Spouštěč předem ověří, že mají obě proměnné neprázdnou hodnotu.
Při přímém volání pytest se mohou scénáře bez odpovídající adresy přeskočit. CI používá
PostgreSQL 16 a Redis 7.

SQLite pokrývá běžné doménové chování; PostgreSQL ověřuje také zámky,
triggery, migrace a souběžné zápisy. Časové hodnoty se v testovacím adaptéru
převádějí do UTC, datum výuky do školního pásma.

## Web

```sh
pnpm --filter @bod/web test
pnpm --filter @bod/web typecheck
```

Vitest načítá testy z `tests/web`. Závislosti řeší vůči `apps/web`.
Alias `@modules/<agenda>` vede do adresáře s veřejným vstupem modulu.
Vite a Vitest používají [společný seznam agend](../../../apps/web/config/modules.ts).
Síťové odpovědi jsou simulované a běžící API není potřeba. Sady zahrnují
relace a změny rolí, cache mezi účty, rodičovský kontext, docházku, omluvenky
a [hranice frontendových vrstev](architecture.md#frontend).

Vitest používá nejvýše dva workery. Reporty a cache se ukládají mimo checkout
podle konfigurace popsané v [lokálním vývoji](setup.md#cache-a-generované-soubory).

## Prohlížeč

```sh
pnpm --filter @bod/e2e exec playwright install chromium
pnpm test:e2e
```

Playwright spustí vývojový web na `http://localhost:3000`. Scénáře pokrývají
přihlášení, síťové chyby, formuláře, veřejné soubory, omezení pohybu,
automatickou kontrolu přístupnosti a zvětšení textu. Používají jeden worker.

Konzole a souhrn GitHub Actions počítají každý scénář jednou. Úspěch po
opakování je uveden zvlášť. Při běžném spuštění se nevytváří HTML report
ani záznam průchodu. Playwright po dokončení jednotlivých scénářů zahodí
jejich přílohy. Příkaz `pnpm test:e2e --list` pouze vypíše scénáře.

### Úplnost vizuálních kontrol v CI

Úloha `browser` spouští Chromium a WebKit nad jednorázovou školou.
Při `BOD_REQUIRE_VISUAL_INVENTORY=1` musí oba prohlížeče dodat výsledky
každého pravidla pro veřejnou i přihlášenou část a pro všechny ukázky
na obou šířkách. Kontrola ověřuje i jednotlivé vzorky otevřených nabídek.
Vynechaný scénář nebo úspěch až po opakování zastaví pilotní kontrolu.
Souhrn na GitHubu obsahuje počty kontrol, měření prvků a porušení.
Stejný prvek může být změřen vícekrát. [Rozsah měření](./releases.md)
se odvíjí od nalezených obrazovek a stavů.

Při lokálním ověření celé sady nastavte také `BOD_WEBKIT_UI=1`
a `BOD_E2E_DEMO_PASSWORD_FILE` pro testovací školu. Použijte oba reportéry
ve stejném pořadí jako v CI, aby se chyba měření promítla do souhrnu.

```sh
BOD_REQUIRE_VISUAL_INVENTORY=1 pnpm test:e2e --reporter=./support/visual-reporter.ts,./support/check-reporter.ts
```

### Odebrání oprávnění na otevřené kartě

V jednorázové škole vytvořené nástrojem `scripts.playground` použijte
adresář s jejími soubory `state.json`, `admin.json` a `password`.
Cestu ani obsah souborů neukládejte do repozitáře. Web musí být připojený
ke stejné místní škole. Učitel `skola.ucitel01` musí mít pouze roli učitele.

```sh
node tests/e2e/scenarios/timetable-revocation.cjs --disposable "$PLAYGROUND_DIR" "$WEB_ORIGIN" chromium
node tests/e2e/scenarios/timetable-revocation.cjs --disposable "$PLAYGROUND_DIR" "$WEB_ORIGIN" webkit
```

Správce vytvoří pro učitele dočasnou roli a odebere jí správu suplování
a tvorbu rozvrhu. Test ověří zamítnutí požadavku serverem i zavření
pracovní plochy bez ručního obnovení. Čtení rozvrhu musí fungovat dál.
Na konci scénář vrátí původní přiřazení a odstraní dočasnou roli.
V historii zůstanou záznamy o změnách. Po přerušení ověřte přiřazení
učitele a výskyt role s názvem „Přejímka rozvrhu“.

### Nedostupná agenda

Soubor `demo/demo-edges/timetable.spec.ts` zkouší tři výpadky na přihlášené škole.
Když se nenačte Rozvrh nebo jeho závislost Učebny, stránka má nabídnout opakování
a do té doby se nesmí dotázat na rozvrh hodin. Při výpadku Formulářů musí
rozvrh fungovat rovnou. Test zachytává požadavky na vstup agendy v prohlížeči.
Služby školy zůstávají spuštěné.

### Ztracená odpověď při suplování

Pouze v jednorázové české ukázkové škole spusťte samostatný scénář.
Všechny zápisy do rozvrhu téže školy spouštějte postupně i při různých
datech výuky. Revize náhledu zahrnuje celý plán. Po odpovědi 409 znovu
načtěte stav a před případnou opravou ověřte, kdo hodinu převzal.
Přesune výuku žáka do volné místnosti a po úspěšném zápisu přeruší odpověď.
Ověří opakování příkazu dvojklikem. Ve druhé kartě správce zkusí potvrdit
starý náhled téže změny s novým identifikátorem příkazu. Server musí
vrátit 409 a rozhraní upozornit na změnu rozvrhu. Scénář potom vrátí
původní učebnu. V rozvrhu žáka i učitele po obnovení stránky
kontroluje tutéž hodinu podle ID a data v týdnu i ve dni před potvrzením,
po zápisu, opakování i opravě. V denním pohledu ověřuje i označení změny
učebny a jeho zmizení po návratu do původní místnosti. Historie změn
zůstane uložená. Po chybě může zůstat i přesunutá hodina.

Mimo repozitář připravte soukromý soubor JSON s poli `origin` (místní HTTP
adresa s portem), `date` (školní den ve formátu YYYY-MM-DD) a objekty
`admin`, `teacher` a `student`. Každý objekt obsahuje `username` a `password`.
Použijte tři různé účty s aktivní rolí správce, učitele a žáka. Správce
musí vidět souběžnou výuku i volnou místnost. Pro každý běh potřebujete
dosud nezměněnou hodinu, kterou daný učitel učí a žák navštěvuje.
Pokud už taková hodina nezbývá, změňte před dalším během datum.

```sh
node tests/e2e/scenarios/substitution-retry.cjs --disposable "$ACCESS_FILE" chromium
node tests/e2e/scenarios/substitution-retry.cjs --disposable "$ACCESS_FILE" webkit
```

### Absence a výměna vyučujícího

Pro samostatnou zkoušku výměny přidejte do kopie vstupního souboru čtvrtý
účet `substitute` se stejnými poli jako `teacher`. Tím se scénář přepne
z přesunu učebny na výměnu učitele. Náhradník musí mít v daný den výuku
a v čase zkoušené hodiny musí být volný. Oba učitelé potřebují v daný den
ještě jinou hodinu, podle které test pozná načtený rozvrh. Pro každý běh
použijte čerstvou hodinu.

```sh
node tests/e2e/scenarios/substitution-retry.cjs --disposable "$SUBSTITUTE_FILE" chromium
node tests/e2e/scenarios/substitution-retry.cjs --disposable "$SUBSTITUTE_FILE" webkit
```

Správce přes API založí absenci na dobu jedné hodiny. V prohlížeči připraví
náhled a potvrdí náhradníka. Po obnovení denního rozvrhu má žák vidět jméno
náhradníka a štítek Suplování. Hodina má zmizet původnímu učiteli a objevit
se náhradníkovi. Test kontroluje i ostatní hodiny téhož dne. Při ukončení
odebere svou absenci a přes rozhraní vrátí původního učitele. Po násilném
přerušení ověřte v testovací škole absenci i přiřazení hodiny.

Po kontrole odstraňte soubor s účty i dočasnou školu.

### Diagnostika průchodů

Podrobnosti zapínejte jen místně na fiktivních datech. V CI tato volba
zůstává vypnutá.

```sh
BOD_E2E_DIAGNOSTICS=1 pnpm test:e2e
```

Pod [kořenem cache](setup.md#cache-a-generované-soubory) najdete HTML
v `playwright/private/report` a přílohy neúspěšných scénářů v
`playwright/private/results`. Na systémech POSIX musí adresář
`playwright/private` patřit aktuálnímu uživateli a mít práva 0700.
Obsah stránek, síťové požadavky a výjimky mohou zahrnovat citlivé údaje.
Po kontrole odstraňte příslušné výstupy. Zkontrolujte je také po přerušení
běhu. Vypnutí volby neodstraní starší reporty ani původní adresáře
`playwright/report` a `playwright/results`.

Existující testovací server lze předat přes `PLAYWRIGHT_BASE_URL`
a `PLAYWRIGHT_SKIP_WEBSERVER=1`. `PLAYWRIGHT_IGNORE_HTTPS_ERRORS=1` umožňuje
místní test s nedůvěryhodným certifikátem.

Scénáře v `tests/e2e/scenarios` vyžadují oddělenou testovací školu
a přihlašovací soubor mimo repozitář. Před spuštěním nastav prostředí podle
argumentů příslušného scénáře.

## Zátěžová zkouška

Potřebuješ spuštěný Docker s Compose, nástroje pro vývoj a sestavený web se všemi
agendami. Z kořene repozitáře spusť postupně

```sh
pnpm build
pnpm test:load --users 8 --seconds 20 --memory 512 --p95 1000
```

Skript sestaví API se všemi moduly a vytvoří samostatné kontejnery, síť,
databázi a svazky. Připojuje se přes Caddy na volném portu na místním počítači.
Po běhu odstraní vlastní instalaci i dočasné značky obrazů.

Každý čtvrtý účet je učitel, ostatní jsou žáci. Obě role dostanou v testovací
škole přístup ke zprávám. Při více účtech založí učitel společnou konverzaci.
Po přihlášení všichni souběžně a bez prodlev střídají načtení webové stránky,
profilu, oznámení, konverzací a týdenního rozvrhu. Měření nezahrnuje sestavení,
přihlašování ani vykreslení stránky v prohlížeči.

- `--users` nastaví 1 až 64 souběžných relací. `--seconds` určuje délku měření.
- `--memory` volí součet limitů kontejnerů v MiB (512, 1024 nebo 2048).
  Celkem mají k dispozici výkon jednoho jádra. Operační systém, Docker
  a samotný klient testu potřebují další prostředky.
- Volitelný přepínač `--small-db` nastaví v testovacím PostgreSQL
  `shared_buffers=16MB`, `work_mem=1MB` a `maintenance_work_mem=16MB`.
  Pro porovnání spusť stejný scénář s přepínačem i bez něj. Nastavení
  používané školou se tím nemění.
- Výstup uvádí počet požadavků za sekundu, chyby a časy p50, p95 a p99 pro každou cestu.
  Například p95 200 ms znamená, že alespoň 95 % úspěšných odpovědí dorazilo do 200 ms.
  Test selže při chybě požadavku, zastavení služby nebo překročení limitu
  `--p95` v milisekundách na kterékoli cestě.

Výsledek popisuje čtení v malé nové škole bez historie výuky. Pro odhad
kapacity konkrétní školy je nutné zvlášť změřit práci s naplněnou databází,
zápisy a generování rozvrhu. Při porovnávání běhů zachovej stejné parametry
a nespouštěj současně další náročné úlohy.

## Velikost frontendových balíčků

Příkaz `pnpm build:web` po vygenerování klienta vypíše velikosti souborů
jádra a jednotlivých agend před kompresí a po kompresi gzip. Výstupy najdeš
v `apps/web/dist` a `modules/<agenda>/web/dist`.

Produkční sestavení hlídá každý vygenerovaný díl JavaScriptu po minifikaci
před kompresí. Limit je 1 000 kB pro hostitele a 420 kB pro agendu.
Samostatné statické soubory, například pracovní skript pro PDF, se posuzují
zvlášť. Při překročení limitu zkontroluj zejména importy generovaných schémat,
duplicitní knihovny a části vhodné k načtení až při otevření dané funkce.

Pro kontrolu prvního načtení otevři produkční sestavení v nové relaci, vypni
mezipaměť v síťovém panelu prohlížeče a porovnej přenesený a rozbalený
JavaScript na stejné stránce. Součet všech souborů zahrnuje i části načítané
až při práci s konkrétní funkcí, například náhled PDF a výběr emoji.

## Instalace a obnova

Jednotkové testy instalátoru spustíš příkazem:

```sh
scripts/run uv run --all-packages python -m unittest discover -s tests/deploy
```

Provozní scénář vyžaduje Docker a sestavený katalog v `dist/release.json`:

```sh
pnpm test:deployment
```

Vytvoří vlastní dočasný Compose projekt, nainstaluje jádro, přidá agendy,
ověří HTTPS a přihlášení, zálohuje data a obnoví je. Offline balíček lze
předat přes `--bundle` přímo skriptu:

```sh
scripts/run uv run --all-packages python -m tests.deploy.smoke --bundle /cesta/k/balicku
```

Release CI spouští tento scénář na nativních Linux amd64 a arm64 runnerech.
Instalační postupy popisuje [nasazení](../operations/deployment.md).

## Závislosti

```sh
pnpm audit
```

React/React DOM a Vitest/coverage se aktualizují společně. Vybraná bezpečnostní
minima jsou v `package.json:pnpm.overrides`. Python závislosti zamyká `uv.lock`.
Audity npm a Python runtime závislostí jsou také součástí [release CI](releases.md).

## Generátor rozvrhu

Průchod od sestavení po převzetí a zveřejnění rozvrhu ověřuje
[`test_timetable_generation.py`](../../../tests/api/modules/timetable/test_timetable_generation.py).
Samostatně ověřujte kolize, požadované vybavení a zachování zamčených hodin.

## Převzetí změny před sloučením do main

```sh
BOD_COVERAGE_TARGET=main scripts/run python3 scripts/checks.py unit --suite web
BOD_COVERAGE_TARGET=main scripts/run python3 scripts/checks.py unit --suite api
corepack pnpm test:e2e
```

[Minima vydání](releases.md#povinné-pokrytí) platí pro celé sady. Cílené běhy
slouží k diagnostice. Přidejte i případ chybného vstupu, odmítnutého oprávnění
nebo přerušení. U sdíleného pole ověřte v prohlížeči oba motivy, fokus, otevření
nabídky a stabilitu okolního obsahu. Příklad je v tests/e2e/controls/control-geometry.spec.ts.
