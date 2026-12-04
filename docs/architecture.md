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
| `packages/api-client` | Generované TypeScript typy a SDK |
| `packages/config-typescript` | Sdílená konfigurace TypeScriptu |
| `tests` | Testy API, webu, prohlížeče a nasazení |
| `deploy` | Compose, offline archiv a Python balíček `bod-school` s příkazem `bod` |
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
backendové služby. Backendové členění se tímto refaktorem nemění.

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
v [`deploy/bod.py`](../deploy/bod.py), kontroly pro oba CI providery
v [`scripts/ci`](../scripts/ci). Postup popisuje [nasazení](deployment.md).

## Moduly

### Současná frontendová registrace

`application/catalog.ts` vlastní registr agend: identifikátor, položku navigace,
evidence, operace a pravidlo dostupnosti pro aktivní roli. Katalog evidencí
a operací vzniká z těchto registrací. Třídnice odvozuje dostupnost ze stejné
funkce `classbookViews`, která nabízí její skutečné pohledy.

`ModuleProvider` vybírá dostupné agendy a předává jejich metadata shellu.
Stejná navigace platí pro desktop, mobil a názvy v drobečkové navigaci.
Při přímém otevření nepovolené agendy se její obrazovka nemountuje; zobrazí
se sdílený stav bez oprávnění. Jde o chování klienta, autorizaci stále provádí API.

Backend má samostatného vlastníka. Tento krok nemění jeho routery, tabulky,
migrace ani oprávnění. Další kontrakt pro zapínání agend se nejdřív dohodne
s backendářem. Výběr dostupných agend není fyzické odebrání backendového modulu.

### Současná distribuce

Samostatné složky zatím neznamenají samostatně instalovatelné moduly.
API router i databázová infrastruktura importují všechny školní moduly.
Mezi školou, rozvrhem a třídnicí existují vzájemné importy a vazby tabulek.
Současné vydání proto obsahuje všechny moduly; konfigurace výběru se
nenabízí, dokud ji backend a sestavení skutečně nepodporují.

Pro výběrovou instalaci musí backend oddělit registraci routerů, modelů
a migrací od společného jádra. Závislosti modulů musejí být výslovné a bez
cyklů. Volitelné integrace nesmějí vyžadovat přítomnost druhého modulu.
Frontend i distribuční obrazy pak musejí obsahovat jen vybranou sestavu.
Skrytí navigace tuto vlastnost nezajišťuje.

### Dlouhodobý návrh distribuce

Následující rozdělení je návrh pro společnou dohodu s vlastníkem backendu,
nikoli součást současného úklidu frontendu nebo instalační volba.

Zůstáváme v jednom repozitáři a u modulárního monolitu. Druhý repozitář pro
instalátor by nyní oddělil jeho vydání od obrazů a provozních souborů, které
spravuje. `deploy` vlastní zdroje pro wheel i offline archiv; provozní
logika v `bod.py` se neduplikuje do dalšího balíčku. `apps` obsahuje jen
spustitelné aplikace, `packages` sdílené knihovny a kontrakty.

| Část | Povinné závislosti v cílovém návrhu |
| --- | --- |
| Jádro | Účty, oprávnění, konfigurace, registr modulů a správa migrací |
| Škola | Jádro; osoby, školní roky, třídy, předměty a členství skupin |
| Učebny | Škola; místnosti, plán budovy a přesuny |
| Rozvrh | Škola; místnosti přes volitelnou integraci |
| Třídnice | Škola; převzetí hodin z rozvrhu přes volitelnou integraci |
| Klasifikace | Škola; vazba na konkrétní hodinu přes volitelnou integraci |

Jde o cílový návrh. Dnešní import `timetable/actions.py → classbook` a opačné
čtení rozvrhu z třídnice tvoří cyklus. Nejdřív je potřeba oddělit synchronizaci
skutečné výuky do integrační vrstvy a odstranit povinné cizí klíče na volitelné
moduly. Třídnice bez rozvrhu musí umět vytvářet vlastní hodiny.

Potom každý modul vlastní manifest s identifikátorem, verzí, závislostmi,
routery, modely a migracemi. Registr ověří závislosti a spustí migrace
v určeném pořadí. Stejná zvolená sestava řídí OpenAPI, generování klienta,
frontendový katalog, navigaci a sestavení obrazu. Obrazy ověřených sestav
vznikají v CI, nikoli při instalaci ve škole.

Instalátor pak nabídne doporučenou sestavu i vlastní výběr s vysvětlením
závislostí a velikosti. Odebrání modulu vyžaduje export a rozhodnutí o jeho
datech; vypnutí modulu nesmí samo smazat tabulky. Aktualizace celé sestavy
musí ověřit kompatibilitu verzí a dokončit zálohu před migracemi.

První vydání nabídne několik ověřených sestav. Libovolné kombinace a externí
pluginy mají smysl až s verzovanými integračními kontrakty. Jednotlivé moduly
nepotřebují vlastní proces ani databázi, aby byly volitelné.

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
  výchozí metadata polí. Autoritativní validace zůstává v generovaných API schématech.

Drobné routy `page.tsx` jsou vstupní body Next.js, ne kopie obrazovek.
Layout bez vlastního stavu, provideru nebo rozložení se nevytváří. Při dalším
zjednodušování rozhoduje odpovědnost a skutečné použití, nikoli délka souboru.
