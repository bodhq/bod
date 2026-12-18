---
title: Mapa kódu
description: Kde začít číst zdrojové soubory a jak sledovat skutečný průchod aplikací.
---

Mapa uvádí hlavní vstupní soubory jednotlivých oblastí a jejich spolupráci.
Odkazy na zdrojové soubory vedou do větve `main`.
Pro konkrétní obrazovku, dotaz nebo překlad použijte
[členění zdrojů frontendu](architecture.md#organizace-zdrojů-agendy).

## Hostitelské aplikace

| Soubor | Odpovědnost |
| --- | --- |
| [API main](../../../apps/api/server/main.py) | Skládá FastAPI aplikaci a registruje společné i modulové routery. |
| [API database](../../../apps/api/server/database.py) | Propojuje migrace jádra s historickým převodem schématu. |
| [ModuleProvider](../../../apps/web/src/application/ModuleProvider.tsx) | Načte frontendové moduly a skládá jejich stránky, navigaci a rozšíření do shellu. |
| [installed-modules](../../../apps/web/src/application/installed-modules.ts) | Zprostředkuje načtení samostatně dodaných frontendových modulů. |
| [Konfigurace modulů](../../../apps/web/config/modules.ts) | Vyhledá lokální agendy pro Vite a Vitest podle manifestů a vstupů balíčků. |
| [Dokumentace](../../../apps/docs/astro.config.ts) | Sestaví web nápovědy ze zdrojů v `docs/content`. |

## Jádro a kontrakty

| Soubor | Odpovědnost |
| --- | --- |
| [module-kit](../../../packages/module-kit/bod_module_kit/__init__.py) | Ověřuje manifesty, vlastnictví tabulek a pořadí závislostí. |
| [Migrace](../../../packages/core-api/bod_core/migrations.py) | Evidují vytvořená schémata a spouštějí změny pouze jejich vlastníka. |
| [Veřejné webové SDK](../../../packages/core-web/src/index.ts) | Definuje veřejný vstup do společných komponent a modulových kontraktů. |
| [Překladový runtime](../../../packages/core-web/src/i18n/runtime.ts) | Vlastní společnou instanci překladů a registraci slovníků agend. |
| [Sestavení slovníků](../../../packages/core-web/src/i18n/catalog.ts) | Skládá české a anglické texty oblastí a při vývoji hlídá duplicitní klíče. |
| [Vizuální tokeny](../../../packages/core-web/src/ui/styles/tokens.css) | Jsou jediným zdrojem společných barev, typografie a dalších vizuálních hodnot. |

## Instalátor

Příkazové rozhraní zůstává v kořenovém balíčku `deploy`; jeho implementace je
soustředěná v `deploy/manager`. Konfigurační soubory a instalační skript jsou
vedle vstupního bodu, aby je šlo snadno najít při sestavení balíčku.

| Soubor | Odpovědnost |
| --- | --- |
| [manager/arguments.py](../../../deploy/manager/arguments.py) | Definuje příkazy, volby a nápovědu. |
| [manager/cli.py](../../../deploy/manager/cli.py) | Spustí zvolenou operaci a obslouží chyby. |
| [manager/self_update.py](../../../deploy/manager/self_update.py) | Ověří kontrolní součet nové verze správce a po úspěšné aktualizaci nahradí původní program. |
| [manager/operations.py](../../../deploy/manager/operations.py) | Řeší stav a životní cyklus služeb, odebrání agend, odinstalaci a cache. |
| [manager/release.py](../../../deploy/manager/release.py) | Ověří katalog a připraví neměnný runtime z přesných balíčků. |
| [manager/artifacts.py](../../../deploy/manager/artifacts.py) | Předává ORAS stahování a export připnutých OCI artefaktů. |
| [manager/installation.py](../../../deploy/manager/installation.py) | Spravuje konfiguraci jedné školy, Compose, aktivaci, zálohu a obnovu. |
| [manager/console.py](../../../deploy/manager/console.py) | Formátuje průběh, JSON a soukromou diagnostiku; nerozhoduje o školních datech. |

## Příklad: přidání učeben

1. `manager/cli.py` přijme `bod modules add rooms` a zjistí dosavadní výběr.
2. `manager/release.py` doplní požadovanou evidenci školy podle manifestu.
3. `manager/artifacts.py` stáhne chybějící balíčky přes ORAS.
4. `manager/release.py` sestaví a ověří nový runtime vedle běžící instalace.
5. `manager/installation.py` vytvoří zálohu a přepne služby na připravenou sestavu.
6. API při startu provede migrace potřebných schémat. Web načte novou agendu.

Rozdělení podle vrstev vysvětluje [architektura](architecture.md).
Pravidla popisu souborů a veřejných rozhraní jsou v [psaní dokumentace](documentation.md).
