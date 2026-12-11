---
title: Architektura
description: Jak spolupracují hostitelské aplikace, jádro a samostatně instalované agendy.
---

# Architektura

bod je modulární monolit: jedna API služba, jedna databáze a samostatně
instalované agendy. Modul není další Docker služba. Web je statická React
aplikace obsluhovaná Caddy, agenda se načítá přes Module Federation.

Generování rozvrhu používá OR-Tools CP-SAT v samostatném procesu. API
uchovává frontu a průběh v databázi; převzetí ověřeného návrhu je samostatná
operace s kontrolou revize. Analýza i generátor používají společná pravidla
rozvrhu. Podrobný postup, hranice kontrol a mapa implementace jsou v
[analytickém jádru rozvrhu](timetable-engine.md).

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

Při místním vývoji hostitel předkompiluje sdílený balíček `@bod/core`.
Změna jeho TypeScript zdrojů proto obnoví vývojový server i předkompilaci;
samotné HMR stylů nezaručuje načtení nových exportů nebo vlastností komponent.
Související změny souborů se slučují do jednoho obnovení. Produkční sestavení
ani běžící API tento vývojový mechanismus nepoužívají.

## Moduly

Backend se distribuuje jako wheel s entry pointem ve skupině `bod.modules`.
Jádro ho objeví přes `importlib.metadata.entry_points`, načte metadata a
v pořadí závislostí zaregistruje jeho modely a routery. Nikdy neinstalovaný modul
nepřidá endpointy, tabulky ani oprávnění. Odebraná agenda ponechává dříve
vytvořené tabulky a historii migrací; její endpointy a oprávnění nejsou aktivní. Převzetí tabulky jádra nebo duplicitní
vlastnictví se odmítne.

Frontend zveřejňuje tři federované vstupy: `./definition` z `module.ts`
obsahuje metadata, navigaci a povinnou komponentu `loading`; `./plugin`
z `entry.tsx` doplňuje obrazovky a providery; `./public` z `public.ts`
poskytuje API ostatním agendám. Načítací komponenta sdílí rozložení se skutečnou
obrazovkou a nevyžaduje veřejné API závislých agend. Host načte definice před
inicializací pluginů, takže může zachovat navigaci i obsahový rám při čekání.

Frontend exportuje `FrontendModule` přes `entry.tsx`: obrazovky, navigaci,
evidence a případné příspěvky do pojmenovaných rozšíření. `public.ts` je
veřejná hranice pro jiné agendy; nepoužívají její interní cesty. Host načte
`mf-manifest.json` podle `/api/v1/system/plugins`. React, React DOM, Query a
`@bod/core` jsou sdílené singletony. Modul nepřibaluje vlastní kopii jádra.
Detail docházky dodává třídnice do rozšíření rozvrhu, rozvrh třídnici neimportuje.

Společný přehled načítá veřejná API potřebných agend přes asynchronní
`loadRemote` a předá je vlastnímu typovanému provideru. Vykreslí se až po
dokončení načítání; samotné stažení komponenty nezaručuje připravenost
sdílených exportů. Instalace bez těchto agend používá obecný přehled dostupných
modulů. Chybu vykreslení obsahu zachytává hranice uvnitř shellu, aby zůstala
dostupná navigace do ostatních částí aplikace.

