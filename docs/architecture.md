# Architektura

bod je monorepo s odděleným webem a API. pnpm a uv spravují závislosti,
Turborepo spouští kontroly a build. Verze prostředí určuje
[vývojový návod](development.md).

## Struktura

| Cesta | Odpovědnost |
| --- | --- |
| `apps/web/src/app` | URL, serverové hranice a předání view nebo layoutu |
| `apps/web/src/core` | Povinné jádro: přihlášení, účet, přístupy, UI a infrastruktura evidencí |
| `apps/web/src/application` | Zapojení agend, navigace a společný přehled |
| `apps/web/src/modules` | Rozšiřitelné školní agendy: škola, učebny, rozvrh a třídnice |
| `apps/api/server/core` | Účty, relace, oprávnění, audit a databázová infrastruktura |
| `apps/api/server/modules` | Škola, učebny, rozvrh a třídnice |
| `packages/modules` | Společný manifest instalovatelných agend a podporovaných sestav |
| `packages/api-client` | Generované TypeScript typy a SDK |
| `packages/config-typescript` | Sdílená konfigurace TypeScriptu |
| `tests` | Testy API, webu, prohlížeče a nasazení |
| `deploy` | Compose, offline archiv a samostatný příkaz `bod` |
| `scripts` | Společné příkazy CI a vydávání |
| `.github` | CI, vydávání a pravidla spolupráce |

Kořen obsahuje vstupní README, licenci, pravidla spolupráce a konfigurace
celého workspace. Python konfiguraci včetně pytest vlastní `pyproject.toml`;
`pyrightconfig.json` zůstává v kořeni kvůli editoru. Konfigurace generování SDK
je u `packages/api-client`, konfigurace Vitestu u aplikace webu.
`tests/web` se člení na `core`, `application` a jednotlivé školní agendy;
ruční prohlížečové scénáře jsou oddělené v `tests/e2e/scenarios`.

## Frontend

```mermaid
flowchart LR
    app[app: routy] --> application[application: zapojení a přehled]
    app --> core[core: povinný základ]
    application --> modules[modules: rozšiřitelné agendy]
    application --> core
    modules --> core
    core --> sdk[Generované SDK]
    sdk --> api[FastAPI]
```

`core` je povinná součást každé instalace. Neimportuje `modules` ani
`application`. Moduly používají jádro; jejich zapojení a společné obrazovky
skládá `application`. Složka `modules` není označení pro libovolnou funkci
nebo obrazovku. Přihlášení, vlastní účet a správa přístupů patří do jádra.
Obecné UI nezná autentizaci, API ani nastavení aplikace.
Hranice hlídá [kontrola závislostí](../tests/web/application/frontend-boundaries.test.ts).

Frontend a backend mají vlastní odpovědnosti; jejich stromy souborů se
nezrcadlí. Sdílejí API kontrakt, nikoli implementaci UI, stav obrazovek nebo
backendové služby. Společný manifest určuje vlastnictví tabulek, závislosti
a sestavy; implementace každého modulu zůstává u své aplikace.

| Co upravuješ | Kam to patří |
| --- | --- |
| Tlačítko, pole, nadpis, sekci nebo dialog | `core/ui` |
| Globální layout, sidebar a mobilní navigaci | `core/shell` |
| Přihlášení a životní cyklus relace | `core/auth` |
| Komunikaci s API a zpracování chyb | `core/api` |
| Uložené preference vzhledu | `core/appearance` |
| Konkrétní obrazovku a její uspořádání | `modules/<agenda>/views` |
| Layout a navigaci jedné agendy | `modules/<agenda>/layout` |
| Stav, dotazy a operace agendy | `modules/<agenda>/hooks` |
| Ucelenou část obrazovky | `modules/<agenda>/components` |
| Obecné evidence, formuláře a jejich datová infrastruktura | `core/records` |
| Vlastní profil, zabezpečení a vzhled účtu | `core/account` |
| Správa uživatelů, rolí a oprávnění | `core/access` |
| Registr agend a jejich společný přehled | `application` |
| Výběr žáků, skupiny a školní rok | `modules/school` |

