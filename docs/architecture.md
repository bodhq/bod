# Architektura

bod je modulární monolit: jeden API proces, jedna databáze a samostatně
instalované agendy. Modul není další Docker služba. Web je statická React
aplikace obsluhovaná Caddy, agenda se načítá přes Module Federation.

## Vlastnictví

| Cesta | Odpovědnost |
| --- | --- |
| `apps/api/server` | Host FastAPI, registrace routerů a spuštění |
| `apps/api/server/compat` | Zmrazený převod databáze starších verzí |
| `apps/web/src/application` | Host webu, runtime registr, navigace a společný přehled |
| `packages/core-api/bod_core` | Identity, relace, přístupy, audit a databázová infrastruktura |
| `packages/core-web/src` | Veřejné SDK `@bod/core`, sdílené UI, účty a evidence |
| `packages/module-kit` | Metadata modulů, ověření vlastnictví a závislostí |
| `packages/api-client` | Generovaný kontrakt HTTP API |
| `modules/<agenda>/api` | Standardní Python balíček agendy |
| `modules/<agenda>/web` | Samostatně sestavovaný frontend agendy |
| `modules/<agenda>/module.json` | Identita, závislosti, oprávnění a vlastnictví tabulek |
| `deploy` | Compose, Caddy, instalátor a OCI transport |
| `scripts` | Sestavení, CI a vydávání |
| `tests` | Stávající kontroly API, webu, prohlížeče a provozu |

Jádro funguje bez školních modulů. Přihlášení, účet, oprávnění ani obecné
ovládací prvky nejsou doinstalovatelné agendy. `application` skládá moduly;
jádro ani moduly ji neimportují. Školní rok, skupiny a školní identity patří
škole. Doménový model je entita vlastněná agendou, nikoli instalační jednotka.

## Moduly

Backend se distribuuje jako wheel s entry pointem ve skupině `bod.modules`.
Jádro ho objeví přes `importlib.metadata.entry_points`, načte metadata a
v pořadí závislostí zaregistruje jeho modely a routery. Neinstalovaný modul
nepřidá endpointy, tabulky ani oprávnění. Převzetí tabulky jádra nebo duplicitní
vlastnictví se odmítne.

Frontend exportuje `FrontendModule` přes `entry.tsx`: obrazovky, navigaci,
evidence a případné příspěvky do pojmenovaných rozšíření. `public.ts` je
veřejná hranice pro jiné agendy; nepoužívají její interní cesty. Host načte
`mf-manifest.json` podle `/api/v1/system/plugins`. React, React DOM, Query a
`@bod/core` jsou sdílené singletony. Modul nepřibaluje vlastní kopii jádra.
Detail docházky dodává třídnice do rozšíření rozvrhu, rozvrh třídnici neimportuje.

Manifest je aplikační kontrakt bod, nikoli vlastní balíčkovací formát nebo
síťový protokol. Python packaging, Module Federation a OCI zajišťují příslušné
standardní části. Jedna agenda má API a web ve stejném adresáři, protože se
vydávají společně; jejich vnitřní struktury se nemusí zrcadlit.

Současné závislosti jsou `school → rooms → timetable → classbook`, ve směru
požadavků posledních agend na předchozí. Odvozují se z jejich skutečných API
a cizích klíčů. Jádro je nezávislé. Instalátor dopočítá závislosti z manifestů,
nevybírá předem sestavený profil systému.

## Distribuce a aktivace

API jádra je jeden kontejnerový obraz pro amd64/arm64. Frontend jádra a každá
agenda jsou samostatné OCI artefakty: statické soubory, u agendy také wheel a
manifest. `scripts/packages.py` sestavuje a publikuje tyto balíčky pomocí uv,
Vite a ORAS. `release.json` připíná jejich přesné digesty a kompatibilní verze.

Instalátor používá ORAS se zapnutou CAS cache. Online čte OCI registry,
offline stejné blob objekty v OCI image layoutu. Docker spravuje runtime
obrazy. Přidání agendy nestahuje znovu frontend ani API obraz jádra, pokud
jejich digesty zůstaly stejné. Nové externí runtime závislosti musí být
součástí kompatibilního vydání; instalace nestahuje náhodné verze z PyPI.

Každá aktivace má neměnný adresář `runtimes/<hash>` s Python rozšířeními,
webovými soubory a `modules.json`. Pip instaluje wheels do odděleného targetu,
`pip check` ověří deklarované závislosti proti jádru. API dostane tento target
přes `PYTHONPATH`. Nejde o přepis souborů v kontejneru.

Před aktualizací vzniká záloha databáze, médií, runtime souborů, konfigurace
a release locku. Změna mountu aktivuje připravenou instalaci. Neúspěšná migrace
neznamená automatický návrat na starý program proti změněnému schématu;
instalátor nabídne obnovu celé zálohy. Odebrání instalované agendy se odmítá,
aby se neztratila data a vazby.

## Databáze

Tabulka `bod_modules` eviduje revize jádra a agend. Vytvoření tabulek a migrace
běží pod transakčním zámkem. Agenda vlastní své `schema.py` a append-only
`migrations.UPGRADES`; jádro obecné pomocné funkce a `CORE_UPGRADES`.
`create_all` nemění existující tabulky. Novější databázová revize odmítne starší
aplikaci. Starý převod v `server.compat` se dál nerozšiřuje.

## Frontend

[Design system](design-system.md) a `packages/core-web/src/ui/styles/tokens.css`
jsou jediným zdrojem společného vzhledu. Primitiva nemají kontrakty konkrétních
agend. Modulové CSS skládá obsah a kreslí doménové vizualizace.

PostgreSQL je zdroj dat, TanStack Query drží serverovou cache, Zustand
přihlášení a preference. Formulářový stav zůstává u obrazovky. Změna účtu nebo
role ruší běžící dotazy a vyčistí cache; verze relace brání použití opožděné
odpovědi předchozího účtu. Síťová chyba nemaže posledního ověřeného uživatele.

Autoritativní HTTP kontrakt je `apps/api/schema/openapi.json`. Generovaný
`@bod/api-client` se ručně neupravuje. Prohlížeč volá `/api` na stejné doméně;
ve vývoji požadavky předává Vite, v produkci Caddy. Podstránky a výběry, které
mají přežít obnovení, patří do URL.

Podrobný postup: [vývoj](development.md), [nasazení](deployment.md),
[vydávání a CI](ci.md).