Host přednačítá soubory registrovaných agend souběžně přes
[`preloadRemote`](https://module-federation.io/guide/runtime/runtime-api#preloadremote).
Samotná inicializace dodržuje pořadí závislostí z katalogu API už při načítání
definic. Veřejné API každé agendy se dokončí před její definicí a před dalším
modulem; teprve poté se inicializují pluginy. Definice se hostu zpřístupňují
průběžně. I lehký vstup může po sestavení sdílet chunk s konzumentem API,
takže souběžná inicializace definic by tuto hranici obešla.
Samotná registrace sdíleného exportu nezaručuje připravenost jeho hodnot;
souběžná inicializace závislých agend může jinak skončit neúplným namespace.

Manifest je aplikační kontrakt bod, nikoli vlastní balíčkovací formát nebo
síťový protokol. Python packaging, Module Federation a OCI zajišťují příslušné
standardní části. Jedna agenda má API a web ve stejném adresáři, protože se
vydávají společně; jejich vnitřní struktury se nemusí zrcadlit.

Základní výukové agendy tvoří řetězec `school → rooms → timetable → classbook`,
ve směru požadavků posledních agend na předchozí. Komunikace, hodnocení,
úkoly, kalendář a formuláře vyžadují pouze školu; rezervace navíc učebny.
Závislosti vycházejí ze skutečných API a cizích klíčů. Jádro je nezávislé.
Instalátor dopočítá závislosti z manifestů, nevybírá předem sestavený profil systému.

## Organizace zdrojů agendy

Frontend každé agendy má zdroje v `web/src`. Sestavení určuje zdrojovou složku
z veřejného exportu `exports["."]` v `web/package.json`; stejné pravidlo
používají vývojové aliasy. Cesty k jednotlivým agendám se neudržují zvlášť.

Příklad členění rozvrhu:

```text
web/src/
  entry.tsx, module.ts, public.ts
  workspace/
  schedule/
  preparation/
    calendar/, cycles/, bells/, blocks/, teaching-loads/
  planning/
    editor/, generation/, analysis/, preferences/, versions/
  substitution/
  exports/
  grid/
  i18n/
```

Oblast vlastní své obrazovky v `views`, datové hooks, API adaptér a překlady.
Pomocné komponenty se oddělují do `components` při větším počtu; malá oblast
nepotřebuje prázdné podsložky ani reexport v každé složce. `workspace` skládá
navigaci a registraci agendy. `grid` vlastní doménové vykreslení rozvrhu;
obecné ovládací prvky zůstávají v jádře. `i18n` registruje slovníky oblastí
a drží společné texty. Ostatní agendy smějí importovat jen veřejný vstup.

Škola odděluje `classes`, `families`, `years`, `groups`, `student-import`
a `qualifications`. Třídnice odděluje `journal`, `attendance` a `excuses`.
Prostory oddělují `inventory`, `floor-plans` a `transfers`. API adaptéry
patří do příslušné oblasti; `workspace` pouze skládá agendu a její navigaci.
Adresáře frontendových a backendových částí nemusí mít shodnou hierarchii.


Analytická část API rozvrhu má vlastní balíčky:

```text
api/bod_timetable/
  generation/
    router.py, schemas.py, service.py
    process.py, solver.py, model.py, objective.py, resource_slots.py
  analysis/
    router.py, schemas.py, service.py
```

`router.py` zajišťuje HTTP rozhraní, `schemas.py` vstupy a výstupy a
`service.py` vlastní postup operace. Generování navíc odděluje dohled nad
pracovním procesem, CP-SAT solver, model omezení a optimalizační cíle.
Pravidelná výuka sdílí obsazenost slotů pro hodnocení oken a změn učeben.
Identické kalendářní vzory se kompilují jednou s násobností skóre; výjimky
zůstávají součástí konkrétních vstupů. Pro výuku mimo zvonění se používá
obecný časový model. Agregace tedy nesmí měnit význam pravidel ani období.
Manifest registruje routery jako `generation.router` a `analysis.router`;
životní cyklus pracovníka přes `generation.service`. Pracovní proces se spouští
metodou `spawn`, a proto musí být jeho vstup importovatelný z nainstalovaného
balíčku. Sdílené doménové služby, evidence a ostatní části API zůstávají
mimo tyto analytické balíčky. Přesun zdrojů nemění HTTP kontrakt.

## Distribuce a aktivace

API jádra je jeden kontejnerový obraz pro amd64/arm64. Frontend jádra a každá
agenda jsou samostatné OCI artefakty: statické soubory, u agendy také wheel a
manifest. `scripts/packages.py` sestavuje a publikuje tyto balíčky pomocí uv,
Vite a ORAS. `release.json` připíná jejich přesné digesty a kompatibilní verze.

Instalátor používá ORAS se zapnutou CAS cache. Online čte OCI registry,
offline stejné blob objekty v OCI image layoutu. Docker spravuje runtime
obrazy. Přidání agendy nestahuje znovu frontend ani API obraz jádra, pokud
jejich digesty zůstaly stejné. Agenda přibaluje své externí Python závislosti jako wheels ze společného locku;
knihovny již dodané jádrem se nepřibalují. Instalace nevyžaduje PyPI ani překlad
na školním serveru. Konflikt závislostí odmítne ještě před aktivací.

Každá aktivace má neměnný adresář `runtimes/<hash>` s Python rozšířeními,
webovými soubory a `modules.json`. Pip instaluje wheels do odděleného targetu,
`pip check` ověří deklarované závislosti proti jádru. API dostane tento target
přes `PYTHONPATH`. Nejde o přepis souborů v kontejneru.

Před aktualizací vzniká záloha databáze, médií, runtime souborů, konfigurace
a release locku. Změna mountu aktivuje připravenou instalaci. Neúspěšná migrace
neznamená automatický návrat na starý program proti změněnému schématu;
instalátor nabídne obnovu celé zálohy. Příkaz `modules remove` připraví novou sestavu bez agendy a před přepnutím
vytvoří zálohu. Závislé agendy je nutné odebrat také; `--cascade` je zahrne
automaticky. Školní záznamy zůstávají zachované pro opětovné přidání agendy.

## Databáze

Tabulka `bod_modules` eviduje revize již vytvořených schémat jádra a agend,
včetně neaktivních. Aktuální výběr agend určuje runtime manifest. Vytvoření tabulek a migrace
běží pod transakčním zámkem. Agenda vlastní své `schema.py` a append-only
`migrations.UPGRADES`; jádro obecné pomocné funkce a `CORE_UPGRADES`.
`create_all` nemění existující tabulky. Novější databázová revize odmítne starší
aplikaci. Starý převod v `server.compat` se dál nerozšiřuje.
Agenda bez vlastních `migrations.UPGRADES` nemá dodatečné migrace; nikdy
nepřebírá `CORE_UPGRADES` ani revizi změn jádra.

## Frontend

[Design system](design-system.md) a `packages/core-web/src/ui/styles/tokens.css`
jsou jediným zdrojem společného vzhledu. Primitiva nemají kontrakty konkrétních
agend. Modulové CSS skládá obsah a kreslí doménové vizualizace.
`CommandForm` a `CommandDialog` patří do `core/records/components`: skládají
UI primitiva s validací a ochranou neuložených změn při navigaci. Samotná
vrstva `core/ui` zůstává nezávislá na routování a aplikačních hookách.

PostgreSQL je zdroj dat, TanStack Query drží serverovou cache, Zustand
přihlášení a preference. Formulářový stav zůstává u obrazovky. Změna účtu nebo
role ruší běžící dotazy a vyčistí cache; verze relace brání použití opožděné
odpovědi předchozího účtu. Síťová chyba nemaže posledního ověřeného uživatele.

Autoritativní HTTP kontrakt je `apps/api/schema/openapi.json`. Generovaný
`@bod/api-client` se ručně neupravuje. Prohlížeč volá `/api` na stejné doméně;
ve vývoji požadavky předává Vite, v produkci Caddy. Podstránky a výběry, které
mají přežít obnovení, patří do URL.

Menší agendy oddělují typovaný adaptér v `api.ts` od obrazovek v `views`.
Příkazové vstupy používají typy generovaného klienta. Sdílený `useDomainCommand`
drží `command_id` při opakování stejného požadavku po nejisté odpovědi;
změněný obsah dostane nový identifikátor. Po úspěchu zneplatní cache agendy.
Upravující příkazy předávají serverovou revizi, aby nepřepsaly souběžnou změnu.
`usePagedCollection` zachovává stránkování serveru a předává zrušení dotazu.

`RecordPicker` nabízí pouze evidence dostupné podle jejich registrovaných
oprávnění. Nemění oprávnění kvůli pohodlnějšímu výběru. Přílohy vlastní
infrastruktura `core/media`; agenda předává typ, identitu zdrojového záznamu
a povolení k úpravě. Seznam souborů se načítá až po otevření, nikoli zvlášť
pro každou zprávu v konverzaci. Přístup k souborům vždy znovu ověřuje API.

### Lokalizace

Lokalizační pravidla v `biome.json` pokrývají frontend jádra, kompozici aplikace
a frontend všech školních agend. Běžný `pnpm lint` odmítá textové JSX literály,
přímé texty v pojmenovaných UI a přístupnostních atributech i textové popisky
v konfiguraci akcí. Vestavěné `noJsxLiterals` doplňuje pravidlo `scripts/lint/localized-ui.grit`; další linter není potřeba.
Nové obrazovky v těchto adresářích podléhají stejnému pravidlu automaticky.
Slovníky patří do jmenné oblasti vlastníka, nikoli do výjimek linteru.
Kontrola nenahrazuje revizi nepřímých textů z funkcí,
API nebo dosud nemigrovaných částí; neověřuje úplnost překladu celého produktu.
Změna pravidla spouští webové CI bez sestavování nezměněných balíčků.

`@bod/core` poskytuje jednu instanci i18next a React hook `useTranslation`.
Core vlastní jmennou oblast `core`; agenda dodává své slovníky přes
`registerTranslations` a rozšíří typovaný `TranslationCatalogs`. Samostatný
modul čerpá runtime z již sdíleného SDK a nepřibaluje vlastní instanci překladů.
Navigační metadata mohou obsahovat `titleKey`/`personalTitleKey`; názvy se
vyhodnocují při vykreslení, nikoli při importu modulu.

Metadata evidence mohou místo statického popisku předat do `field` typovaný
`MessageReference`. Popisek se přeloží až při čtení `label`, takže změna
jazyka nevyžaduje novou registraci evidence a audit používá stejný název jako
detail záznamu. Názvy a popisy definic evidencí používají stejné pozdní
vyhodnocení přes
gettery; `defineResource` zachovává jejich deskriptory. Stávající řetězcové
popisky zůstávají podporované.

Čistý překladový runtime nezná účty, API ani úložiště preferencí. Mohou jej
používat také UI primitiva. `LanguageProvider` samostatně synchronizuje jazyk
účtu a atributy dokumentu; přihlašovací stránka uchovává vlastní lokální volbu.
Pole `users.locale` migruje jádro a uživatel ho mění přes profilové API.
Změna jazyka nemění identitu relace, nečistí serverovou cache a neznovuvytváří
rozepsané formuláře. Odpověď jiného profilového požadavku nesmí přepsat mezitím
uloženou volbu jazyka.

Přihlášení, shell, nastavení účtu, ovládání správy přístupů a navigace evidence
školy podporují češtinu a angličtinu. Slovníky účtu a přístupů vlastní příslušné
části core; sdílené formuláře a stránkování používají společné texty. Datum a čas
se formátují podle jazyka rozhraní se zachováním školního časového pásma.
Uživatelské názvy účtů a rolí se nepřekládají. Doménové obrazovky a popisy
oprávnění ostatních agend používají texty dodané jejich vlastníkem.
Známé obecné chyby API se zobrazují podle kódu; konkrétní doménové vysvětlení
vrácené serverem zůstává zachované.

Podrobný postup: [vývoj](setup.md), [nasazení](../operations/deployment.md),
[vydávání a CI](releases.md).

## Názvy a hranice balíčků

| Oblast | Konvence |
| --- | --- |
| Python importy a soubory | `snake_case`, například `bod_timetable`, `serve_modules.py` |
| Distribuce Pythonu a složky balíčků | Pomlčky, například `bod-api`, `bod-core`, `packages/core-api` |
| React komponenty a jejich soubory | `PascalCase`, například `ModuleProvider.tsx` |
| React hooks | `useCamelCase`, například `usePersonalDay.ts` |
| Ostatní TypeScript soubory | `kebab-case`, například `installed-modules.ts` |
| npm balíčky | Scope `@bod`, například `@bod/core`, `@bod/timetable` |
| Identifikátory agend | Malá písmena a případně podtržítka; shodné s manifestem a entry pointem |

Konvence se liší podle ekosystému; název distribuce není Python import.
Názvy SQL tabulek a veřejné HTTP kontrakty se při úklidu souborů nemění.
Python nástroje importující jinou část repozitáře spouštěj jako moduly,
například `scripts/run uv run --all-packages python -m scripts.packages build school`.

Jádro nesmí importovat `server` ani školní agendy. Historický převod databáze
předává host přes callback do migračního postupu jádra. `server/database.py`
komponuje konkrétní aplikaci; `bod_core/database.py` vlastní obecné spojení.

Produkční pomocné obrazy mají digesty v `deploy/images.py`. Vydání je zachytí
v `release.json`; online i offline instalace používá stejné obrazy. Jejich
aktualizace je součástí review vydání. Offline export jim přiřadí lokální tagy,
protože `docker save/load` nezachovává registry RepoDigests.

Závislé agendy mohou přispět synchronními validačními hooky v `api.hooks` svého
manifestu. Například rozvrh ověřuje zveřejněnou výuku po změně členství nebo
místnosti. Škola a učebny znají pouze vlastní pojmenovaný hook a společný
kontrakt jádra; neimportují rozvrh. Callback běží se stejným repository ve
stávající transakci a jeho chyba vrátí celou změnu zpět. Nejde o asynchronní
události ani další službu.

Modulové OCI artefakty mají standardní index pro `linux/amd64` a `linux/arm64`.
CI připraví wheelhouse v odpovídajícím Python/Debian prostředí, pouze z binárních
wheels a s ověřením hashů exportovaných z `uv.lock`. `requirements.txt` v balíčku
zachycuje externí závislosti. ORAS vybírá platformu a sdílené blob objekty znovu
používá. Offline export připne přímo vybraný platformní manifest, aby nemusel
přenášet knihovny pro jinou architekturu.
