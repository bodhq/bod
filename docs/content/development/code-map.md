---
title: Mapa kódu
description: Kde začít číst zdrojové soubory a jak sledovat skutečný průchod aplikací.
---

Mapa uvádí hlavní vstupní soubory jednotlivých oblastí a jejich spolupráci.
Na webu vedou odkazy na zdrojové soubory do [revize použité při sestavení](releases.md#revize-zdrojových-souborů).
Pro konkrétní obrazovku, dotaz nebo překlad použijte
[členění zdrojů frontendu](architecture.md#organizace-zdrojů-agendy).

## Hostitelské aplikace

| Soubor                                                                      | Odpovědnost                                                                                                                                |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| [API main](../../../apps/api/server/main.py)                                | Skládá FastAPI aplikaci a registruje společné i modulové routery.                                                                          |
| [API database](../../../apps/api/server/database.py)                        | Propojuje migrace jádra s historickým převodem schématu.                                                                                   |
| [ModuleProvider](../../../apps/web/src/application/ModuleProvider.tsx)      | Načte frontendové moduly a skládá jejich stránky, navigaci a rozšíření do shellu.                                                          |
| [installed-modules](../../../apps/web/src/application/installed-modules.ts) | Zprostředkuje načtení samostatně dodaných frontendových modulů.                                                                            |
| [Konfigurace modulů](../../../apps/web/config/modules.ts)                   | Vyhledá lokální agendy pro Vite a Vitest podle manifestů a vstupů balíčků.                                                                 |
| [Předvykreslení aplikace](../../../apps/web/config/app-shell.ts)            | Přes Vite načte [náhled](../../../apps/web/config/shell-preview.ts) a před spuštěním aplikace vloží do HTML rozložení a nastavení vzhledu. |
| [Obnova při vývoji](../../../apps/web/config/refresh-workspace.ts)          | Sleduje manifesty agend a změny zdrojů sdíleného jádra.                                                                                    |
| [Velikost balíčků](../../../apps/web/config/chunk-budget.ts)                | Při produkčním sestavení kontroluje velikost každé části JavaScriptu.                                                                      |
| [Slovníky emoji](../../../apps/web/config/emoji-data.ts)                    | Ukládá opakovaná slova u sousedních variant úsporně a při načtení vrací původní strukturu CLDR.                                            |
| [Dokumentace](../../../apps/docs/astro.config.ts)                           | Sestaví web nápovědy ze zdrojů v `docs/content`.                                                                                           |

## Jádro a kontrakty

| Soubor                                                                 | Odpovědnost                                                                    |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [module-kit](../../../packages/module-kit/bod_module_kit/__init__.py)  | Ověřuje manifesty, vlastnictví tabulek a pořadí závislostí.                    |
| [Migrace](../../../packages/core-api/bod_core/migrations.py)           | Evidují vytvořená schémata a spouštějí změny pouze jejich vlastníka.           |
| [Veřejné webové SDK](../../../packages/core-web/src/index.ts)          | Definuje veřejný vstup do společných komponent a modulových kontraktů.         |
| [Překladový runtime](../../../packages/core-web/src/i18n/runtime.ts)   | Vlastní společnou instanci překladů a registraci slovníků agend.               |
| [Sestavení slovníků](../../../packages/core-web/src/i18n/catalog.ts)   | Skládá české a anglické texty oblastí a při vývoji hlídá duplicitní klíče.     |
| [Vizuální tokeny](../../../packages/core-web/src/ui/styles/tokens.css) | Jsou jediným zdrojem společných barev, typografie a dalších vizuálních hodnot. |

[Mapa komponent a stylů](./design-system.md) ukazuje, kde najít vykreslení, chování a vzhled prvku. Pořadí stylů určuje [vstupní stylopis webu](../../../packages/core-web/src/styles.css).

## Instalátor

Vstupní bod [`deploy/__main__.py`](../../../deploy/__main__.py) předá řízení
správci v `deploy/manager`. [Instalační skript](../../../deploy/install.sh)
vybere binárku pro architekturu a systémovou knihovnu serveru. Před nahrazením
stávajícího správce ověří kontrolní součet i verzi staženého souboru.

| Soubor                                                                 | Odpovědnost                                                                                       |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| [manager/arguments.py](../../../deploy/manager/arguments.py)           | Definuje příkazy, volby a nápovědu.                                                               |
| [manager/cli.py](../../../deploy/manager/cli.py)                       | Vybere obsluhu příkazu a převede chyby na návratové kódy a pokyny k obnově.                       |
| [manager/prompts.py](../../../deploy/manager/prompts.py)               | Při první instalaci se ptá na výběr agend, doménu a ukončení HTTPS.                               |
| [manager/deployment.py](../../../deploy/manager/deployment.py)         | `Deployment` vybere katalog pro konkrétní školu, připraví změnu a pod zámkem ji předá k aktivaci. |
| [manager/module_catalog.py](../../../deploy/manager/module_catalog.py) | Připraví výpis a detail agend pro terminál i JSON.                                                |
| [manager/self_update.py](../../../deploy/manager/self_update.py)       | Ověří kontrolní součet nové verze správce a po úspěšné aktualizaci nahradí původní program.       |
| [manager/operations.py](../../../deploy/manager/operations.py)         | Řeší stav a životní cyklus služeb, odebrání agend, odinstalaci a cache.                           |
| [manager/release.py](../../../deploy/manager/release.py)               | `Release` ověří katalog, dopočítá závislosti a zajistí obrazy pro online i offline nasazení.      |
| [manager/runtime.py](../../../deploy/manager/runtime.py)               | `RuntimeBuilder` rozbalí web, sestaví prostředí agend a ověří je v cílovém obrazu API.            |
| [manager/artifacts.py](../../../deploy/manager/artifacts.py)           | Předává ORAS stahování a export připnutých OCI artefaktů.                                         |
| [manager/installation.py](../../../deploy/manager/installation.py)     | Spravuje konfiguraci jedné školy, Compose, aktivaci, zálohu a obnovu.                             |
| [manager/backup.py](../../../deploy/manager/backup.py)                 | `Backup` uloží kontrolní součty po dokončení zápisu a ověří soubory i obsah archivů před obnovou. |
| [manager/restore.py](../../../deploy/manager/restore.py)               | `RestoreCandidate` obnoví databázi a média v odděleném projektu Compose před přepnutím provozu.   |
| [manager/files.py](../../../deploy/manager/files.py)                   | Čte konfiguraci a zapisuje ji přes dočasný soubor na stejném disku.                               |
| [manager/console.py](../../../deploy/manager/console.py)               | Odděluje průběh na chybovém výstupu, výsledný JSON a soukromou diagnostiku.                       |

## Jak správce přidá učebny

1. `manager/cli.py` předá příkaz `bod modules add rooms` metodě `Deployment.add_modules`.
2. Správce čte katalog instalované školy. K dosavadnímu výběru přidá učebny a přes `Release.selection` doplní požadovanou evidenci školy.
3. `manager/artifacts.py` stáhne chybějící balíčky přes ORAS.
4. `RuntimeBuilder.build` sestaví a ověří nový runtime vedle běžící instalace. Hotovou sestavu se stejným obsahem použije znovu.
5. Při změně sestavy `Installation.activate` zastaví zápisy a vytvoří zálohu. Po uložení kontrolních součtů zapíše cestu k záloze do `.pending-update` a přepne služby. Značka zůstane na disku, pokud se nová sestava nespustí.
6. API při startu provede migrace potřebných schémat. Web načte novou agendu.

Rozdělení podle vrstev vysvětluje [architektura](architecture.md).

## Jak vznikne instalační soubor

V [Dockerfile správce](../../../deploy/Dockerfile) připraví fáze `toolchain`
Python, PyInstaller a knihovnu pro práci s manifesty. Fáze `build` přibalí
katalog vydání, ORAS, licence a šablony. Fáze `verify` spustí správce
na čistém základu bez sítě. Z cíle `artifact` se do vydání kopírují pouze
výsledné soubory.

Samostatný cíl `exporter` poskytuje klienta Dockeru. CI do něj připojí
ověřenou binárku a výstupní adresář. Průchod popisuje
[nasazení při vydání](releases.md#jak-číst-výsledky-nasazení).
Pravidla popisu souborů a veřejných rozhraní jsou v [psaní dokumentace](documentation.md).
