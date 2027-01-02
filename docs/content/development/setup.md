---
title: Lokální vývoj
description: Spuštění API, webu, databáze a vývojových nástrojů v jednom repozitáři.
---

# Lokální vývoj

Pro vyzkoušení vývojové verze použijte fiktivní školní data.
Připravte si Git, běžící Docker s Compose a následující nástroje.

| Nástroj | Verze                                                      |
| ------- | ---------------------------------------------------------- |
| Node.js | [`.nvmrc`](../../../.nvmrc)                                |
| pnpm    | `packageManager` v [`package.json`](../../../package.json) |
| Python  | [`.python-version`](../../../.python-version)              |
| uv      | 0.11.0 v CI                                                |

## První spuštění

Pokud ještě nemáte zdrojové soubory, stáhněte repozitář.

```sh
git clone https://github.com/bodhq/bod.git
cd bod
```

Následující příkazy spouštějte z kořene repozitáře.

```sh
pnpm install --frozen-lockfile
pnpm dev:setup
cp -n .env.example .env
pnpm db:dev
pnpm dev
```

Existující `.env` nepřepisujte. Pro lokální HTTP má obsahovat
`COOKIE_SECURE=false` a původ `http://localhost:3000`, stejně jako
[`.env.example`](../../../.env.example). Ponechte soubory se zámky verzí beze změny.

| Služba     | Adresa                  |
| ---------- | ----------------------- |
| Web        | `http://localhost:3000` |
| API        | `http://localhost:8000` |
| PostgreSQL | `localhost:5433`        |
| Redis      | `localhost:6379`        |
| ClamAV     | `127.0.0.1:3310`        |

`pnpm db:dev` spouští také antivirovou kontrolu příloh. U staršího souboru
`.env` doplňte `CLAMAV_HOST=127.0.0.1` a restartujte API, aby kontrolovalo
všechny nové přílohy. Pokud hostitele nenastavíte, samostatné API vyžaduje
ClamAV na místním počítači pro ZIP, dokumenty založené na ZIP, SVG
a zdrojové soubory označené v OpenAPI příznakem `x-source`.
Při změně portu nastavte stejnou hodnotu `CLAMAV_PORT` pro Compose i API.