Složka vzniká až s obsahem. Routa předává view nebo layout; klientské
formuláře a datová logika patří ke svému vlastníkovi. Přihlášení včetně jeho
view a řízení relace má jednoho vlastníka v `core/auth`.

Moduly skládají `Page`, `PageHeader`, `Section`, `Field` a další primitiva.
Nevytvářejí jejich kopie podle názvu obrazovky. Tokeny, styly a exporty
popisuje [design system](design-system.md).

`core/records` vlastní obecný katalog evidencí, jejich formuláře a cache.
Dostává definice agend zvenčí, konkrétní moduly neimportuje. Školní rok
vlastní `modules/school/components/SchoolYearScope.tsx`, skupiny
`modules/school/groups`. Nevzniká další sběrná složka `shared`.
Přehled v `application/overview` skládá data a části zapojených agend;
není samostatně instalovatelným modulem ani závislostí jádra.
Styly doménových vizualizací zůstávají u příslušné agendy.

Pravidla dostupnosti operací, uzamčení záznamu, mazání a výchozí hodnoty
workflow deklaruje vlastník v `resources.ts`. Obecné komponenty evidencí
nerozhodují podle názvu agendy nebo identifikátoru její operace.

`StepProgress` a `FormActions` sjednocují kroky a ovládání formulářů.
Volně přístupné kroky neoznačují dokončení pouhým přepnutím obrazovky.
Výběr žáků, tvorbu skupin a kontrolu jejich překryvů sdílí evidence školy
a rozvrh v `modules/school/groups`. Členství se porovnává včetně platnosti;
časové kolize výuky vyhodnocuje modul rozvrhu.

## Data a stav

PostgreSQL je zdroj dat. TanStack Query drží klientskou cache serverových dat.
Zustand drží snapshot přihlášení a preference. Stav formuláře patří
k příslušné obrazovce.

Podstránky, kroky přípravy a detail učebny jsou součástí URL. Obnovení stránky
a historie prohlížeče zachovávají jejich výběr. `ModuleProvider` předává shellu
navigaci a popisky aktuální cesty; `core/shell` nezná katalog ani implementaci modulů.

Po zápisu se obnoví související dotazy. Změna účtu nebo role zruší běžící
dotazy a vyčistí cache. Verze přihlášení brání tomu, aby pozdní odpověď
obnovila data předchozího účtu. Výpadek sítě ponechá posledního ověřeného uživatele.

## API a relace

