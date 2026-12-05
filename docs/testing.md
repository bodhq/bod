# Testování

Příkazy spouštěj z kořene repozitáře po instalaci podle
[vývojového návodu](development.md). Testy používají dočasné databáze
a explicitní `TEST_*` adresy místo provozní databáze z `.env`.

## Úplná kontrola

```sh
pnpm --filter @bod/e2e exec playwright install chromium
pnpm gen:api
pnpm check
pnpm test:e2e
```

`pnpm check` ověří lint, typy, unit testy a produkční build.
Prohlížečové scénáře spouští samostatný `pnpm test:e2e`. CI kontroluje také aktuálnost OpenAPI snapshotu, PostgreSQL/Redis
integrace a sestavení jádra i samostatných modulů. Testování není automatické nasazení.

## Bezpečnost závislostí

```sh
pnpm audit
```

React/React DOM i Vitest/coverage
musí dál mít spojené verze. Bezpečnostní minima vybraných tranzitivních balíčků
jsou v `package.json:pnpm.overrides`; při údržbě kontroluj i je a `uv.lock`.
Dependabot sleduje npm i Python workspace, ale jeho seznam alertů na default
větvi nemusí odpovídat rozpracované pracovní větvi.

## API

```sh
scripts/run uv run --all-packages pytest
scripts/run uv run --all-packages pytest tests/api/domain --no-cov
```

API testy mají jednu konfiguraci v kořenovém `pyproject.toml` a společné místo:

| Složka | Obsah |
| --- | --- |
| `tests/api/core` | Účty, relace, oprávnění, média a limity přihlášení |
| `tests/api/domain` | Školní agendy, jejich pravidla a kontrakt |

Test aktivních rolí používá aktuální rozvrhové API a běží bez výjimky.
Testy editoru rozvrhu i regresní scénáře školních workflow jsou v
`tests/api/domain`; běžný příkaz je automaticky zahrnuje. Duplicitní testy
odstraněného prototypu byly odstraněny; validace a přístup k rozvrhu se ověřují
nad současnými UUID identitami a verzovaným API.

Běžné testy používají dočasné SQLite a lokální limiter. Pokrytí API má práh
80 %. SQLite adaptér převádí zapisované časy do UTC a datum výuky do školního
pásma, aby neztrácel význam offsetů. Nenahrazuje ověření PostgreSQL zámků,
triggerů a migrací. Scénáře s markerem `postgres` ověřují i nezávislé zápisy
docházky a převod dříve neukončených intervalů.
Integrační job CI používá samostatné služby PostgreSQL a Redis a spouští
existující scénáře s markerem `postgres` nebo `redis`.

PostgreSQL testy vytvářejí schémata s náhodným názvem a po testu je odstraní;
role potřebuje právo vytvořit schéma. Redis testy používají vlastní náhodné
klíče. Bez příslušných `TEST_*` proměnných se integrace přeskočí. CI používá
PostgreSQL 16 a Redis 7, stejné hlavní verze jako produkční Compose.

## Web

```sh
pnpm --filter @bod/web test
pnpm --filter @bod/web typecheck
pnpm --filter @bod/web lint
```

Vitest načítá testy z `tests/web`; závislosti a aliasy řeší vůči `apps/web`,
aby fungoval i čistý checkout bez hoistovaných balíčků. Jednotkové testy
mockují síť a nepotřebují běžící API. Ověřují také relace, změny rolí,
cache mezi účty a [hranice frontendových vrstev](architecture.md#frontend).
Produktové tokeny a použití značky popisuje [design system](design-system.md#tokeny).

## Prohlížeč

```sh
pnpm --filter @bod/e2e test
```

Playwright spustí vývojový web na `http://localhost:3000`. Testy ověřují
načtení stránky, chyby přihlášení, styly formulářů, logo, veřejné soubory
přihlášení, omezení pohybu, automatickou přístupnost ve světlém a tmavém motivu
a ovládání přihlášení při zvětšení textu na 200 %. Síťové chyby přihlášení se simulují v prohlížeči.
Kompletní školní workflow tím pokryté není.

Vitest používá nejvýše dva workery, Playwright jeden. Kontroly tak nezatěžují
stejný počítač neomezeným počtem souběžných prohlížečů a procesů.
Reporty Vitestu a Playwrightu ukládá konfigurace mimo checkout do cache bod.


Regresní testy webu ověřují také výběr propojeného dítěte pro vlastní rodičovskou
roli, načítání dalších stránek osobních záznamů, uložení docházky podle seznamu
žáků hodiny a rozhodnutí o konkrétní absenci ze schránky omluvenek. Tyto testy
simulují HTTP odpovědi; oprávnění a transakce nad skutečnou databází ověřuje
integrační sada API.

`personal-attendance.test.tsx` ověřuje datum, předmět, minuty a stav žádosti,
výlučný konec období ve všech stránkách API, hromadný výběr nejvýše 100
záznamů, potvrzení změny dítěte a zachování rozepsaného důvodu při chybě.
Při konfliktu 409 se zablokuje opakované podání vybraných záznamů; žádost se
bez zásahu uživatele nezúží ani znovu neodešle. HTTP odpovědi odpovídají
původnímu kontraktu: docházka neobsahuje termín, názvy ani stav žádosti.
Frontend je spojuje z existujících endpointů a čekající stav označuje pouze
podle detailu vlastního podání. Stav druhého rodiče bez důkazu neodvozuje.

Existující testovací server lze předat přes `PLAYWRIGHT_BASE_URL`
a `PLAYWRIGHT_SKIP_WEBSERVER=1`. `PLAYWRIGHT_IGNORE_HTTPS_ERRORS=1` patří
pouze k lokálnímu testu s nedůvěryhodným certifikátem.

### Backendové přehledy ve frontendu

Regresní sada `tests/web/application/timetable-overview.test.tsx` ověřuje názvy učitelských
hodin bez oprávnění správy školy, editor pouze s `timetable.edit`, serverové
počty úvazků, zákaz úprav i opakování neúspěšného načtení přehledu. Při úpravě
položky odděluje popisky místností od `expected_state`, aby přísný kontrakt
backendu přijal revizní stav. Příprava úvazků se testuje i bez existující varianty.
HTTP odpovědi v této sadě jsou simulované; skutečný zápis a následné načtení
byly ověřené také v izolované preview škole.

Existující provozní průchod `scripts/run uv run --all-packages python -m tests.deploy.smoke` používá vydání
z `dist/release.json` nebo parametr `--bundle`. Spouští se jen výslovně
a vytváří vlastní dočasné Docker projekty. Postup instalace je v
[nasazení](deployment.md).

## Uspořádání scénářů

`tests/web/core` ověřuje povinné jádro, `tests/web/modules` školní agendy
a `tests/web/application` jejich zapojení. Vitest konfiguraci vlastní webová
aplikace; zahrnuje všechny tyto podadresáře.

Playwright specifikace jsou v `tests/e2e`. Ručně spouštěné školní a mobilní
scénáře jsou v `tests/e2e/scenarios`; potřebují oddělenou demonstrační školu
a přihlašovací soubor mimo repozitář. Reporty nepatří do veřejných docs.

Release má povinný provozní průchod `pnpm test:deployment` na nativních Linux
amd64 a arm64 runnerech. Začne samotným jádrem, následně připraví a aktivuje
agendy nad stejnou databází, ověří zálohu a obnovu. Vyžaduje sestavený katalog
v `dist/release.json` nebo explicitní offline bundle; nepoužívá vývojovou školu.
Vitest zahrnuje do pokrytí i zdroje knihoven a agend mimo `apps/web`.