API při startu provede verzovanou inicializaci databáze.
Podrobnosti jsou v [migracích API](../../../apps/api/README.md#migrace).

## První správce

Po spuštění API otevřete druhý terminál v kořeni repozitáře.

```sh
scripts/run uv run --locked --all-packages python -m server.scripts.bootstrap_admin
```

Skript vypíše náhodné dočasné heslo. Při prvním přihlášení aplikace vyžádá
jeho změnu. Přihlašovací údaje neukládejte do repozitáře.

## Interaktivní ukázka všech deseti agend

Po instalaci závislostí a přípravě prostředí pomocí `pnpm dev:setup`
spusťte Docker a z kořene projektu příkaz `pnpm demo`. Ukázka používá
samostatný projekt Compose `bod-demo`, PostgreSQL na portu 55434 a Redis
na portu 56380. Web běží na [localhost:3100](http://localhost:3100) i na [127.0.0.1:3100](http://127.0.0.1:3100),
API na portu 8100. Vite obsluhuje i zdroje agend. Pro kontrolu příloh musí běžet
také místní ClamAV podle pokynů výše.

Při prvním spuštění si nová škola vytvoří soukromý soubor `identity.key`
ve svém adresáři vedle hesla. Slouží k šifrování pozvánek i při předání
bez e-mailu. Při obnově zachovejte stejný klíč. Starší ukázky bez tohoto
souboru dál používají původní `CREDENTIAL_ENCRYPTION_KEY` z prostředí
nebo z místního `.env`. Klíč nepatří do repozitáře ani do protokolů.

Pro oběd mezi hodinami a odpolední výuku použijte `pnpm demo -- --afternoon`.
Druhá škola běží na [127.0.0.1:3101](http://127.0.0.1:3101) a ukládá
stav i heslo do `~/bod-demo-afternoon`. Původní škola zůstane beze změny.

Pokud už běží databáze a Redis připravené odpolední školy a samostatný
Vite na portu 3101, spustí `pnpm demo -- --afternoon --api-only` pouze API
na portu 8000 pro výchozí proxy Vite. Příkaz zachová data i běžící web.
Pro samostatné Vite na portu 3000 spusťte místo toho
`pnpm demo -- --afternoon --api-only --web-port 3000`. Běžné vývojové API
používá jinou databázi, ve které ukázkové účty nemusí existovat.
API spouštějte přes modul Uvicornu. Při spuštění přes `python -` nedokáže
samostatný proces generátoru rozvrhu načíst vstupní soubor.

První příprava trvá několik minut. Přístupové údaje a stav zůstanou v
`~/bod-demo` mimo repozitář. Heslo ukázkových účtů najdete v souboru
`~/bod-demo/password`. Nepoužívejte skutečná školní data. Všechny účty
sdílejí heslo, včetně správce. Ukázku nezpřístupňujte mimo počítač.

| Účet             | Co vyzkoušet                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------- |
| `skola.admin`    | V Rozvrhu vyberte plán Dílna rozvrhu, přesuňte hodinu a spusťte kontrolu. Projděte školu, učebny a suplování. |
| `skola.ucitel01` | Dokončete zápis v třídnici, vyřiďte omluvenku, zkontrolujte úkoly a výsledky ankety.                          |
| `skola.zak001`   | Hlasujte o výletu, odevzdejte rozpočet, opravte vrácenou rovnici a projděte známky.                           |
| `skola.rodic01`  | Přepněte mezi dětmi, otevřete docházku, omluvte hodiny a přečtěte si zprávu o konzultacích.                   |

Pro současné přihlášení do různých rolí použijte oddělené profily prohlížeče.
Ve třídě 1.A navazuje hlasování o výletu na konverzaci a úkol z matematiky.
V kalendáři jsou zveřejněné akce i návrhy. V rezervacích vyzkoušejte změnu
počtu tabletů a střet s rezervací projektoru.

Běh ukončíte pomocí Ctrl+C. Další spuštění otevře stejnou školu včetně
vašich změn. Termíny zůstanou vztažené k prvnímu spuštění. Změny webu agend
se projeví po uložení souboru. Při přerušení
přípravy zachovejte databázi i soubory stavu a spusťte příkaz znovu.

## Místní ukázková škola

Pro předvedení rozvrhu, suplování a třídnice použijte prázdnou místní instalaci
s agendami školy, učeben, rozvrhu a třídnice. Skript vytvoří 49 účtů se
společným heslem. Používejte ho pouze v oddělené ukázce s fiktivními daty.

Aktivní role správce potřebuje `users.manage`, `school.manage`, `rooms.manage`,
`timetable.edit`, `timetable.publish` a `timetable.substitute`. Skript před
vytvářením dat vypíše chybějící oprávnění. Role sám nemění.

Do soukromého souboru JSON mimo repozitář uložte pole `username` a `password`
správce po změně prvního hesla. Proměnnou prostředí `BOD_DEMO_PASSWORD`
nastavte na jiné heslo o délce 12 až 128 znaků. Datum zvolte v aktuálním
školním roce tak, aby do něj patřily i dva předchozí týdny výuky.

```sh
python3 scripts/playground/school.py --url http://localhost:3000 \
  --credentials "$HOME/bod-demo/admin.json" \
  --state "$HOME/bod-demo/state.json" --date RRRR-MM-DD
```

Nahraďte `RRRR-MM-DD` datem ukázky. Při přerušení ponechte stejnou adresu,
datum, heslo a soubor stavu. Soubor může obsahovat dočasná hesla.
Každý ze šesti rodičů dostane pro dvě děti přístup ke čtení a podávání
omluvenek na daný školní rok. Pokud přístup někdo odvolal nebo omezil,
zkontrolujte [oprávnění rodiče](../preview/school.md#přístup-rodičů-a-kontaktů).
Skript odvolané oprávnění neobnoví.

## API klient

Při prvním spuštění `pnpm dev:setup` vygeneruje klienta z verzovaného
schématu. Příkaz `pnpm check:api` porovná schéma s aktuálním serverem
bez zápisu. Postup při změně rozhraní popisuje [práce s API](api.md).

Kontroly změn popisuje [testování](testing.md), pravidla členění
[architektura](architecture.md) a práci s tokeny [sdílené rozhraní](design-system.md).

## Editor a lokální potíže

Ve VS Code otevřete kořen repozitáře a jako Python interpreter vyberte
cestu, kterou vypíše `pnpm python:path`. Projekt používá kořenový `pyrightconfig.json`.
Po změně prostředí restartujte Python language server.

| Problém                     | Ověření                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------- |
| Chybí Python balíčky        | Zopakujte `pnpm dev:setup`                                                                  |
| Editor nenachází `server`   | Spusť `scripts/run uv run --all-packages python -c 'import server; print(server.__file__)'` |
| API se nepřipojí k databázi | Ověřte Docker, `pnpm db:dev` a adresu v `.env`                                              |

SQLite slouží testům; provozní databází je PostgreSQL.

## Sestavení a instalovatelné agendy

```sh
pnpm build
scripts/run uv run --all-packages python -m scripts.packages build school
```

První příkaz sestaví host i agendy. Druhý připraví pouze balíček školy
(wheel, frontend a manifest) do `dist/packages/school/<architektura>`. Nepublikuje jej.
Obraz samotného API jádra sestaví `pnpm build:api`.

Ve vývoji API načítá všechny workspace wheels (`scripts/run uv run --all-packages`).
Příkazy `pnpm dev`, `pnpm dev web` a `pnpm demo` načítají agendy přímo
z `modules/*/web/src`. Po uložení CSS se změní styly otevřené stránky.
React Fast Refresh u podporovaných komponent zachová i jejich stav.
Změny sdílených exportů mohou vyvolat obnovení celé stránky. Při přidání
nebo odebrání agendy restartujte vývojové prostředí kvůli registraci API a rozšíření.

Pro ověření distribuovaných balíčků spusťte `BOD_FEDERATED=1 pnpm dev`.
Tento režim sestaví agendy a spustí server na portu 8080. Pro průběžné
sestavování jedné agendy použijte v dalším terminálu například
`pnpm --filter @bod/school build --mode development --watch`.
Po změně manifestu se stránka obnoví. V ukázce lze stejný režim zapnout
přes `BOD_FEDERATED=1 pnpm demo`. Ukázka využije existující balíčky,
které lze aktualizovat příkazem `pnpm modules:build:dev`.

Bez školních agend lze API spustit s `BOD_MODULES=none`. V produkci určuje
skutečně nainstalované wheels a jejich verze `BOD_MODULES_FILE`; nejde o
přepínač schovávající funkce plného obrazu.

## Cache a generované soubory

Běžné příkazy `pnpm` používají `scripts/run`, který ukládá Python prostředí,
bytecode, mypy, Ruff a reporty do `$XDG_CACHE_HOME/bod/<identita-checkoutu>`
(výchozí `~/.cache/bod`). Pro samostatný běh můžete zadat vlastní `BOD_CACHE_DIR`. Vite, Vitest a Playwright mají cache a reporty také
mimo checkout. Cestu k Pythonu vypíše `pnpm python:path`; `.venv` v projektu
není potřeba. pnpm používá společný store v `~/.cache/pnpm/store`.

Vlastní Python příkazy spouštějte přes `scripts/run uv run --all-packages …`.
Samostatné `uv sync` bez wrapperu používá standardní `.venv` uv a znovu ji
vytvoří. `node_modules` zůstává u balíčků kvůli standardnímu rozlišení Node;
`dist` a generovaný API klient vznikají při sestavení a neverzují se.

Produkční instalace nepotřebuje checkout, Node, uv ani vývojové cache.
Cache OCI balíčků patří do dat instalace: umožňuje opětovně využít stažené
artefakty při přidání agendy nebo aktualizaci.

## Workspace a konfigurace

`uv.lock` a `pnpm-lock.yaml` patří do kořene: každý zamyká celý svůj workspace,
včetně všech agend. Balíčky nemají vlastní lockfiles. Python metadata patří do
`pyproject.toml` konkrétního balíčku; aplikace API nepotřebuje `package.json`.
Společná pravidla TypeScriptu jsou v `tsconfig.base.json`, aplikace a API klient
je rozšiřují vlastními cestami a vstupy. Samostatný npm balíček pro konfiguraci
není potřeba.

Modulový balíček obsahuje také uzamčené externí Python wheels pro produkční
prostředí. `--arch amd64` nebo `--arch arm64` vybere cíl; výchozí odpovídá
lokálnímu CPU. Když pro knihovnu chybí binární wheel, build skončí chybou;
správce školy nepotřebuje kompilátor. Přidání knihovny kompatibilní s jádrem
nevyžaduje změnu core image.

Build backend Python balíčků je připnutý v jejich `build-system.requires`.
Jeho aktualizace patří do běžného dependency PR; nevydávej jiný obsah pod
již použitou verzí modulu. Publikátor porovnává existující blob digesty a
změněnou verzi odmítne přepsat.

## Obnovení sdíleného SDK ve vývoji

Module Federation využívá optimalizované závislosti Vite. Pokud po změně
`packages/core-web` vidíš starou podobu komponenty i po obnovení stránky,
zastavte vývojový server webu a spusťte ho jednou s obnovením optimalizace:

```sh
pnpm --filter @bod/web dev --force
```

Není potřeba mazat `node_modules` ani lockfiles. Produkční sestavení vzniká přímo ze zdrojů.

## Když se něco nedaří

Na [Discordu](https://discord.gg/EVzeUAKp7c) uveďte operační systém,
verze nástrojů a příkaz, u kterého jste se zastavili. Před sdílením chybové
zprávy odstraňte hesla, přístupové adresy, tokeny a údaje o osobách.
Soubor `.env` nesdílejte.

## Každodenní práce

`pnpm run help` vypíše hlavní operace. Za příkazem uveďte cíl, například
`pnpm dev web`, `pnpm build docs` nebo `pnpm format python`. Bez cíle zůstává
původní rozsah. `pnpm dev doctor` ověří dostupnost nástrojů, Dockeru,
konfigurace a vytvořeného klienta. Nečte hodnoty z `.env` ani nespouští služby.

- `pnpm dev db` připraví místní služby. `pnpm dev` spustí web a API.
- `pnpm test api` a `pnpm test web` spouštějí oddělené sady. Pouze web potřebuje
  generování klienta. `pnpm test e2e` běží samostatně přes Playwright.
- `pnpm run test --help` vypíše také instalační a integrační sady.
  Jejich [předpoklady a izolace](testing.md) zůstávají stejné.

## Komunitní modul vedle IS

Příkaz `pnpm bodx` používá nainstalovaný nástroj z PATH. Pro souběžný vývoj
jednou vyberte vlastní důvěryhodný klon [bodx](https://github.com/bodhq/bodx).
Cesty v ukázce nahraďte skutečnými cestami.

```sh
git config --local bod.bodxProject ../bodx
pnpm bodx --version
pnpm bodx doctor ../library
pnpm bodx check ../library
pnpm bodx dev ../library
```

Nastavení je místní pro tento klon. Proměnná `BODX_PROJECT` má přednost před
nastavením Gitu. Volbu zrušíte přes `git config --local --unset bod.bodxProject`.
Vybraný klon používá vlastní uzamčené prostředí uv. Cílem je tento kořen bodu
přes `BODX_AGAINST`. Parametr `--against` jej může přepsat. U staršího bodx
předejte výslovně `--against .`. Náhled spouští důvěryhodný kód s fiktivními
daty, modul tím neinstalujete do školy.

## Přehled příkazů z kořene

Příkazy v tabulce spouštějte pomocí `pnpm`, například `pnpm check:api`.
Vstupy určuje kořenový `package.json`, postupy skládá `scripts/workspace.py`.
Po chybě se další kroky nespustí. Pro diagnostiku zopakujte jen neúspěšný
krok se stejnou konfigurací. Kontroly v CI mají [vlastní výběr sad](releases.md).

| Příkaz                                                                       | Vstupy, výsledek a vliv na prostředí                                                                                                                                                                       |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hooks:install`, `dev:setup`                                                 | První nastaví místní Git na `.githooks`. Druhý navíc synchronizuje uzamčené prostředí uv a generuje klienta. Hooky kontrolují zprávu commitu a rozsah před odesláním přes `scripts/commit_conventions.py`. |
| `python:path`                                                                | Vypíše cestu k Pythonu ve workspace pro nastavení editoru.                                                                                                                                                 |
| `db:dev`, `db:seed`                                                          | Docker Compose načte `.env` a čeká na vývojové služby. Seed zapisuje do nakonfigurované databáze. Používejte pouze samostatnou cvičnou databázi.                                                           |
| `dev`, `demo`, `web:dev`, `api:dev`                                          | První spustí web s živými změnami agend a API. `demo` spustí místní ukázkovou školu (`scripts.playground`). Další dvě varianty spouštějí samotný Vite nebo Uvicorn na portu 8000.                          |
| `modules:build:dev`, `modules:build`, `modules:dev`                          | První dvě varianty sestaví vývojové nebo produkční soubory agend. Poslední poskytuje již sestavený obsah na lokálním portu 8080.                                                                           |
| `api:openapi`, `check:api`                                                   | První přepíše verzované schéma podle Pythonu. Druhý pouze porovná definice a vrátí chybu při odchylce.                                                                                                     |
| `gen:client`, `gen:api`                                                      | Obnoví klienta z uloženého schématu. Druhá varianta předtím spustí také export OpenAPI.                                                                                                                    |
| `lint`, `format`, `typecheck`                                                | Kontrola pravidel, zápis formátování do souborů, případně vygenerování klienta a kontrola typů. Formátování mění pracovní strom.                                                                           |
| `test`, `test:e2e`                                                           | První obnoví klienta a spustí jednotkové sady. Druhý spustí samostatné scénáře v prohlížeči. Požadavky na služby a fiktivní data uvádí [testování](testing.md).                                            |
| `test:visual`, `test:spacing`                                                | První ověří CSS, vzhled, nastavení a přístupnost v prohlížeči. Druhý vybere scénáře pro rozestupy.                                                                                                         |
| `test:visual:audit`, `test:visual:snapshots`, `test:visual:snapshots:update` | Hloubkový desetipravidlový audit všech rolí a podkategorií, pixelová regrese v pinovaném Linux Dockeru a vědomá aktualizace referenčních snímků.                                                           |
| `lint:css`, `audit:css`                                                      | Oba spustí Stylelint a kontrolu stylů. Druhý vypíše všechny nálezy k revizi.                                                                                                                               |
| `test:deployment`, `test:load`                                               | Zkouška instalace v dočasných projektech Dockeru a samostatný zátěžový scénář. Obojí spouštějte na izolovaném stroji s dostatkem místa.                                                                    |
| `build:web`, `build:api`, `build`                                            | Sestavení webu, místního obrazu Dockeru `bod-api:local` nebo kontrola smlouvy API s vygenerováním klienta a sestavením webu. Obraz API se při souhrnném sestavení nevytváří.                               |
| `catalog:check`                                                              | Ověří místní přehled komunitních modulů. Do školní instalace nic nepřidává.                                                                                                                                |
| `catalog:pilot`                                                              | Porovná přehled aplikace se souborem `../registry/public.json`. Při rozdílu skončí chybou. S volbou `--preview` vypíše změny, s `--write` aktualizuje místní kopii po kontrole historie.                   |
| `check`                                                                      | Ověří schéma, vytvoří klienta, zkontroluje pravidla a typy, spustí jednotkové sady a sestaví web. Prohlížeč, integrace a vydání mají samostatné kontroly.                                                  |
| `docs:dev`, `docs:build`, `docs:preview`                                     | Vývojový server příruček, statická sestava Astro a její místní náhled. Maturitní práci v kontejneru TeX Live sestaví `python3 -m scripts.workspace thesis`.                                                |
| `help`, `doctor`                                                             | Spouštějte přes `pnpm run help` a `pnpm run doctor`. Jde o přehled a diagnostiku. Samotné `pnpm doctor` patří správci balíčků.                                                                             |
| `bodx`                                                                       | Předá argumenty nástroji pro komunitní moduly a nastaví cíl na aktuální IS.                                                                                                                                |
| `audit:repo`                                                                 | Prověří pevně zapsané adresy a přístupy, kopie funkcí Pythonu a strukturu JSX.                                                                                                                             |
| `audit:ui`                                                                   | Vyhledá podobné struktury komponent k ruční revizi.                                                                                                                                                        |
| `format:web`, `format:python`, `format:docs`                                 | Upraví pouze webové zdroje, Python nebo Markdown a YAML.                                                                                                                                                   |
| `lint:layout`, `lint:docs`                                                   | Ověří rozestupy mezi deklaracemi nebo formátování Markdownu a YAML bez zápisu.                                                                                                                             |
