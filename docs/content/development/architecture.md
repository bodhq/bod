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

| Cesta                          | Odpovědnost                                                   |
| ------------------------------ | ------------------------------------------------------------- |
| `apps/api/server`              | Host FastAPI, registrace routerů a spuštění                   |
| `apps/api/server/compat`       | Zmrazený převod databáze starších verzí                       |
| `apps/docs`                    | Host dokumentace v Astro, obsah stránek je v `docs/content`   |
| `apps/web/src/application`     | Host webu, runtime registr, navigace a společný přehled       |
| `packages/core-api/bod_core`   | Identity, relace, přístupy, audit a databázová infrastruktura |
| `packages/core-web/src`        | Veřejné SDK `@bod/core`, sdílené UI, účty a evidence          |
| `packages/module-kit`          | Metadata modulů, ověření vlastnictví a závislostí             |
| `packages/api-client`          | Generovaný kontrakt HTTP API                                  |
| `modules/<agenda>/api`         | Standardní Python balíček agendy                              |
| `modules/<agenda>/web`         | Samostatně sestavovaný frontend agendy                        |
| `modules/<agenda>/module.json` | Identita, závislosti, oprávnění a vlastnictví tabulek         |
| `deploy`                       | Compose, Caddy, instalátor a OCI transport                    |
| `scripts`                      | Vstupní příkazy pro vývoj, sestavení, kontroly a CI           |
| `scripts/quality`              | Spouštění kontrol, zpracování výsledků a limity pokrytí       |
| `scripts/lint`                 | Statická pravidla pro zdroje, styly a strukturu               |
| `scripts/release`              | Balíčky, obrazy, instalátory a katalog vydání                 |
| `scripts/playground`           | Ukázková škola, účty a scénáře nad syntetickými daty          |
| `scripts/school_calendar`      | Kontrola školního kalendáře, zdroje a závislosti čtečky PDF   |
| `tests`                        | Stávající kontroly API, webu, prohlížeče a provozu            |

Nový příkaz zapojte přes existující vstup v `scripts`. Implementaci uložte
podle účelu do příslušného podadresáře. V `scripts/ci.py` zkontrolujte,
které úlohy používají nový soubor, a jejich výběr ověřte v
`tests/tooling/test_ci.py`. Rozdělení scénářů a testovacích dat popisuje
[testování](testing.md).

Jádro funguje bez školních modulů. Přihlášení, účet, oprávnění ani obecné
ovládací prvky nejsou doinstalovatelné agendy. `application` skládá moduly;
jádro ani moduly ji neimportují. Školní rok, skupiny a školní identity patří
škole. Doménový model je entita vlastněná agendou, nikoli instalační jednotka.

Po přihlášení drží `ModuleProvider` katalog nainstalovaných agend, jejich
rozšíření a jeden `AppShell`. Pro navigaci filtruje agendy přes `canAccess`
a aktivní roli. Stejná sada cílů je dostupná v rychlé navigaci.

Volitelná funkce `navigation.sections(can, role)` vrací dostupné cíle agendy.
Každý cíl má přeložený `title`, parametry `query` a případně skupinu `group`
a ikonu `icon`. Cestu skládá jádro z `navigation.href` a parametrů. Sdílej
výběr sekcí s navigací obrazovky. Při otevření palety nenačítej záznamy školy.
Akce závislé na stavu otevřené stránky registruj přes `usePageCommands`.

V souboru `entry.tsx` předej funkci `modulePage` definici agendy a dynamický
import její obrazovky. Cesta se čte z `navigation.href`. Katalog, rozšíření
a veřejné rozhraní jsou dostupné už při registraci. Při prvním otevření
zobrazení se stáhne jeho kód a uživatel zatím vidí náhled z `definition.loading`.
Oprávnění vyhodnocuje hostitel a přístup k datům kontroluje server.

`PageBoundary` při změně cesty obnoví chybový stav. Poskytovatelé dat
a navigace zůstávají připojení. Klíč dokumentu patří do `ModuleLayout`,
aby změna filtru nezahodila stav celé aplikace.

