---
title: Lokální vývoj
description: Spuštění API, webu, databáze a vývojových nástrojů v jednom repozitáři.
---

# Lokální vývoj

Pro vyzkoušení vývojové verze použijte fiktivní školní data.
Připravte si Git, běžící Docker s Compose a následující nástroje.

| Nástroj | Verze |
| --- | --- |
| Node.js | [`.nvmrc`](../../../.nvmrc) |
| pnpm | `packageManager` v [`package.json`](../../../package.json) |
| Python | [`.python-version`](../../../.python-version) |
| uv | Aktuální stabilní verze |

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

| Služba | Adresa |
| --- | --- |
| Web | `http://localhost:3000` |
| API | `http://localhost:8000` |
| PostgreSQL | `localhost:5433` |
| Redis | `localhost:6379` |

API při startu provede verzovanou inicializaci databáze.
Podrobnosti jsou v [migracích API](../../../apps/api/README.md#migrace).

## První správce

Po spuštění API otevřete druhý terminál v kořeni repozitáře.

```sh
scripts/run uv run --all-packages python -m server.scripts.bootstrap_admin
```

Skript vypíše náhodné dočasné heslo. Při prvním přihlášení aplikace vyžádá
jeho změnu. Přihlašovací údaje neukládejte do repozitáře.

## API klient

Po změně rozhraní serveru obnovte schéma i klienta.

```sh
pnpm gen:api
```

Příkaz exportuje kontrakt do `apps/api/schema/openapi.json` a vytvoří
TypeScript klienta v `packages/api-client/src`. `pnpm gen:client` obnoví
pouze klienta z existujícího kontraktu. Generované zdroje se neverzují
a ručně se neupravují. Běžící API nabízí `/openapi.json` a dokumentaci `/docs`.
Konfiguraci generování vlastní `packages/api-client/openapi-ts.config.ts`.

Kontroly změn popisuje [testování](testing.md), pravidla členění
[architektura](architecture.md) a práci s tokeny [design system](design-system.md).

## Editor a lokální potíže

Ve VS Code otevřete kořen repozitáře a jako Python interpreter vyberte
cestu, kterou vypíše `pnpm python:path`. Projekt používá kořenový `pyrightconfig.json`.
Po změně prostředí restartujte Python language server.

| Problém | Ověření |
| --- | --- |
| Chybí Python balíčky | Zopakujte `pnpm dev:setup` |
| Editor nenachází `server` | Spusť `scripts/run uv run --all-packages python -c 'import server; print(server.__file__)'` |
| API se nepřipojí k databázi | Ověřte Docker, `pnpm db:dev` a adresu v `.env` |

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
Web načítá stejná MF rozhraní jako produkce; `pnpm dev` před spuštěním
sestaví moduly a spustí jejich lokální statický server. Po úpravě frontendové
agendy zopakujte `pnpm --filter @bod/school build --mode development`.
Pro všechny agendy použijte `pnpm modules:build:dev`. Vývojové sestavení
zachovává starší soubory s hashem pro již otevřené stránky. Produkční
`pnpm modules:build` výstup čistí a vytváří samostatný aktuální balíček.

Bez školních agend lze API spustit s `BOD_MODULES=none`. V produkci určuje
skutečně nainstalované wheels a jejich verze `BOD_MODULES_FILE`; nejde o
přepínač schovávající funkce plného obrazu.

## Cache a generované soubory

Běžné příkazy `pnpm` používají `scripts/run`, který ukládá Python prostředí,
bytecode, mypy, Ruff a reporty do `$XDG_CACHE_HOME/bod/<identita-checkoutu>`
(výchozí `~/.cache/bod`). Vite, Vitest a Playwright mají cache a reporty také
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

Není potřeba mazat `node_modules` ani lockfiles. Samostatně sestavované agendy
obnovte příkazem `pnpm modules:build:dev`. Produkční sestavení vzniká přímo ze zdrojů.

## Když se něco nedaří

Na [Discordu](https://discord.gg/EVzeUAKp7c) uveďte operační systém,
verze nástrojů a příkaz, u kterého jste se zastavili. Před sdílením chybové
zprávy odstraňte hesla, přístupové adresy, tokeny a údaje o osobách.
Soubor `.env` nesdílejte.
