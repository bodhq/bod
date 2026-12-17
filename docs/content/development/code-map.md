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

| Soubor | Odpovědnost |
| --- | --- |
| [cli.py](../../../deploy/cli.py) | Parsuje příkazy a skládá požadovanou operaci. |
| [operations.py](../../../deploy/operations.py) | Řeší stav a životní cyklus služeb, odebrání agend, odinstalaci a cache. |
| [release.py](../../../deploy/release.py) | Ověří katalog a připraví neměnný runtime z přesných balíčků. |
| [artifacts.py](../../../deploy/artifacts.py) | Předává ORAS stahování a export připnutých OCI artefaktů. |
| [installation.py](../../../deploy/installation.py) | Spravuje konfiguraci jedné školy, Compose, aktivaci, zálohu a obnovu. |
| [console.py](../../../deploy/console.py) | Formátuje průběh, JSON a soukromou diagnostiku; nerozhoduje o školních datech. |

## Příklad: přidání učeben

1. `cli.py` přijme `bod modules add rooms` a zjistí dosavadní výběr.
2. `release.py` doplní požadovanou evidenci školy podle manifestu.
3. `artifacts.py` stáhne chybějící balíčky přes ORAS.
4. `release.py` sestaví a ověří nový runtime vedle běžící instalace.
5. `installation.py` vytvoří zálohu a přepne služby na připravenou sestavu.
6. API při startu provede migrace potřebných schémat. Web načte novou agendu.

Rozdělení podle vrstev vysvětluje [architektura](architecture.md).
Pravidla popisu souborů a veřejných rozhraní jsou v [psaní dokumentace](documentation.md).