Autoritativní kontrakt je
[`apps/api/schema/openapi.json`](../apps/api/schema/openapi.json).
Z něj vzniká `@bod/api-client`. Generované zdroje se neverzují ani ručně
neupravují. Postup obnovení je ve [vývojovém návodu](development.md#api-klient).

Volání SDK předávají `apiClient` explicitně. Klient zachovává cookies,
vypíná HTTP cache a přidává hlavičku pro zápisy. `apiData` a `apiVoid`
převádějí výsledek na data nebo chybu se statusem a kódem backendu.
Síťové chyby a zrušené požadavky si ponechají původní příčinu.

Prohlížeč volá `/api/` na stejné doméně. Ve vývoji požadavky předává Next.js,
v produkci Caddy. Serverové vykreslení předává interní URL a cookie
v konkrétním volání, bez změny globálního klienta.

Relace jsou v PostgreSQL. Redis omezuje pokusy o přihlášení. Frontend
rozlišuje neplatnou relaci od nesprávného hesla při konkrétní operaci.
Hromadné odhlášení ruší aktuální zařízení jako poslední; po částečném
neúspěchu načte skutečný seznam zbývajících relací.

## Backend a provoz

Doménový model, endpointy a migrace popisuje [README API](../apps/api/README.md).
Produkční konfigurace je v [`deploy/compose.yml`](../deploy/compose.yml).
Používá hotové obrazy; vývojové databáze mají samostatný
[`compose.dev.yml`](../deploy/compose.dev.yml). Provozní příkazy jsou
v [`deploy/bod.py`](../deploy/bod.py), příkazy GitHub CI a školního PDF
v [`scripts/ci`](../scripts/ci). Postup popisuje [nasazení](deployment.md).

## Moduly

### Instalační kontrakt

[`packages/modules/manifest.json`](../packages/modules/manifest.json) je společný
registr identifikátorů, závislostí, routerů, vlastnictví tabulek a distribučních
sestav. Jádro je povinné a není volitelným modulem. Zůstáváme u jednoho
repozitáře, modulárního monolitu a jedné databáze; modul nevyžaduje samostatnou
službu ani vlastní proces.

| Sestava | Moduly kromě povinného jádra |
| --- | --- |
| `core` | Žádné; účty, přístupy, audit a konfigurace |
| `school` | Evidence školy |
| `rooms` | Evidence školy a učebny |
| `timetable` | Evidence školy, učebny a rozvrh |
| `full` | Evidence školy, učebny, rozvrh a třídnice |

Tyto sestavy pokrývají všechny kombinace povolené současnými závislostmi.
Rozvrh nepotřebuje třídnici. Třídnice zatím vyžaduje rozvrh a jeho závislosti;
pro samostatnou třídnici bude potřeba oddělit identitu hodin od rozvrhových
výskytů a změnit odpovídající cizí klíče. Externí pluginy ani nezávislé verze
jednotlivých agend tento kontrakt zatím nepodporuje.

### Sestavení aplikací

`scripts/modules.py` spočítá uzávěr závislostí a před sestavením odstraní
nevybrané zdroje z obou aplikací. Neznámé neprázdné modulové adresáře odmítne.
Docker build přijímá `BOD_MODULES=none|all|school,rooms,...`; výchozí vývojová
sestava je úplná. Školní server obrazy pouze stahuje, nesestavuje je.

API načte jen vybrané modely a routery. `/api/v1/system/modules` vrací skutečný
obsah obrazu; jeho OpenAPI neobsahuje odinstalované agendy. Web má v sestavení
vygenerovaný `application/installed-modules.ts` a pouze odpovídající Next.js
routy. Dílčí sestavy používají přehled dostupných agend; úplná zachovává
společný denní přehled. Generované SDK zůstává úplným typovým kontraktem; nepřidává serverové
endpointy ani obrazovky nepřítomných modulů.

Každý frontendový modul vlastní svůj `module.ts`: navigaci, evidence,
workflow a pravidlo dostupnosti. `application/catalog.ts`
registrace pouze skládá. Detail hodiny poskytuje rozvrh; sestava v
`application/installed-modules.ts` do jeho `LessonDetailProvider` výslovně
připojí třídnici. Nejde o obecný systém pluginů; rozvrh třídnici neimportuje.
Výběr dětí a rodičovská vazba patří škole (`/school/my-children`).

`ModuleProvider` předává dostupné agendy shellu a nepovolenou obrazovku
nemountuje. Autorizaci stále provádí API. Neinstalované moduly se nenabízejí
v katalogu oprávnění; jejich uložené granty se při úpravě rolí neztrácejí.

### Databáze a aktualizace

`core/migrations.py` vytváří na každé nové instalaci jen tabulky
registrovaných modelů, jejich omezení a ochrany historie. Tabulka `bod_modules`
eviduje instalované moduly a revize. Přidání modulu i jeho revize běží pod
transakčním zámkem. Vynechání již instalovaného modulu se odmítne před změnou
schématu; žádný modul se automaticky nemaže.

Revize 1 je výchozí schéma současných modelů. Další změny existujících tabulek
patří do append-only `UPGRADES` v `server/modules/<id>/migrations.py`; každá
položka je funkce přijímající SQLAlchemy `Connection` a zvyšuje revizi o jedna.
Migrace jádra vlastní `CORE_UPGRADES`. `create_all` existující tabulky nemění.
Novější databázová revize odmítne starší aplikaci. Migrace nesmějí samy
commitovat nebo používat jiný connection; při chybě se celý krok vrátí zpět.

Existující úplné instalace projdou jednorázovým převodem v
`core/legacy_migrations.py`, pokud ještě nemají zapsaný základ v `bod_modules`.
Historická tabulka `schema_migrations` se zachová jako záznam převodu.
Nové úplné instalace používají stejný základ jako dílčí; další změny se píší
pouze do příslušných `UPGRADES`. Historický řetězec se dál nerozšiřuje.
Převod i zápis nového základu proběhnou v jedné transakci.

Výběr a uzávěr závislostí mají jedinou implementaci v
`packages/modules/module_registry.py`. Sestavovací skript ji importuje;
stejný soubor je přibalený do samostatného správce a offline archivů.

Společné runtime závislosti mají vlastní Docker vrstvy oddělené od zdrojů
agend a sestavených obrazovek. Jejich časová metadata jsou stabilní i při
paralelním buildu; při přidání agendy Docker použije již stažené shodné
vrstvy. Velikost celé sestavy není velikostí přidávaného modulu.

CI sestaví každou podporovanou sestavu jako pár obrazů ze stejné revize.
`deploy/VERSION` je jediný zdroj verze; odkazy na vydané páry se odvozují
z této verze a manifestu. Offline archiv navíc obsahuje `modules.json`. Instalátor před migracemi porovná zabudovaný seznam
modulů v obou obrazech, ověří závislosti a vytvoří zálohu. Přidání agendy je
aktualizací celé kompatibilní sestavy. Postup a obnovu popisuje
[nasazení](deployment.md).

## Společné části frontendu

- Vlastník akčních prvků je `core/ui/actions/Button.tsx`: `Button` provádí akci,
  `ButtonLink` naviguje. Sdílejí atributy vzhledu, modul je nekopíruje do JSX.
- `ErrorState` přijímá `onRetry` pro běžné opakování načtení. Vlastní `action`
  zůstává pro odlišné postupy; primitivum nezná TanStack Query ani API.
- Časové formátování a školní datum patří do `core/time/school.ts`, živý čas
  do `useSchoolClock.ts`. Dashboard ani rozvrh nemají druhý převod časového pásma.
  Agendy importují tyto funkce přímo; evidence je znovu neexportuje přes `records/format`.
- `core/api/pagination.ts` vlastní úplné načtení stránkované kolekce. Umí
  sekvenční čtení i omezenou dávku požadavků pro velké adresáře.
- `core/records/queries.ts` dává stejnou cache identitu úplným kolekcím
  se stejnými filtry a společnému adresáři účtů. Stránkované a částečné odpovědi
  se s nimi nesměšují. Změny cache používají klíč ze stejné definice dotazu.
- Dotazy třídnice mají vlastníka v `modules/classbook/queries.ts`. Konkrétní
  workflow a jeho změny stavu zůstávají v hooku příslušné obrazovky.
- Každá evidence má název, popis, ikonu, formulář i validátory přímo ve svém
  modulovém `resources.ts`. Katalog je pouze spojuje; nemá druhé tabulky úprav.
  Společný konstruktor `field` v `core/records/fields.ts` definuje
  výchozí metadata polí. `defineResource` sdílí popisky a formátování mezi
  formulářem a čtecím pohledem; čtecí seznam uvádí názvy polí a jen potřebné
  výjimky. Povolené změny a validace se odvozují z generovaných Zod schémat.

Drobné routy `page.tsx` jsou vstupní body Next.js, ne kopie obrazovek.
Layout bez vlastního stavu, provideru nebo rozložení se nevytváří. Při dalším
zjednodušování rozhoduje odpovědnost a skutečné použití, nikoli délka souboru.