Při místním vývoji hostitel předkompiluje sdílený balíček `@bod/core`.
Změna jeho TypeScript zdrojů proto obnoví vývojový server i předkompilaci;
samotné HMR stylů nezaručuje načtení nových exportů nebo vlastností komponent.
Související změny souborů se slučují do jednoho obnovení. Produkční sestavení
ani běžící API tento vývojový mechanismus nepoužívají.
Vývojové sestavení agend v režimu `development` zachovává starší chunky,
aby přestavení nezneplatnilo importy otevřených stránek. Produkční sestavení
výstup čistí. Opakování po chybě načtení modulů obnoví celou stránku,
protože prohlížeč i federovaný runtime mohou uchovávat neúspěšný import.

## Moduly

[Komunitní moduly](modules.md#komunitní-moduly) sdílejí s agendami bodu
manifest a pravidla závislostí. Registr návrhů vydání, katalog instalačních
balíčků a seznam agend právě běžících ve škole mají různé účely. Samotné
zařazení do registru ve škole žádný modul neaktivuje.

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
Úkoly poskytují veřejný typ `AttemptGradingProps` a místo rozšíření
`assignments.attempt-grading`. Hodnocení dodá jeho komponentu; úkoly
neimportují implementaci hodnocení. Vývojová závislost hodnocení na veřejném
typu úkolů se při sestavení odstraní a nevynucuje instalaci této agendy.
Bez příspěvku zůstává čtení pokusů samostatné.

Klíče `extensions` a jejich typy určuje rozhraní `ModuleExtensions`
v `@bod/core`. Kontrakty konkrétní agendy doplňte v jejím `public.ts`.
Volání `useExtension("assignments.attempt-grading")` odvodí typ z klíče.
Vstup poskytovatele uvádí `extensionVersion: 1`. Hostitel kvůli starším
balíčkům čte i chybějící číslo jako verzi 1. Při jiné verzi vynechá
příspěvky agendy a zapíše `unsupported_extension_version`.

Pro každý jednohodnotový klíč v `extensions` registrujte jediného poskytovatele
v [seznamu hostitele](../../../apps/web/src/application/module-extensions.ts).
Hostitel kontroluje klíč, identifikátor poskytovatele a tvar hodnoty.
U funkcí ověřuje volatelnost, typy argumentů kontroluje TypeScript při vývoji.
Pokud dvě agendy nabídnou stejný klíč, hostitel ho vynechá a do konzole
prohlížeče
zapíše `duplicate_module_extension` s klíčem a seznamem agend. Ostatní
rozšíření zůstanou dostupná. Při čtení přes `useExtension` počítejte
s hodnotou `undefined` a zachovejte základní postup bez rozšíření.

U `access.audit-titles` hostitel spojí slovníky všech agend. Kód události
musí začínat identifikátorem agendy a tečkou. Pro překlad použijte stejný
identifikátor v poli `namespace`. Kontexty, výchozí
role a názvy rolí přebírá hostitel z katalogu API. Vlastní překlad vestavěné
role může agenda připojit v `ModuleDefinition.roleLabels` jako odkaz na klíč
svého slovníku. Hostitel spojí příspěvky podle kódu role. Další agenda, která
jen doplňuje oprávnění, tím překlad nepřepíše. V profilu i nabídce účtu
vyhodnocuje `useRoleLabel` překlad při vykreslení. Pro roli bez překladu
ponechá název z katalogu, případně kód, pokud účet zná jen ten.
Skupiny oprávnění
a zobrazení oznámení sestavuje při vykreslení podle dostupných agend.

Pro vysvětlení dopadu oprávnění v editoru rolí použijte
`ModuleDefinition.permissionNotes`. Klíč odpovídá kódu oprávnění z API,
`message` odkazuje na překlad ve slovníku dané agendy. Volitelné `unless`
skryje vysvětlení, pokud je v roli vybrané i druhé uvedené oprávnění.
Hostitel zpřístupní poznámky přes `access.permission-notes`. Editor zachová
ruční výběr správce. Přístup k jednotlivým operacím vždy vyhodnocuje server.

Společný přehled načítá veřejná API potřebných agend přes asynchronní
`loadRemote` a předá je vlastnímu typovanému provideru. Vykreslí se až po
dokončení načítání; samotné stažení komponenty nezaručuje připravenost
sdílených exportů. Instalace bez těchto agend používá obecný přehled dostupných
modulů. Chybu vykreslení obsahu zachytává hranice uvnitř shellu, aby zůstala
dostupná navigace do ostatních částí aplikace.

Host přednačítá soubory registrovaných agend souběžně přes
[`preloadRemote`](https://module-federation.io/guide/runtime/runtime-api#preloadremote).
Odkazy na skripty a styly přednačítá se stejným nastavením
`crossorigin="anonymous"`, jaké používá Vite při importu. Při odlišném
režimu může prohlížeč pro stejný soubor odeslat další požadavek.

Samotná inicializace dodržuje pořadí závislostí z katalogu API už při načítání
definic. Veřejné API každé agendy se dokončí před její definicí a před dalším
modulem; teprve poté se inicializují pluginy. Definice se hostu zpřístupňují
průběžně. I lehký vstup může po sestavení sdílet chunk s konzumentem API,
takže souběžná inicializace definic by tuto hranici obešla.
Samotná registrace sdíleného exportu nezaručuje připravenost jeho hodnot;
souběžná inicializace závislých agend může jinak skončit neúplným namespace.

Hostitel na výsledek přednačtení nečeká. Na každý vstup (`public`,
`definition`, `plugin`) čeká nejvýše osm sekund. Při chybě nebo překročení
limitu vynechá danou agendu a agendy, které ji podle `requires` potřebují.
Pořadí z katalogu kontroluje při načítání veřejných API i při spouštění
pluginů. Přehled obdrží pouze API úspěšně spuštěných agend. Když definice
chybí, hostitel rozpozná přímý odkaz podle cesty `/app/<id>`.

Před registrací hostitel ověří identifikátor agendy, navigaci a strukturu
záznamů a stránek. Vstupy `definition` a `plugin` musí uvádět stejnou hlavní
cestu. Při selhání uchová hostitel pro knihovnu fázi načítání a případně
identifikátor chybějící závislosti.

Na adrese nedostupné agendy se zobrazí možnost opakovat načtení.
Pokud chybí povinná závislost, stránka uvede její název. Opakování obnoví
celý web a znovu načte katalog. Chyba samotného katalogu nebo nesoulad
verze jádra se nadále řeší pro celou aplikaci.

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

Stejné členění používejte v jádře (`packages/core-web/src`), v hostitelské
aplikaci (`apps/web/src/application`) i v agendách (`modules/<agenda>/web/src`).
Začněte u oblasti, které se změna týká. Například generátor rozvrhu má vlastní
obrazovky, komponenty a datovou vrstvu v `planning/generation`.

```text
modules/timetable/web/src/
  entry.tsx
  module.ts
  public.ts
  styles.css
  workspace/views/
    TimetableView.tsx
    TimetableLoadingView.tsx
  planning/generation/
    views/
    components/
    hooks/useGeneration.ts
    api.ts
    status.ts
  i18n/
    index.ts
    workspace.ts
    planning/generation.ts
```

Agendy mají čtyři soubory v kořeni zdrojů. `module.ts` definuje navigaci,
oprávnění a načítací obrazovku a importuje `./i18n`. `entry.tsx` propojí
definici se stránkami, rozšířeními a styly z `styles.css`. Ostatní agendy smějí
používat pouze rozhraní z `public.ts`. Vstupní obrazovky jsou ve `workspace/views`.

| Co hledáte                                | Kde hledat v příslušné oblasti                                   |
| ----------------------------------------- | ---------------------------------------------------------------- |
| Obrazovku nebo krok průvodce              | `views/`                                                         |
| Část obrazovky, kterou vlastní oblast     | `components/`                                                    |
| Stav a chování obrazovky                  | `hooks/useName.ts`                                               |
| Volání API a související datové hooky     | `api.ts`, u větších oblastí také `<topic>-api.ts`                |
| Sdílené dotazy a klíče pro TanStack Query | `queries.ts`                                                     |
| Výpočty a modely                          | Pojmenované soubory vedle `api.ts`, například `status.ts`        |
| Texty rozhraní                            | `i18n/<area>.ts` nebo `i18n/<area>/<topic>.ts` od kořene balíčku |

Názvy v kódu pište anglicky. Pro soubory komponent používejte `PascalCase.tsx`,
pro hooky `useName.ts`, pro ostatní soubory a složky `kebab-case`.
Vytvářejte pouze složky s obsahem. Obecné ovládací prvky patří do
`packages/core-web/src/ui`. Doménové vykreslení, například mřížka rozvrhu,
zůstává v příslušné agendě. Backend může svou oblast členit jinak.

## Jak najít kód backendu

Host v `apps/api/server/api/router.py` skládá HTTP rozhraní jádra a instalovaných
agend. V jádře hledejte oblast v `packages/core-api/bod_core/<oblast>/`. Školní
agendu najdete v `modules/<agenda>/api/bod_<agenda>/`. Stejné členění platí
i uvnitř větších oblastí, například v `bod_school/registry/`.

| Co hledáte                                       | Kde začít                                                               |
| ------------------------------------------------ | ----------------------------------------------------------------------- |
| Hlavní HTTP operace oblasti                      | `router.py`                                                             |
| Vstupy, výstupy a validaci hlavních operací      | `schemas.py`                                                            |
| Sdílené postupy a pravidla oblasti               | `service.py`                                                            |
| Konkrétní doplňkovou funkci                      | `routes/<téma>.py` pro HTTP, `<téma>.py` pro související typy a postupy |
| Tabulky, vazby a omezení                         | `models.py`                                                             |
| Dodatečná databázová omezení při inicializaci    | `database_schema.py`                                                    |
| Sdílené dotazy a zápis do databáze               | `repository.py`, pokud má oblast vlastní datovou vrstvu                 |
| Změny databáze                                   | `migrations.py` a pořadí v `UPGRADES`                                   |
| Registraci cest, vazby mezi agendami a oprávnění | `module.json` v kořeni agendy                                           |
| Oznámení agendy                                  | `notifications.py`, pokud je agenda poskytuje                           |

Příklad pro členství v týmu začíná v `bod_communication/routes/teams.py`.
Pravidla členství jsou v `bod_communication/teams.py` a tabulky v
`bod_communication/models.py`. V jádře stejným způsobem navazují
`bod_core/people/routes/accounts.py` a `bod_core/people/accounts.py`.
Soubory vytvářejte podle skutečné odpovědnosti. Společné vstupy příkazů
`IdempotentCommand` a `RevisionCommand` najdete v `bod_core.operations.schemas`.
Typy závislostí FastAPI jako `SessionDep` a `CurrentContextDep` patří do
HTTP vrstvy. Pomocné funkce přijímají přímo `Session` a `AccessContext`.

Starší importy `bod_core.access.services`, `bod_core.domain.services`,
`bod_core.users.avatar_service` a `bod_timetable.services` zůstávají dostupné
kvůli kompatibilitě. Nový kód používá `service.py`. Kontroly kolizí a publikace
rozvrhu jsou v `bod_timetable.validation`.

Běžné HTTP operace používají `domain_router` z `bod_core.domain.router`.
Ten nastavuje ochranu zápisů, zákaz ukládání odpovědi do mezipaměti a společné
chybové odpovědi. Specifické požadavky na autentizaci, streamy a soubory
naleznete u příslušného HTTP rozhraní. Sdílené postupy importujte z vlastní
oblasti přímo, aby jejich načtení nezáviselo na registraci HTTP cest.

### Analýza a generování rozvrhu

Analytická část API rozvrhu má vlastní balíčky.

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
běží pod transakčním zámkem. Agenda podle potřeby definuje vlastní
`database_schema.py` a přidává kroky na konec `migrations.UPGRADES`.
Jádro poskytuje obecné funkce v `bod_core.database_schema` a vlastní `CORE_UPGRADES`.
`create_all` nemění existující tabulky. Novější databázová revize odmítne starší
aplikaci. Starý převod v `server.compat` se dál nerozšiřuje.
Agenda bez vlastních `migrations.UPGRADES` nemá dodatečné migrace; nikdy
nepřebírá `CORE_UPGRADES` ani revizi změn jádra.

## Frontend

[Sdílené rozhraní](design-system.md) a `packages/core-web/src/ui/styles/tokens.css`
jsou jediným zdrojem společného vzhledu. Primitiva nemají kontrakty konkrétních
agend. Modulové CSS skládá obsah a kreslí doménové vizualizace.
`CommandForm` a `CommandDialog` patří do `core/records/components`: skládají
UI primitiva s validací a ochranou neuložených změn při navigaci. Samotná
vrstva `core/ui` zůstává nezávislá na routování a aplikačních hookách.

Hostitel používá `createBrowserRouter` a jeden `HistoryGuard` uvnitř
`AppProviders`. Editor mimo `CommandForm` hlásí rozpracované změny přes
`useUnsavedChanges(dirty)`. Háček chrání odchod odkazem, historií prohlížeče
a při opuštění dokumentu. Pro vlastní tlačítka měnící obsah použijte
`useFormNavigation` nebo `useDiscardGuard`.

Pokud změna konkrétního parametru adresy zachová editor i jeho obsah,
předejte například `{ preserveQuery: ["schoolYear"] }`. Volbu
`{ preserveQuery: true }` použijte pouze tehdy, když návrhy přežijí
všechny změny parametrů na stejné cestě. Při změně cesty se ochrana
uplatní i v takovém případě.

PostgreSQL je zdroj dat, TanStack Query drží serverovou cache, Zustand
přihlášení a preference. Formulářový stav zůstává u obrazovky. Změna účtu nebo
role ruší běžící dotazy a vyčistí cache; verze relace brání použití opožděné
odpovědi předchozího účtu. Síťová chyba nemaže posledního ověřeného uživatele.

Autoritativní HTTP kontrakt je `apps/api/schema/openapi.json`. Generovaný
`@bod/api-client` se ručně neupravuje. Prohlížeč volá `/api` na stejné doméně;
ve vývoji požadavky předává Vite, v produkci Caddy. Podstránky a výběry, které
mají přežít obnovení, patří do URL.

Operacím SDK předávejte `client: apiClient` z jádra. Pro dynamické cesty
evidence používejte `request`. Data pro obrazovky načítejte přes TanStack
Query, předávejte `signal` až do klienta a při stránkování i do `collectPages`.
Stejný výběr na serveru sdílí jeden klíč. Místní filtr nebo výřez patří do
`select`. Zápisy přes `useMutation` nebo `useDomainCommand` obnoví dotčené
klíče jednou. Po invalidaci už nespouštějte další `refetch`.

Proud událostí chatu používá `EventSource`. Adresu sestavuje klient
a předchozí změny načítá TanStack Query podle kurzoru relace. Přímý
`fetch` je v aplikaci vyhrazený pro transport klienta a statické soubory
vložené do tisku.

Menší agendy oddělují typovaný adaptér v `api.ts` od obrazovek v `views`.
Příkazové vstupy používají typy generovaného klienta. Sdílený `useDomainCommand`
drží `command_id` při opakování stejného požadavku po nejisté odpovědi.
Změněný obsah dostane nový identifikátor. Po úspěchu zneplatní cache agendy.
Upravující příkazy předávají serverovou revizi, aby nepřepsaly souběžnou změnu.

Pro operace SDK předejte do `mutateAsync` klíč `key` s názvem operace
a všemi parametry cesty, tělo `body` bez identifikátoru příkazu a funkci
`execute`. Jádro při opakování porovná klíč i tělo. Funkce `execute` dostane
identifikátor příkazu, přidá ho do odesílaného těla jako `command_id`
a vyhodnotí odpověď přes `apiData`. Příklad je v `useFormActions`
v souboru `modules/forms/web/src/library/api.ts`.
Limity polí a výchozí hodnoty čtěte z generovaných schémat a z definice
konkrétní otázky. Pokud je kontrakt neposkytuje, zpracujte odmítnutí
serverem u pole určeného v `context.field_id` nebo `context.path`.

Pro průběžné načítání seznamu použijte `useCollectionSeries` pro běžné
požadavky GET, `usePagedRows` pro dotazy vracející pole nebo `usePageSeries`
pro odpovědi se souhrny a počty. Každá dávka má v klíči dotazu vlastní
`offset`. Do klíče zahrňte také filtry, řazení a rozsah dat. Změna klíče
první dávky vrátí seznam na začátek. Starší agendy mohou dál používat
`usePagedCollection` s hodnotami `offset` a `setOffset`. Při přechodu na
`useCollectionSeries` předejte ovladači `LoadMore` vlastnosti z `continuation`.

Nastavte velikost dávky podle limitu API. U složených odpovědí určuje
`count` počet řádků v dávce a volitelné `total` počet všech výsledků.
Funkce `merge` spojuje načtené dávky v pořadí od první. Souhrny za celý
výběr převezměte pouze jednou. Při načítání další dávky nebo její chybě
zůstávají předchozí řádky v `data`. Stav další dávky předává rozhraní
`continuation`.

Přechod školního roku uchovává v prohlížeči jen odkaz na serverový návrh,
identitu potvrzovacího příkazu a příznak jeho odeslání. Odkaz je oddělený
podle účtu, aktivní role a kontextu; osobní údaje z návrhu se neukládají.
Obnova vždy načte autorizovaný stav z API. Nepotvrzený návrh obnoví nastavení
a vyžaduje čerstvý náhled; již odeslaný příkaz se dokončuje se stejnou
identitou. Dokončený výsledek se pouze zobrazí. Lokální odkaz není zdroj
oprávnění ani potvrzení, že server změnu provedl.

`RecordPicker` nabízí pouze evidence dostupné podle jejich registrovaných
oprávnění. Nemění oprávnění kvůli pohodlnějšímu výběru. Přílohy vlastní
infrastruktura `core/media`; agenda předává typ, identitu zdrojového záznamu
a povolení k úpravě. V seznamu záznamů načítej přílohy až po otevření detailu.
V chatu načítej odkazy na soubory jen u zpráv s přílohami a dostupných
sdílených záznamů poblíž viditelné části historie. Přístup k souborům vždy
znovu ověřuje API. Příloha záznamu si i po sdílení ponechává původní zdroj.
Odkaz na detail sestavuje vlastní modul přes `records.link.<source_type>`.
Pro přechod z úkolu do kanálu poskytuje komunikace `records.channel-link`,
který vyhledá konverzaci mezi čitelnými kanály.

U odevzdání úkolu posílej identifikátory nahraných souborů v `file_ids`
společně s textem. Přílohy konkrétního pokusu čti přes `assignment_attempts`.
Starší přílohy odevzdání zůstávají na `assignment_submissions`. Při ukládání
konceptu předávej také jeho revizi a v `file_ids` ponechané i nově nahrané
přílohy. Prázdný seznam odebere všechny přílohy, vynechání pole je zachová.
Po uzavření odevzdávání zpřístupni vlastní koncept pouze ke čtení.
Pro náhled uložených souborů použij `StoredAttachments`. Při opakování
požadavku se stejnými soubory zachová `useAttachmentUploads` v otevřeném
editoru původní identifikátory nahrávání.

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
Každý balíček skládá překlady v `i18n/index.ts`. Jádro vlastní jmennou oblast
`core`, hostitelská aplikace `application` a `overview`. Agendy mají jmennou
oblast podle identifikátoru modulu.

Při úpravě textu vyhledejte klíč v `i18n` vlastníka. V jednom souboru jsou
překlady stejné části rozhraní. Texty sdílené napříč oblastmi balíčku patří do `i18n/common.ts`.

```ts
import type { MessageShape } from "@bod/core";

export const cs = {
  "loans.return": "Vrátit knihu",
} as const;

export const en = {
  "loans.return": "Return book",
} satisfies MessageShape<typeof cs>;
```

Při přidání slovníku ho importujte v `i18n/index.ts` a předejte do
`mergeMessages`. Všechny jazyky se složí ze stejného seznamu. TypeScript hlídá
shodu klíčů a při vývoji se ohlásí i duplicitní klíč mezi slovníky.
Agenda rozšíří typ `TranslationCatalogs` a zavolá `registerTranslations`
jednou pro celou jmennou oblast. Příklad najdete v
[kalendáři](../../../modules/calendar/web/src/i18n/index.ts).
Navigační metadata mohou obsahovat `titleKey` a `personalTitleKey`.
Názvy vyhodnocujte při vykreslení, aby reagovaly na změnu jazyka.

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
Známé obecné chyby API se zobrazují podle kódu. Konkrétní doménové vysvětlení
vrácené serverem zůstává zachované.

### Přidání jazyka

1. Překlady připravte v souborech vlastníka vedle `cs` a `en`. Název exportu
   odpovídá kódu jazyka, například `export const de = { "loans.return": "Buch zurückgeben" } satisfies Partial<MessageShape<typeof cs>>;`.
   Čeština a angličtina zůstávají úplné. Chybějící klíče dalšího jazyka
   doplní i18next z češtiny.
2. Před zpřístupněním ověřte, že API podporuje kód v profilu i v nastavení
   školy. Po změně kontraktu obnovte klienta přes `pnpm gen:client`.
3. V [registru jazyků](../../../packages/core-web/src/i18n/languages.ts)
   přidejte do `languages` kód, název v daném jazyce, značku pro `Intl`
   a lokalizaci kalendáře. Například pro němčinu importujte `de` z
   `@daypicker/react/locale/de` a doplňte
   `de: { name: "Deutsch", format: "de-DE", calendar: de }`.
   Výběry jazyka i registrace slovníků vycházejí z tohoto seznamu.
4. Spusťte `pnpm --filter @bod/web typecheck`. Zkontrolujte přepnutí před
   přihlášením, uložení do profilu a výchozí jazyk školy. Pro místní zápis
   data a času používejte `formatLocale(i18n.language)` z `@bod/core`.

Podrobný postup: [vývoj](setup.md), [nasazení](../operations/deployment.md),
[vydávání a CI](releases.md).

## Názvy a hranice balíčků

| Oblast                              | Konvence                                                                |
| ----------------------------------- | ----------------------------------------------------------------------- |
| Python importy a soubory            | `snake_case`, například `bod_timetable`, `serve_modules.py`             |
| Distribuce Pythonu a složky balíčků | Pomlčky, například `bod-api`, `bod-core`, `packages/core-api`           |
| React komponenty a jejich soubory   | `PascalCase`, například `ModuleProvider.tsx`                            |
| React hooks                         | `useCamelCase`, například `usePersonalDay.ts`                           |
| Ostatní TypeScript soubory          | `kebab-case`, například `installed-modules.ts`                          |
| npm balíčky                         | Scope `@bod`, například `@bod/core`, `@bod/timetable`                   |
| Identifikátory agend                | Malá písmena a případně podtržítka; shodné s manifestem a entry pointem |

Konvence se liší podle ekosystému; název distribuce není Python import.
Názvy SQL tabulek a veřejné HTTP kontrakty se při úklidu souborů nemění.
Python nástroje importující jinou část repozitáře spouštěj jako moduly,
například `scripts/run uv run --all-packages python -m scripts.packages build school`.

Jádro nesmí importovat `server` ani školní agendy. Historický převod databáze
předává host přes callback do migračního postupu jádra. `server/database.py`
komponuje konkrétní aplikaci; `bod_core/database.py` vlastní obecné spojení.

Produkční pomocné obrazy mají digesty v `deploy/manager/images.py`. Vydání je zachytí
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

## Smlouva náhledu školního modulu

Verzovaný vstup `@bod/core/preview-v1` poskytuje komponentu `ModulePreview`.
Vývojový hostitel zajišťuje router, `AppProviders`, simulovanou relaci a
stav načítání. Předá definici `FrontendModule` a obsah pro zamítnutý přístup
a neznámou cestu. Jádro používá stejný `AppShell`, navigaci, drobečky,
poskytovatele modulu a náhradní pohled jako aplikace. Ostatní agendy se
v náhledu nespouštějí. Rozměry určuje viewport rámce, nikoli třída zařízení.

Veřejné adresáře značky a písem určuje `bodPreview.assets` v balíčku jádra
vzhledem k `apps/web/public`. Rozložení, přístupnost a breakpointy se vyvíjejí
v jádře. Při nekompatibilní změně vstupů přidejte další verzi exportu.
