---
title: Testování
description: Kontrolní příkazy, testovací prostředí a rozdělení scénářů.
---

# Testování

Příkazy spouštěj z kořene repozitáře po instalaci podle
[vývojového návodu](setup.md). Testy používají dočasné databáze
nebo explicitní `TEST_*` adresy.

## Kontrolní příkazy

| Příkaz | Rozsah |
| --- | --- |
| `pnpm lint` | Python a frontendové zdroje |
| `pnpm typecheck` | Python, web a generovaný API klient |
| `pnpm test` | Jednotkové sady API, instalátoru a webu |
| `pnpm build` | Produkční frontend a samostatné agendy |
| `pnpm check` | Lint, typy, jednotkové testy a build |
| `pnpm test:e2e` | Prohlížečové scénáře |

## Uspořádání scénářů

| Složka | Odpovědnost |
| --- | --- |
| `tests/api/core` | Identity, oprávnění, ochrana dat a společné API služby |
| `tests/api/modules` | API jedné školní agendy, rozdělené podle modulu |
| `tests/api/application` | Spuštění a provoz hostitelské aplikace |
| `tests/api/workflows` | Průchody přes více agend a společné kontrakty |
| `tests/api/architecture` | Registrace modulů a architektonické hranice |
| `tests/api/factories` | Sdílené sestavení doménových dat pro API scénáře |
| `tests/api/support` | Pomocné funkce pro HTTP, SQLite a náhrada Redis |
| `tests/api/fixtures` | Sdílené vstupy pro opakovatelné scénáře |
| `tests/tooling` | Kontrola formátu commitů a pravidel nástrojů |
| `tests/deploy` | Instalátor, balíčky, aktivace, zálohy a obnova |
| `tests/web/core` | Přístupy, účty, API klient, přihlášení a sdílené UI |
| `tests/web/architecture` | Kontrola hranic mezi jádrem, hostem a agendami |
| `tests/web/modules` | Chování školních agend |
| `tests/web/application` | Zapojení agend a společné přehledy |
| `tests/e2e` | Ovládání aplikace v prohlížeči |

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
Testy nástrojů spustíte přes `python3 -m unittest discover -s tests/tooling`.

## API

```sh
scripts/run uv run --all-packages pytest
scripts/run uv run --all-packages pytest tests/api/modules --no-cov
```

Konfiguraci vlastní kořenový `pyproject.toml`. Jednotkové testy používají
SQLite a lokální limiter. Práh pokrytí určuje `pyproject.toml`;
aktuální pilotní výjimku a cílové pokrytí popisuje
[CI a vydávání](releases.md).

Scénáře označené `postgres` nebo `redis` používají skutečné služby. Nastav
`TEST_POSTGRES_URL` a `TEST_REDIS_URL` na testovací prostředí a spusť:

```sh
scripts/run uv run --all-packages pytest -m 'postgres or redis' --no-cov
```

PostgreSQL testy vytvářejí schémata s náhodným názvem a po testu je odstraní;
role potřebuje právo vytvořit schéma. Redis testy používají vlastní náhodné
klíče. Bez odpovídajících proměnných se integrace přeskočí. CI používá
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

Existující testovací server lze předat přes `PLAYWRIGHT_BASE_URL`
a `PLAYWRIGHT_SKIP_WEBSERVER=1`. `PLAYWRIGHT_IGNORE_HTTPS_ERRORS=1` umožňuje
místní test s nedůvěryhodným certifikátem.

Scénáře v `tests/e2e/scenarios` vyžadují oddělenou testovací školu
a přihlašovací soubor mimo repozitář. Před spuštěním nastav prostředí podle
argumentů příslušného scénáře.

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
