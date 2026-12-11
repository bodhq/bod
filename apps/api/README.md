# bod API

## Obory, zaměření a rozložení budov

Obory (`/api/v1/school/study-fields`) a zaměření
(`/api/v1/school/specializations`) jsou samostatné katalogy s poli `code`, `name`
a `is_active`. Oba mohou zůstat prázdné. Zaměření má volitelný `study_field_id`;
bez něj může existovat samostatně. Zařazení žáka má nezávislá volitelná pole
`study_field_id` a `specialization_id`. Pokud zaměření patří konkrétnímu oboru,
musí jej mít vybraný také žák. PATCH obou polí na `null` jejich přiřazení odstraní.
Neaktivní obor nebo zaměření nelze nově přiřadit, dosavadní evidence se zachová.
Dělení skupin podporuje samostatně metody `study_field` a `specialization`;
pravidla oborů jsou pod `/school/group-study-field-rules`.

Fyzické rozložení se ukládá přes CRUD `/api/v1/rooms/buildings` a
`/api/v1/rooms/building-floors`. Budova má `code`, `name` a volitelnou `address`.
Patro má `building_id`, celočíselné `number` (0 je přízemí, záporná čísla suterén),
volitelný `name` a kladné celočíselné rozměry `width`, `height` (výchozí 1000).
Číslo patra je v budově unikátní. Místnost má volitelný `floor_id` a pro umístění
v půdorysu čtveřici celočíselných polí `x`, `y`, `width`, `height`. Souřadnice
začínají na nule; rozměry musí být kladné. Umístění vyžaduje všechna čtyři pole
a patro a nesmí přesáhnout jeho rozměry. Místnost může být přiřazená k patru
i bez souřadnic. PATCH vynechané hodnoty zachová; odstranění celého umístění
používá `null` ve všech pěti polích. Zmenšení patra kontroluje uložené místnosti.

`GET /api/v1/rooms/buildings/{id}/layout` vrací budovu s poli `floors` a v každém
patře `rooms`, seřazenými podle čísla patra a kódu místnosti. Prázdná patra se
vracejí také. Správa budov a rozložení používá `rooms.manage`, katalogy
oborů a zaměření `school.manage`; změny procházejí běžným auditem a transakcemi.
Budovu s patry ani patro s místnostmi nelze smazat bez vypořádání vazeb.

Verze rozvrhu již nevyžadují `distance_model_id`; bez něj funguje založení,
publikování i klonování. Návrh lze založit bez dat platnosti; po zadání začátku
se vynechaný konec doplní koncem školního roku. Publikování vyžaduje platný
začátek a konec nelze zadat samostatně.
Původní API modelů vzdáleností a spojnic je v OpenAPI
označené jako zastaralé. Jeho data a existující vazby zůstávají zachované pro
starší klienty a publikovanou historii. Pro nové rozložení se zadávají budovy,
patra a poloha místností, nikoli relativní náročnost přesunu. Automatický
výpočet vzdáleností nebo generátor rozvrhu tato změna nepřidává.

Migrace `20261120_10_school_layout` přidá tabulky a volitelné sloupce bez
domýšlení oborů či poloh u existujících záznamů. Běží transakčně při startupu.
Regresní scénáře jsou v `tests/api/domain/test_school_layout.py` včetně
opakované migrace starého schématu na izolovaném PostgreSQL.

FastAPI služba pro školní informační systém bod. Python balíček se jmenuje `server`.

## Modulární instalace

Manifest `modules/<agenda>/module.json` určuje závislosti a vlastnictví tabulek.
API jádro má jediný kontejnerový obraz; agendy se instalují jako standardní
Python wheels přes entry pointy `bod.modules`. Neinstalované agendy se
neimportují a jejich endpointy ani tabulky na dílčí instalaci nevzniknou.
`GET /api/v1/system/modules` vrací instalované agendy a `/system/plugins`
jejich verze a frontendové vstupy. Podrobnosti jsou v
[architektuře](../../docs/content/development/architecture.md).

Přidání modulu používá transakční migrace s evidencí revizí v `bod_modules`.
Původní úplné instalace se jednorázově převedou na stejný základ;
`schema_migrations` zůstává historií tohoto převodu. Nové změny mají jedinou
migrační cestu přes revize vlastníka. Přesná pravidla jsou v
[architektuře](../../docs/content/development/architecture.md#databáze).
Rozvrh nepotřebuje třídnici; rodičovský výběr je dostupný pod
`GET /api/v1/school/my-children` s vlastním rozsahem přihlášeného rodiče.

## ER model a rozdělení backendu

Zdrojový ER návrh je uložený v `schema/bod.dbml`. Backend používá společné
`core` pro účty, autentizaci, oprávnění, audit, transakce a chyby. Doménové
tabulky, DTO, endpointy a pravidla jsou v modulech:

| Modul | Obsah | Oprávnění pro obecnou správu |
| --- | --- | --- |
| `school` | Školní roky, třídy, zařazení, rodiče, předměty a skupiny | `school.manage` |
| `rooms` | Místnosti, graf přesunů a nedostupnost | `rooms.manage` |
| `timetable` | Plány výuky, vlastní cykly, kalendář, varianty a suplování | `timetable.edit`, pro suplování `timetable.substitute` |
| `classbook` | Třídnice, historické seznamy žáků, docházka a omluvenky | `classbook.manage` |

Každý modul odděluje tabulky, vstupní/výstupní schémata, router a doménovou
službu. SQL dotazy jsou v repozitářích. Společné CRUD transakce v `bod_core/domain`
ověří aktuální relaci a oprávnění pod stejným transakčním zámkem jako změny
rolí, provedou doménovou validaci, změnu a audit. Selhání vrátí celou změnu zpět.

Rozvrh používá přímo `models.py`, `schemas.py`, `router.py`, `services.py` a
`repository.py`. Původní model `Lesson`, jeho DTO, repozitář, služba a endpoint
`GET /timetable/{class_id}` jsou odstraněné. Rozvrh obsluhuje
`GET /timetable/schedule` nad UUID identitami a verzovanými plány.
Na nové instalaci se tabulka `lesson` nevytváří. Případná existující tabulka
zůstává fyzicky zachovaná, aby odstranění starého kódu nesmazalo uložená data.
Seed připravuje katalog oprávnění a prvního správce; školní data se zadávají
přes doménové API.

## Endpointy

Všechny níže uvedené cesty mají prefix `/api/v1`. Interaktivní úplný kontrakt
je v `/docs`. Kolekce používají `offset` a `limit` (nejvýše 100); položky s
vícesloupcovým klíčem mají jednotlivé části klíče v cestě. Vstupy zakazují
neznámá pole. Auditní identity, časová razítka a rozhodnutí nastavuje server.

- `/school/school-years`, `/classes`, `/class-enrollments`, `/parent-students`,
  `/specializations`, `/subjects`, `/group-divisions`, `/teaching-groups`,
  `/teaching-group-memberships`, `/group-specialization-rules` pod `/school`.
- `/rooms` pro místnosti; `/rooms/room-types`, `/rooms/group-home-rooms`,
  `/rooms/room-distance-models`, `/rooms/room-connections`, `/rooms/room-unavailability`
  pro jejich navázané evidence.
- `/timetable/teaching-plans`, `/teaching-cycle-weeks`, `/teaching-cycle-steps`,
  `/teaching-plan-calendar-weeks`, `/teaching-plan-calendar-days`,
  `/teaching-assignments`, `/teaching-assignment-weeks`, `/teaching-blocks`,
  `/teaching-block-members`, `/teacher-unavailability`, `/time-grids`,
  `/time-slots`, `/timetable-versions`, `/timetable-entries`,
  `/timetable-preferences`, `/lesson-occurrences`, `/lesson-changes` pod `/timetable`.
- `/classbook/classbook-entries`, `/classbook-participants`, `/attendance-records`,
  `/absence-excuse-requests`, `/absence-excuse-items` pod `/classbook`.

Kolekce mají GET/POST, položky GET/DELETE a tam, kde mají měnitelná pole, PATCH.
Mazání nebo běžný PATCH nezpřístupňuje změny publikované historie ani přechody
stavů, které mají vlastní operaci:

| Metoda a cesta | Chování |
| --- | --- |
| `POST /school/group-divisions/{id}/generate` | Abecední dělení nebo dělení podle uložených pravidel zaměření; přepočet vyžaduje `confirm_recompute` a zachová minulé intervaly |
| `POST /timetable/teaching-plans/{id}/regenerate-calendar` | Přegeneruje automatické týdny, zachová ruční výjimky |
| `POST /timetable/timetable-versions/{id}/publish` | Ověří kalendář, úvazky, bloky, kapacity, nedostupnosti a kolize; zmrazí závislosti |
| `POST /timetable/timetable-versions/{id}/close` | Zkrátí platnost publikované verze a archivuje ji; neodřízne uložené hodiny |
| `POST /timetable/timetable-versions/{id}/clone` | Založí nový upravitelný plán a návrh včetně cyklu, kalendáře, úvazků, bloků a položek |
| `GET /timetable/schedule?date_from=…&date_to=…` | Konkrétní výuka po započtení suplování; konec je výlučný, maximálně 93 dní |
| `POST /timetable/materialize` | Učitel založí konkrétní instanci své hodiny pro třídnici |
| `POST /classbook/lessons` | Učitel zapíše vlastní skutečnou výuku a uloží seznam jejích žáků |
| `PATCH /classbook/lessons/{id}` | Oprava vlastní výuky; podepsaná vyžaduje `classbook.correct` |
| `POST /classbook/classbook-entries/{id}/sign` | Podepíše vlastní zápis s neprázdným tématem |
| `PUT /classbook/classbook-entries/{id}/attendance` | Založí nebo upraví docházku jednoho žáka ze seznamu hodiny |
| `POST /classbook/excuse-requests` | Žák nebo jeho rodič požádá o omluvení konkrétních neomluvených absencí |
| `POST /classbook/excuse-requests/{id}/items/{record_id}/decide` | Oprávněný třídní učitel rozhodne o položce a atomicky změní docházku |
| `POST /classbook/excuse-requests/{id}/withdraw` | Žadatel stáhne otevřenou žádost |
| `GET /classbook/my-lessons` | Vlastní výuka učitele nebo podepsaná výuka žáka a jeho rodiče |
| `GET /classbook/my-attendance?student_id=…` | Docházka vlastní nebo propojeného dítěte |
| `GET /classbook/my-excuse-requests` | Žádosti přihlášeného žadatele |

`timetable.read` dovoluje žákovi číst vlastní výuku, rodiči výuku propojených
dětí a učiteli jeho výuku. Globální přístup správce rozvrhu vyžaduje
`timetable.edit`. Drafty jsou dostupné pouze správě rozvrhu. U třídnice se
samostatně ověřuje aktivní role, vlastnictví výuky, členství v historickém
seznamu nebo vazba rodiče. Omluvení kontroluje třídu žáka k datu výuky a jejího
přiřazeného třídního učitele.

Katalog nových oprávnění se migruje, ale existující role je automaticky
nedostanou. Správce účtů je může přiřadit vlastní provozní roli přes existující
API rolí. Výchozí administrátor zůstává účtem pro správu účtů a oprávnění.
Měnící požadavky používají dosavadní ochranu Origin / `X-Requested-With: bod`.

## Skupiny z filtrovaných žáků

`GET /api/v1/school/teaching-groups/{id}/candidates` přijímá povinné `on_date`
a filtry `q`, `class_id`, `study_field_id`, `specialization_id`, `gender`
(`female`, `male`, `other`) a `exclude_members`. Kandidát obsahuje také `gender`;
nezadané pohlaví se vrací jako `null`. Filtry se kombinují před stránkováním
pomocí `offset` a `limit`. Hledání jména ignoruje velikost písmen a diakritiku.
Samostatná skupina vybírá napříč třídami svého školního roku; skupina v dělení
jen ze zdrojové třídy. Výběr zahrnuje aktivní účty s platným zařazením k datu.

`POST /api/v1/school/teaching-groups/from-filter` vytvoří explicitní skupinu
a její členství najednou. Tělo obsahuje `group` ve formátu běžného založení
skupiny, `filters` se stejnými filtry jako náhled a volitelné `valid_to`:

```json
{
  "group": {
    "school_year_id": "ddf14a2a-a29e-4424-af65-f486af36f680",
    "name": "Dívky napříč třídami",
    "membership_mode": "explicit"
  },
  "filters": { "on_date": "2026-10-01", "gender": "female" }
}
```

`POST /api/v1/school/teaching-groups/{id}/memberships/from-filter` naplní
existující explicitní skupinu. Přijímá `filters` a volitelné `valid_to`.
Obě operace zpracují celý výběr; stránkovací parametry v těle nejsou povolené.
Vrací `group`, nově vytvořená `memberships` a `skipped_student_ids` pro žáky,
kteří už jsou k `on_date` členy. Existující členství se neprodlužují ani nemění.
Při `exclude_members=true` nejsou stávající členové součástí výběru ani seznamu
přeskočených. Prázdný výběr při naplnění nic nezmění; založení nové skupiny
z prázdného výběru vrátí 422.

Členství má původ `manual`, začíná na `filters.on_date` a končí na `valid_to`
(výlučně), jinak koncem školního roku. U dělení se výchozí konec omezí také
koncem zařazení do zdrojové třídy. Filtry jsou jednorázový výběr, pozdější změny
údajů žáka členství automaticky neupravují. Obě operace vyžadují `school.manage`
a ověřují role žáků, intervaly, překryvy a publikované rozvrhy. Zápis skupiny,
všech členství a auditu probíhá v jedné transakci; konflikt vrátí celou dávku zpět.

## Vlastní týdenní cyklus

`teaching_cycle_weeks` pojmenovává typy týdnů. Jejich `position` je pořadí
zobrazení. Skutečné opakování určuje `teaching_cycle_steps`: souvislá posloupnost
od 1 a kladné `duration_weeks`. Délka cyklu je součet délek kroků.
Například kroky A na 2 týdny a B na 1 týden dávají A,A,B,A,A,B.
Stejný typ může být ve více krocích, například A,B,A,C.

Začátek prvního kroku je `teaching_plans.cycle_anchor_monday`. Výpočet funguje
i pro týdny před kotvou. Změna kroků nebo kotvy přepočítá automatické řádky
kalendáře návrhu. `is_override=true` zachová ručně zvolený konkrétní týden a
neposune další fáze. Výjimka výukového dne nepřerušuje cyklus. Publikovaný plán
se neupravuje; nejprve se naklonuje do nového návrhu.

## Migrace

Startup spouští společný migrační postup v `packages/core-api/bod_core/migrations.py`. Staré
databáze nejprve projdou historickým převodem; další revize se evidují
v `bod_modules`. Účty, relace, audit a původní rozvrhová data se zachovávají.
PostgreSQL navíc vynucuje intervalové EXCLUDE constraints a ochranu zmrazených
závislostí pomocí triggerů. První instalace vyžaduje možnost vytvořit rozšíření
`btree_gist`, případně jeho předchozí instalaci správcem databáze do `public`.

Migrace `20261102_06_rooms_permission` převádí stávající ruční přidělení
oprávnění správy místností na `rooms.manage`.

## Kontrakt a chyby

Přesné vstupy a jejich limity jsou v [OpenAPI](schema/openapi.json), generovaném
z FastAPI. Kontrakt a validační odpovědi ověřuje `tests/test_http_validation.py`.
Při PATCH vynechané pole zachová hodnotu; `null` je povolené pouze tam,
kde ho schéma přijímá. Oprávnění, existence záznamů a doménová pravidla
se ověřují na serveru.

Neplatné vstupy vracejí HTTP 422 s `error.code: VALIDATION_ERROR` a polem
`error.details`. Každá položka obsahuje `location`, `message` a `type`;
zaslané hodnoty ani tělo požadavku se v chybě nevracejí. Doménové chyby
používají `error.message` a mohou `details` vynechat.

Instalaci, generování klienta a spuštění popisuje [vývoj](../../docs/content/development/setup.md),
rozsah sad včetně PostgreSQL/Redis integrací a regresních scénářů
[testování](../../docs/content/development/testing.md). Provoz školního serveru popisuje
[nasazení](../../docs/content/operations/deployment.md).

## Správa rozvrhů pro editor

`GET /api/v1/timetable/timetable-versions/{id}/overview` vrací úplný přehled
jedné varianty: verzi, plán, typy týdnů, seřazené zvonění, zadání výuky
s názvy skupin, předmětů a učitelů, položky s označením učeben a úvazky.
U každého zadání a typu týdne vrací `required_periods`, `scheduled_periods`
a `remaining_periods`. Kladný zbytek znamená chybějící hodiny, záporný hodiny
navíc. Chybějící úvazek vrací `required_periods` a `remaining_periods` jako `null`;
explicitní nula znamená týden bez výuky. Přehled přidává `revision` pro bezpečný
zápis společného umístění. `editable` popisuje
možnost změny položek varianty, `plan_editable` možnost změny jejího plánu.
Publikovaný plán může být zmrazený i pro další návrh varianty; pro změnu
zadání použij existující operaci klonování.

`GET /api/v1/timetable/timetable-versions/{id}/publication-check` provede
stejnou doménovou kontrolu jako publikování a vrátí `can_publish` a dostupné
nezávislé blokující problémy v `issues` (`code`, česká `message`, doménový
`reason`, typovaný `context`). Po opravě opakuj
kontrolu. Operace nemění rozvrh, audit ani zmrazení závislostí. Výsledek
popisuje aktuální stav dat; publikování jej znovu ověří v transakci.
Oba přehledy vyžadují `timetable.edit`; publikování dál samostatně vyžaduje
`timetable.publish`. `can_publish` vyjadřuje připravenost dat, nikoli oprávnění
aktuálního uživatele publikovat.

Seznamy podporují následující volitelné filtry. Kombinují se pomocí AND a
aplikují se **před** `offset` a `limit`; bez filtrů zůstává původní chování.

| Kolekce pod `/api/v1/timetable` | Filtry |
| --- | --- |
| `teaching-plans` | `school_year_id` |
| `teaching-assignments` | `teaching_plan_id`, `group_id`, `teacher_id` |
| `teaching-cycle-weeks` | `teaching_plan_id` |
| `teaching-assignment-weeks` | `teaching_assignment_id` |
| `timetable-versions` | `teaching_plan_id`, `status` (`draft`, `published`, `archived`) |
| `timetable-entries` | `timetable_version_id`, `cycle_week_id` |
| `time-slots` | `time_grid_id` |

Například `GET /api/v1/timetable/timetable-entries?timetable_version_id=UUID&cycle_week_id=UUID`.
Odpovědi seznamů zůstávají pole; pořadí je stabilní podle primárního klíče.

Přehledy využívají vazby ER modelu mezi `teaching_plans`,
`teaching_assignments`, `timetable_versions`, `timetable_entries`, `time_slots`
a katalogy. Nemění databázové tabulky. Současné rozšíření modelu o cykly týdnů
zůstává zachované: hodinové úvazky jsou v `teaching_assignment_weeks`, nikoli
v jednom `weekly_periods` na zadání, a položky nesou `cycle_week_id`.

Testy těchto rozšíření lze spustit z kořene repozitáře:
`uv run python -m pytest tests/api/domain/test_timetable_management.py --no-cov`.
Používají izolované databázové fixtures ze společné backendové sady.

## Dokončené postupy třídnice a suplování

- `GET /admin/user-directory` vyžaduje `users.manage` a vrací `{items, total}`.
  Přijímá `offset`, `limit` (1–100), `search`, `active` a `role`; `role=none`
  vybírá účty bez přiřazené role. Hledání ignoruje velikost písmen i českou
  diakritiku v username, zobrazovaném jménu, jménu, příjmení a e-mailu.
  Všechna hledaná slova musí odpovídat některému z těchto údajů. Filtry se
  aplikují před stránkováním a `total` je počet po filtrech.
- `GET /classbook/lessons/{id}` vrací zápis, historický seznam účastníků,
  jejich jména a docházku. Učitel čte vlastní hodinu, správce všechny. Žák a
  propojený rodič vidí jen podepsanou hodinu a své účastníky. Pole `note` je
  interní: veřejné přehledy je vracejí jako `null`.
  `my-lessons` i detail vlastní hodiny jsou dostupné také učiteli s pouhým
  `attendance.mark`, včetně vlastních návrhů. Tento přístup vrací `note` hodiny
  i docházky jako `null`; interní poznámky vyžadují `classbook.read` učitele
  nebo `classbook.manage`. Ostatní oprávnění a rozsah hodin se nerozšiřují.
- `PUT /classbook/lessons/{id}/attendance` přijímá `records` (1–500 položek)
  a uloží celou dávku atomicky. Duplicitní žáci a žáci mimo seznam se odmítnou.
  Celá absence má délku hodiny; vynechané `missed_minutes` ji automaticky doplní.
- `DELETE /classbook/lessons/{id}` odstraní vlastní prázdný návrh i s odvozenými
  účastníky. Zápis s docházkou a podepsanou výuku nelze smazat.
- `GET /classbook/excuse-inbox` stránkuje otevřené žádosti s položkami čekajícími
  na rozhodnutí přihlášeného třídního učitele. Vyžaduje `attendance.excuse`.
  Každá žádost obsahuje také `student_name`, `pending_count`, `starts_at` a
  `ends_at`. Počet i nejčasnější začátek a nejpozdější konec zahrnují výhradně
  čekající položky, které smí přihlášený uživatel rozhodnout.
  `GET /classbook/excuse-requests/{id}`
  vrací oprávněnému žadateli nebo učiteli detail položek, absencí a rozhodnutí.
  Učitel v detailu vidí pouze položky, ke kterým má vztah třídního učitele.
- `POST /classbook/excuse-requests/{id}/decide` vyžaduje `attendance.excuse`.
  Přijímá `record_ids` (1–100 unikátních ID docházky), `decision` (`approved`
  nebo `rejected`) a volitelnou `note`. Všechny položky musí patřit otevřené
  žádosti, čekat na rozhodnutí a spadat do rozsahu přihlášeného uživatele.
  Rozhodnutí, změny docházky, uzavření žádosti i audit se uloží atomicky;
  chyba jediné položky vrátí celou dávku zpět. Odpověď je pole rozhodnutých
  položek. Endpoint `/excuse-requests/{id}/items/{record_id}/decide` pro jednu
  položku zůstává dostupný a používá stejnou transakční logiku.
- `GET /classbook/my-children` vrací identifikátory a jména propojených dětí.
- `my-lessons` a `my-attendance` podporují `date_from`, výlučný `date_to`,
  `offset` a `limit`. Docházka žáka se zveřejní až s podpisem hodiny.
  `my-excuse-requests` podporuje stránkování a filtr `status`.

`PATCH /classbook/lessons/{id}` i obecný PATCH zápisu vyžadují
`expected_updated_at` z posledního načtení. Oprava podepsaného zápisu navíc
vyžaduje `classbook.correct` a `correction_reason`; důvod se ukládá do auditu.
Identitu, termín a stav zápisu nelze poslat běžným PATCH. Založení mimořádné
výuky vyžaduje vlastní zadání pro předmět a skupinu nebo `classbook.manage`.
Překryv vlastního učitele nebo skupiny se odmítne.

PATCH položky rozvrhu vyžaduje `expected_state`, tedy úplný naposledy načtený
objekt položky včetně `id`. Zastaralý stav vrátí 409; klient musí načíst aktuální
data. Pouhé opakování požadavku nesmí přepsat mezitím uloženou změnu.

`GET /timetable/schedule` obsahuje také názvy skupin, předmětů, učitelů a učeben,
původní termín, učitele a místnost a `change_type`. `include_cancelled=true`
zahrne zrušené hodiny; výchozí chování je dál vynechává. Rozsah se uplatní při
rozvíjení rozvrhu a zohlední i hodiny přesunuté z jiného období.
`unresolved_reasons` označuje nedostupného učitele nebo místnost. Nedostupnost
lze uložit před vyřešením suplování; nová publikace stále vyžaduje její vyřešení.
Změna konkrétní hodiny ověřuje dostupnost jejího výsledného obsazení. Zadání
s požadovaným typem místnosti nelze publikovat bez přiřazené učebny.

Nové instalace mají provozní oprávnění třídnice u výchozích rolí. Existující
ručně upravené role se nepřepisují. Vlastní roli lze přes API přiřadit
`school_role_code` (`student`, `parent`, `teacher`); identita určuje školní
vztahy, oprávnění dál pocházejí výhradně z aktivní role. Oprávnění
`timetable.generate` bylo odstraněno, protože generátor není implementovaný.
Preference se vyhodnocují v diagnostice; graf vzdáleností zůstává starším podkladem. Generátor rozvrhu není implementovaný.

Migrace `20261113_07_annual_intervals` ohraničí dříve otevřená zařazení,
členství a verze rozvrhu koncem jejich školního roku. Nové zápisy používají
stejné pravidlo. `20261113_08_domain_locks` odděluje sdílený autorizační zámek
od zámku školních dat; nezávislé zápisy třídnice používají vlastní zámky hodin.
Změny rolí zůstávají exkluzivní vůči probíhajícím zápisům.
`20261113_09_role_scopes` přidává školní identitu vlastních rolí a odstraňuje
neimplementované oprávnění generování. Všechny kroky jsou transakční.

Změna katalogových údajů nevyhodnocuje historickou výuku podle současné
kapacity nebo aktivity místnosti. Kontroly budoucí výuky zůstávají zachované.

## Diagnostika a pravidla ručního plánování

`GET /api/v1/timetable/timetable-versions/{id}/diagnostics` vyžaduje
`timetable.edit`. Vrací `publication` se stejným výsledkem jako
`publication-check`, seznam `issues` a `soft_penalty` (nižší je lepší).
Nic nezapisuje, nepřesouvá ani nezamyká. Návrh bez platnosti se posuzuje
v hranicích školního roku; publikace nadále vyžaduje začátek platnosti.

Tvrdé kontroly zahrnují úvazky podle typu týdne, členy a termíny
synchronizačních bloků, kolize učitelů, místností, skupin i konkrétních žáků,
nedostupnosti, typ a kapacitu učebny, úplnost dělení a požadovanou délku
navazující výuky. Povinná chybějící učebna je chyba, ostatní chybějící učebny
a prázdné skupiny varování. Poškozené vazby položek vracejí `entry_integrity`;
konkrétní výuka se v takovém případě nerozvíjí. Přehled přesto zůstane čitelný.
Změna rodičovského plánu či zvonění nesmí zanechat neplatné vazby položek.
Plánu se zadáním výuky, variantami nebo ručními kalendářními výjimkami nelze
změnit školní rok; pro jiný rok založ nový plán. Prázdný návrh lze přeřadit.

Kolize se počítají po skutečných datech včetně cyklu, kalendářních výjimek,
časově platného členství a suplování. `publication` zachycuje dostupné nezávislé
nálezy celkových pravidel včetně platnosti a rolí; `issues` není vyčerpávající
seznam všech publikačních pravidel. Historické kontroly učeben v diagnostice
popisují současný katalog. Změny členství chrání také historické kolize osob,
ale současné kapacity učeben se při takové změně neaplikují zpětně.

Problém má stálý `code`, `severity`, českou `message`, dotčená `entry_ids`,
`teaching_assignment_ids` a podle druhu identitu učitele, místnosti, bloku,
dělení či žáků. Opakování stejného problému se slučují: `first_date` je první
konkrétní datum, `occurrences` počet výskytů a `shared_student_count` nejvyšší
počet společných žáků. Měkké porušení může mít `preference_id`, váženou
`penalty` a textové `recommendation` k ruční úpravě. Součet `penalty` všech
problémů je `soft_penalty`; při sloučení se penalizace sčítají. Počty učitelů
a jednotlivých žáků se u scope `both` záměrně sčítají. Samotná diagnostika
termíny nehledá; k tomu slouží samostatné `placement-recommendations`.

### Preference

Stávající CRUD `/timetable/timetable-preferences` ukládá preference jedné
verze. `weight` je celé číslo 0–1 000 000, nula vyhodnocování vypne. Parametry
se ověřují i při PATCH proti výslednému stavu; neznámé klíče, chybné typy,
časová pásma v místním čase a neplatné vazby se odmítnou. Osobní preference
vyžaduje existujícího učitele; kabinet existující aktivní místnost. Vazba na
kabinet patří konkrétní variantě rozvrhu a při klonování se zachová. Dodatečně
odstraněné vazby či neplatná starší konfigurace se hlásí jako
`preference_invalid`, nikoli chybou serveru.

| `code` | `parameters` a výchozí hodnoty | Vyhodnocení |
| --- | --- | --- |
| `minimize_gaps` | `scope`: `teacher`, `student` nebo `both` (výchozí), `max_gaps`: 0 | Počet neobsazených slotů zvonění mezi první a poslední výukou osoby; běžné přestávky nejsou mezery. |
| `avoid_late_ends` | `scope`: `both`, `latest_end`: `15:00` | Pozdní konec osoby v konkrétním dni. |
| `spread_subjects` | `min_day_distance`: 2 (1–6), `max_periods_per_day`: 2 (1–16) | Seskupuje stejný předmět skupiny napříč zadáními v konkrétním kalendářním týdnu; penalizuje koncentraci a malé odstupy dnů. Zadaná délka odborného bloku může zvýšit denní limit. |
| `teacher_time` | povinné `teacher_id`, volitelné `earliest_start`, `latest_end`; `preferred_days`: [1,2,3,4,5] | Výuka mimo preferované dny a časové okno. |
| `prefer_near_office` | povinné `teacher_id`, `office_room_id`; `max_distance`: 200 | Preferuje stejné patro a vzdálenost středů místností v jednotkách půdorysu. Jiné patro je porušení. Bez polohy se vrátí upozornění s nulovou penalizací. Nejde o výpočet průchozí trasy. |
| `prefer_home_room` | prázdný objekt nebo `null` | Využití některé kmenové místnosti skupiny. |
| `minimize_transfers` | `scope`: `both` | Počet změn přiřazených učeben mezi navazujícími hodinami osoby. |
| `teaching_time` | právě jedno `teaching_assignment_id`, `subject_id`, `group_id`; volitelné `earliest_start`, `latest_end`, `preferred_days` | Časové přání konkrétní výuky. |
| `prefer_room` | právě jedno `teaching_assignment_id`, `subject_id`, `group_id`; povinné `room_id` | Preference konkrétní učebny. |

Příklad: `{"timetable_version_id":"UUID","code":"teacher_time","weight":3,
"parameters":{"teacher_id":"UUID","earliest_start":"08:55",
"latest_end":"14:00","preferred_days":[1,2,4]}}`.
Měkké preference ani jejich nenulová penalizace neblokují publikaci a nikdy
samovolně nepřesunují ručně zadané hodiny. Zrušená výuka se nehodnotí.

### Ročníky, odborné hodiny a pořadí plánování

Třídy mají volitelný explicitní `grade_level` (1–13); neodvozuje se z názvu.
Předměty mají `is_vocational` (výchozí false). Zadání výuky mají
`consecutive_periods` (1–16, výchozí 1) a volitelný
`preferred_start_position` (kladná pozice zvonění). První pole vyžaduje
násobky požadované délky navazujících slotů v jednom dni a typu týdne;
nevyhovující šablona blokuje publikaci. Druhé je měkké doporučení začátku
nejdříve v uvedené hodině (`preferred_start`, jednotková penalizace za každou
pozici před preferovaným začátkem). Délku a začátek zadává správce explicitně,
nevymýšlejí se pouze podle názvu nebo označení odborného předmětu.

`GET /timetable/timetable-versions/{id}/planning-priorities` vyžaduje
`timetable.edit` a vrací úplný seřazený seznam zadání s `rank` a českými
`reasons`. Řadí podle vyššího známého ročníku, synchronizovaných hodin,
menšího počtu vhodných učeben, odborného předmětu a delšího bloku; shody
rozhoduje UUID. Neznámý ročník je až za známými. U smíšené explicitní skupiny
se použije nejvyšší známý ročník z členství během platnosti verze. Vhodnost
učebny znamená aktivitu, typ a kapacitu pro největší platný počet žáků;
nezaručuje časovou dostupnost ani bezkolizní umístění. To je doporučené pořadí
ruční práce, nikoli generátor rozvrhu.

### Kandidáti skupin a úplnost dělení

`GET /school/teaching-groups/{id}/candidates?on_date=2026-09-01` vyžaduje
`school.manage`. Vrací aktivní účty žáků s platným zařazením ve školním roce
skupiny, jména, třídu, obor, zaměření a `is_member`. Volitelné filtry `q`
(hledá ve jménu i username, bez ohledu na velikost písmen a diakritiku),
`class_id`, `study_field_id`, `specialization_id`, `exclude_members`, `offset`
a `limit` (1–100, výchozí 50) se kombinují před stránkováním. U dělení je
zdrojová třída povinným omezením; u celé třídy se použije její zdroj. Samostatná
explicitní skupina může vybírat z více tříd. Řazení je stabilní podle příjmení,
jména, username a UUID. Datum musí spadat do školního roku a platnosti dělení.

`GET /school/group-divisions/{id}/completeness` s `school.manage` vrací
`complete` a vadné intervaly s `missing_student_ids`, `extra_student_ids`,
`duplicate_student_ids`, `group_count`. Posuzuje každou změnu členství nebo
zařazení od začátku dělení do konce školního roku. Volitelné `date_from` a
výlučné `date_to` rozsah zúží. Dělení vyžaduje alespoň dvě výsledné skupiny
a každého žáka zdrojové třídy právě v jedné skupině. Návrh smí být průběžně
neúplný; publikace ověřuje všechna použitá dělení po celou platnost verze,
včetně budoucích příchodů žáků. Následné změny evidence se znovu projeví
v diagnostice; při příchodu žáka je nutné doplnit jeho členství v dělení.

### Synchronizované suplování

Samostatný POST/PATCH/DELETE suplování nesmí rozpojit termíny členů bloku:
částečné přesunutí či zrušení vrací 409 a vrátí změnu včetně auditu zpět.
Výměna učitele či místnosti při zachování společného času je možná, pokud
projde běžnými kontrolami. Diagnostika také odhaluje dříve uložené rozpojené
bloky (`block_substitution`).
Smazání suplování znovu ověří dostupnost učitele a učebny i požadavky na
obnovenou výuku. Neplatný návrat odmítne a zachová změnu i dosavadní audit.

`POST /timetable/lesson-changes/batch` s `timetable.substitute` přijímá
`{"changes":[...LessonChangesCreate]}` (1–100 unikátních konkrétních hodin).
Změny vytvoří nebo úplně nahradí existující změnu dané hodiny a teprve poté
zkontroluje výslednou synchronizaci, kolize, nedostupnost a učebny. Nejde o
PATCH: vynechané náhrady se při nahrazení vymažou. Selhání jediné položky
vrátí celou dávku i audit zpět. Pro přesun společného termínu pošli všechny
jeho členy. Pro návrat na původní termín lze všem členům dávkově nastavit
`replacement_date` a `replacement_time_slot_id` na původní hodnoty.

### Migrace a ověření

Migrace `20261203_11_timetable_planning` transakčně doplňuje sloupce a CHECK
constraints; zachovává existující školní data. Stávající ročníky zůstanou
`null`, předměty neodborné a délka zadání 1. Nová dočasná hesla mají 16 znaků
místo 32, generují se ze 12 náhodných bajtů (96 bitů). Zkrácení platí pro nově
vydaná hesla včetně resetů; existující hesla se nemění. Povinná změna hesla,
hashování a omezení pokusů o přihlášení zůstávají zachované.

Regresní scénáře jsou v `tests/api/domain/test_timetable_audit.py` a
`tests/api/domain/test_timetable_planning.py`: souběh tří zaměření ze dvou
zdrojových tříd, tvrdá i měkká pravidla, intervalová úplnost dělení, filtrování
před stránkováním, atomické suplování, oprávnění, neměnnost diagnostiky a
opakovaná migrace starého schématu na PostgreSQL.

## Typy učeben při plánování rozvrhu

Požadavek na typ učebny se zadává přes `required_room_type_code` u zadání
výuky (`teaching-assignments`). Kód odkazuje na katalog `/rooms/room-types`;
`null` dovoluje libovolný typ. Při POST i PATCH položky rozvrhu backend odmítne
přiřazenou učebnu jiného typu (HTTP 422). Rozpracovaný návrh může mít učebnu
nevyplněnou, ale s požadovaným typem jej nelze publikovat. Publikování,
diagnostika a kontrola skutečné výuky po suplování používají stejné pravidlo.

`GET /api/v1/timetable/timetable-versions/{version_id}/teaching-assignments/{assignment_id}/suitable-rooms`
vrací aktivní učebny odpovídající požadovanému typu a kapacitě. Kapacita musí
stačit pro nejvyšší počet žáků ve skupině během celé platnosti varianty,
včetně budoucích změn členství; varianta bez dat používá školní rok. Zadání
musí patřit do plánu varianty. Endpoint vyžaduje `timetable.edit`, řadí podle
kódu a ID a stránkuje až po filtrování (`offset`, `limit`, nejvýše 100).
Prázdný seznam znamená, že vhodná učebna není k dispozici; nedochází k náhradě
jiným typem. Stejný výběr používá `planning-priorities` pro počet vhodných učeben.

Výběr poskytuje podklady pro ruční plánování rozvrhu.
Obsazenost a nedostupnost v konkrétním termínu musí plánovač ověřit zvlášť;
existující kontroly kolizí a publikování zůstávají platné. Databázová migrace
není nutná, používají se existující typy a požadavky zadání.

## Volitelné pohlaví v profilu

API uživatelů podporuje volitelné `gender`: `female`, `male`, `other` nebo
`null`. Stávající klienti jej mohou při vytváření i úpravách vynechat; nový
účet pak má `null`, PATCH zachová dosavadní hodnotu. Explicitní `null` údaj
vymaže. Migrace `20261204_12_student_gender` doplní nullable sloupec a CHECK
constraint; existující účty a přihlašování zůstanou zachované. Tyto změny
nevyžadují úpravy frontendu, výběr vhodných učeben je samostatný endpoint API.

## Bezpečné plánování rozvrhu, první etapa požadavků z 8. 12. 2026

Tato část popisuje základ API-021 až API-025 a atomický cyklus API-007.
Navazující implementace níže přidává běhy generátoru, analýzu, porovnání,
náhledy, suplování, školní postupy a samostatné API dalších agend.
Frontendové obrazovky se nemění. Stav implementace a neověřené části jsou
uvedeny na konci dokumentu; samotná existence endpointu nepotvrzuje splnění
všech akceptačních podmínek předání.

### Revize a opakování příkazů

`overview`, `diagnostics`, náhled cyklu a doporučení vracejí `revision`.
Je to neprůhledný SHA-256 otisk vstupů školního plánování, včetně členství,
kalendáře, úvazků, učeben, nedostupností, zámků a preferencí. Změna jiného
plánu nebo skupiny může otisk také změnit. Hesla, relace ani audit do otisku
nevstupují. Samotné přihlášení jej nemění.

Nové měnící operace vyžadují `expected_revision` a klientem vytvořené UUID
`command_id`. Server pod existujícím autorizačním a školním zámkem znovu
ověří aktuální práva, revizi i výsledný stav. Úspěšnou odpověď uloží do
`timetable_commands` ve stejné transakci jako data a audit. Opakování
stejného příkazu stejným účtem vrátí původní odpověď včetně původní revize;
nevytvoří další záznamy ani audit. Taková odpověď není novým načtením dat.
Záznam příkazu přetrvá restart aplikace a API jej nedovoluje upravovat.

Stejné `command_id` s jiným cílem nebo obsahem vrací HTTP 409 s
`error.reason=idempotency_key_reused`. Zastaralá revize vrací HTTP 409,
`reason=stale_revision` a `context.expected_revision`, `current_revision`,
`target_id`. Po novém načtení a kontrole změny použij nové `command_id`.
Chybná operace neukládá úspěšný výsledek příkazu. Stávající PATCH položky
s `expected_state` nyní při konfliktu vrací `reason=stale_entry` a typově
odpovídající `context.current` a `context.expected`.

### Společné nastavení týdnů a cyklu

`GET /api/v1/timetable/teaching-plans/{plan_id}/cycle` vrací kotvu, úplné
typy týdnů, kroky, kalendář a revizi. `PUT` stejné cesty nahradí celé
nastavení atomicky:

```json
{
  "command_id": "UUID",
  "expected_revision": "REVISION",
  "cycle_anchor_monday": "2026-09-07",
  "weeks": [{"code": "A", "name": "První týden"}, {"code": "B"}],
  "steps": [{"week_code": "A", "duration_weeks": 2}, {"week_code": "B"}]
}
```

Pozice určuje pořadí v poli. Existující týden se dohledá podle `id`, nebo
podle dosavadního kódu. Při přejmenování pošli jeho `id`; školní vazby se
tak zachovají. Duplicitní kódy, cizí identity, nepondělní kotva nebo krok
s neznámým kódem se odmítnou. Používaný typ týdne ani typ s ruční kalendářní
výjimkou nelze odstranit (`cycle_week_in_use`). Server přegeneruje pouze
automatický kalendář a zachová ruční výjimky. Selhání vrátí zpět i kotvu,
týdny, kroky, kalendář a audit. Zmrazený plán se odmítne (`plan_frozen`).

### Doporučení času a učeben

`POST /api/v1/timetable/timetable-versions/{version_id}/placement-recommendations`
je čtecí operace s tělem:

```json
{
  "teaching_assignment_id": "UUID",
  "cycle_week_id": "UUID",
  "moving_entry_ids": [],
  "limit": 10,
  "max_evaluations": 100
}
```

Server automaticky zahrne všechny členy synchronizačního bloku daného
typu týdne a hledá společný běh navazujících hodin s jednotlivými učebnami.
Bez `moving_entry_ids` doplní jeden běh do zbývající dotace. Pro přesun
pošli stejný počet celých navazujících hodin každého člena. Zamčené položky
zůstávají chráněné. Doporučení nic nezapisuje, neaudituje ani nepublikuje.

Každý kandidát obsahuje úplné `replacements` pro následné uložení,
`soft_penalty`, změnu proti původní variantě `penalty_delta`, rozklad
`score_breakdown` s váhami a jednotkami, důvody a počet ověřených konkrétních
hodin. Kontroly používají stejná pravidla jako diagnostika a skutečné
umístění, včetně publikované výuky. Záměrně se nenabízí termín, který nemá
žádný výukový den v posuzované platnosti. Bez dat platnosti se posuzuje
školní rok.

`scope` uvádí výlučný interval, všechna zadání, ověřená a nepodporovaná
pravidla. Minimální doby přesunů mezi konkrétními učebnami podporuje níže popsaná
evidence `/rooms/transfer-times`. Nezadané směry ani skutečnou průchodnost
trasy server neodhaduje. Neznámé
složení skupiny není důkaz disjunkce: prázdná skupina nebo souběh s neznámým
složením označí kandidáta jako neúplně ověřeného. `verification_complete`
platí jen pro `scope.checked_rules`; nepodporovaná pravidla negarantuje.

Hledání má nejvýše 1 000 vyhodnocení a mezi kandidáty kontroluje časový
rozpočet 5 sekund; právě probíhající kontrolu nepřerušuje. Vrací nejvýše 50
nejlepších nalezených možností. `search_complete=false` a `termination_reason`
rozlišují limit vyhodnocení a času. Prázdný výsledek při dosažení limitu
nedokazuje neproveditelnost. Rozpočet není výkonnostní garance pro libovolně
velkou školu ani asynchronní generátor. Doporučení pracuje nad konzistentním
čtecím snímkem a po dobu kontroly drží sdílený školní zámek.

### Atomické uložení a přesun společného bloku

`POST /api/v1/timetable/timetable-versions/{version_id}/placements` přijímá:

```json
{
  "command_id": "UUID",
  "expected_revision": "REVISION",
  "replacements": [{
    "teaching_assignment_id": "UUID",
    "cycle_week_id": "UUID",
    "terms": [{"day_of_week": 1, "time_slot_id": "UUID", "room_id": "UUID"}]
  }]
}
```

Každá položka je úplnou náhradou rozvržených termínů jedné dvojice zadání
a typu týdne. Vynechané dvojice zůstávají zachované; prázdné `terms` odstraňují
všechny jejich nezamčené hodiny. Dávka může obsahovat více týdnů a bloků.
U synchronizované dvojice musí obsahovat všechny členy bloku daného týdne
(`block_incomplete`). Podporuje 1 až 1 600 dvojic, každou nejvýše se 112 termíny.

Server ověří konečný stav celé dávky: stejné termíny členů, individuální
učebny, délku navazující výuky, dotace, dostupnost, kapacitu, skutečná časová
členství a kolize včetně publikované výuky. Rozpracovaná dotace smí zůstat
nenaplněná; nesmí být překročena. Změna uzamčené položky vrací `entry_locked`,
zásah do uložené konkrétní výuky `existing_occurrences`. Ostatní blokující
nálezy jsou v `placement_invalid` a `context.issues`. Vše uspěje v jedné
transakci, nebo se nic nezmění. Toto API nezpřístupňuje změny publikované
historie ani suplování. Všechny nové plánovací endpointy vyžadují
`timetable.edit` a dosavadní ochranu měnících požadavků.

### Preference, publikování a migrace

Unikátnost `(timetable_version_id, code)` nahrazuje běžný index. Lze uložit
více pravidel stejného typu pro různé učitele i výuku. Každé se vyhodnotí
nezávisle a jejich vážené penalizace se sčítají. Nové `teaching_time` a
`prefer_room` vyžadují právě jeden cíl: zadání ve stejném plánu, předmět
nebo skupinu stejného školního roku. Časové okno má stejné místní časy a
preferované dny jako `teacher_time`. `prefer_room` vyžaduje konkrétní aktivní
`room_id`. Měkké porušení vrací `preference_weight`, `violation_units` a
dotčená zadání. Nenulová penalizace neblokuje publikaci. Při klonování se
odkaz preference na zadání přepojí na nové zadání.

Nula v `teaching-assignment-weeks.periods` výslovně zakazuje výuku pro daný
typ týdne; chybějící řádek znamená nezadáno. Publikace požaduje explicitní
dotaci pro všechny typy týdnů každého zadání. Nulu nelze nastavit přes již
uložené položky žádné varianty; nejdřív je vypořádej. Členové společného bloku
musí mít v jeho týdnu stejnou dotaci, včetně společné nuly.

`publication-check` i `/publish` používají společný sběr nálezů. Nález
zachovává `code/message` a přidává stabilní `reason` a kontext prostředku,
záznamu, pole, týdne, zadání, položek, osob a konkrétního data. Nezávislé
kontroly pokračují po nalezené chybě; rozvíjení konkrétní výuky se přeskočí
při neplatných vazbách položek. Zamítnuté publikování vrátí stejné nálezy
v `error.context.findings`; OpenAPI popisuje tento kontext i pro HTTP chyby.

Modulová migrace rozvrhu na revizi 3 odstraní pouze starý kladný CHECK,
přidá nezáporný CHECK, nahradí unikátnost preferencí indexem a založí tabulku
příkazů. Používá existující transakční migrační mechanismus vlastníka.
Nemění dřívější úvazky, nedoplňuje chybějící řádky odhadem a nepřepisuje
publikovanou historii. Při dalším publikování nebo klonování doplň chybějící
dotace explicitně. OpenAPI a generovaný klient zahrnují nové DTO i nullable
nezadanou dotaci v přehledu.


## Rozšíření API podle předání a dodatku z 8. 12. 2026

Všechny cesty v této části začínají `/api/v1`. Nové zápisy používají stávající
RBAC, ochranu Origin, audit a transakce. `command_id` je UUID klienta; patří
konkrétnímu účtu a obsahu příkazu. Opakování vrací uložený výsledek. Změny
s revizí se při konfliktu odmítnou; po nové kontrole je potřeba nový příkaz.
Pro nové samostatné agendy ukládá společná infrastruktura příkazy do
`core_commands`. Výsledky nejsou veřejně přístupné podle znalosti UUID.

### Analýza a připravenost

- `GET /timetable/timetable-versions/{id}/analysis`: skutečné termíny v intervalu
  `date_from`, `date_to` s výlučným koncem, rozsah `school`, `class`, `group`,
  `teacher` nebo `room` a příslušné `entity_id`. Metriky mají kód, jednotku,
  hodnotu, jmenovatel, váhu, penalizaci, stav a odkazy na hodiny a zadání.
  `cycle_workload_coverage` výslovně označuje opakující se typ týdne; není
  počtem skutečných hodin za období. Okna počítají volné výukové sloty,
  nikoli běžné přestávky. Žáci se deduplikují podle ID a členství k datu.
- `complete` a `data_gaps` oddělují neúplné podklady od nulového porušení.
  Seznam metrik stránkují `offset`, `limit`; obsahuje `total_metrics`.
  Nálezy mají samostatné stránkování `issue_offset`, `issue_limit` (1–100),
  celkový počet je `total_issues`. Kontroly používají celé vybrané období;
  starší první výskyt téhož problému neskryje jeho pozdější výskyt.
  Preference používají společný výpočet diagnostiky a generátoru. Skóre
  platí pro uvedené období a `scoring_signature`; nemá obecnou srovnatelnou
  škálu. Výpočet kapacity učeben odečítá nedostupnosti a známé rezervace.
- `GET /timetable/timetable-versions/{id}/readiness`: chybějící dotace,
  dělení, složení skupin, čas učitelů, součet kapacit vhodných učeben
  a společná okna bloků. `proven_shortage` je dílčí nutná podmínka,
  `verified_bound` pouze ověřená mez. `incomplete` označuje chybějící data
  a `not_proven` neověřenou kombinaci. `feasibility_proven` je vždy false.
  Celý rozvrh tím není prokázaný. Časy přesunů a kvalifikace se posuzují
  podle výslovně uložených podkladů popsaných níže. Společná okna vracejí
  i `consecutive_start_terms` a požadovanou délku; současné rozdělení učeben
  a proveditelnost celé školy tím nejsou prokázané.

### Náhled, výměna a vrácení operace

`POST /timetable/timetable-versions/{id}/change-previews` přijímá
`expected_revision` a úplné `replacements` stejně jako `/placements`.
`PlacementTerm.entry_id` uchovává identitu přesouvané hodiny. Díky posouzení
konečného stavu lze prohodit dvě hodiny bez mezilehlé kolize. Náhled ukládá
původní a výsledné pozice na 15 minut; samotný rozvrh nemění. Vrací kolize,
osoby v dotčeném rozsahu, změnu skóre a typované rozdíly jednotlivých metrik.

`POST /timetable/change-previews/{id}/apply` přijímá `command_id` a revizi,
kontroluje autora, expiraci i aktuální vstupy a znovu provede validaci.
`GET /timetable/timetable-versions/{id}/operations` stránkuje vlastní operace.
Přímé `/placements` i potvrzený náhled vracejí `operation_id`.
`POST /timetable/operations/{id}/undo` je nový validovaný příkaz. Porovnává
celý měněný rozsah s výsledkem vlastní operace, obnovuje původní identity,
nepřepisuje cizí změnu a respektuje aktuální zámky a uloženou skutečnou výuku.
Zastaralý náhled, vypršení a konflikt vrácení mají samostatné důvody chyby.

### Snímky a původ kopií

`POST /timetable/timetable-versions/{id}/snapshots` vytvoří neměnný snímek;
`GET` stejné cesty vrací jeho metadata se stránkováním. Snímek zahrnuje
kalendář, zadání, členství, pravidla, místnosti, dostupnosti a pozice. Jeho
čtení nepřibírá pozdější živá data. Vyžadovaný odinstalovaný modul se vrátí
jako konkrétní konflikt, nikoli jako neúplně vypočtený výsledek.
Klonování zaznamená zdroj a kořen kopírovaných identit v `timetable_origins`
a uloží snímek zdroje i nové kopie. Starší kopie nemají domyšlený původ.

`GET /timetable/snapshot-comparison?before_snapshot_id=…&after_snapshot_id=…`
vrací přidání, odebrání a změny polí. Opakované hodiny nepáruje podle názvu
ani podobného času. Metodika nebo období mimo společný rozsah jsou označené
v `comparability_reasons`; neznámý původ hlásí `lineage_unavailable`.
Rozdíly metrik mají vlastní stránkování `metric_offset`, `metric_limit`,
jednotky, hodnoty, stavy a jmenovatele. Počty osob mají výslovný rozsah
`potentially_affected`, tedy osoby potenciálně dotčené změněným podkladem.
Porovnání nic nepřijímá ani nepublikuje.

Pro bezpečné opakování jsou vedle kompatibilních původních operací dostupné
`POST /timetable/timetable-versions/{id}/clone-command` a `/publish-command`.
Vyžadují revizi a identifikátor příkazu a používají stejné doménové služby.
Publikování samostatně vyžaduje `timetable.publish`.

### Běhy generátoru

`POST /timetable/timetable-versions/{id}/generation-runs` vrací HTTP 202
s trvalým ID. Tělo obsahuje `command_id`, `expected_revision`, `mode`
(`fill`, `improve`, `full`), volitelný výběr `teaching_assignment_ids`,
`time_limit_seconds` (1 až 300, výchozí 30) a `node_limit` (1 až 1 000 000).
Hledání běží v samostatném pracovníkovi bez transakčního zámku školy.
Používá uložené vstupy a společný serverový validátor. Zámky a existující
konkrétní výuku zachovává; doplnění části může zahrnout související blok.
Zlepšování uchovává také původní platné řešení, aby nevrátilo horší výsledek.

- `GET /timetable/generation-runs/{id}` vrací stav, pokus, průběh, revizi
  a stránkovaný samostatný návrh s rozdíly a rozkladem skóre.
- `GET /timetable/timetable-versions/{id}/generation-runs` stránkuje běhy.
- `POST /timetable/generation-runs/{id}/cancel` bezpečně požádá o zastavení;
  změna vstupní revize nebrání zastavení. Dříve potvrzený příkaz se neopakuje.
- `POST /timetable/generation-runs/{id}/restart` obnoví přerušený nebo ukončený
  neúspěšný běh nad stejnými vstupy; nejde o pokračování z uloženého uzlu
  hledání. Po ztrátě pracovníka se běh označí `interrupted`.
- `POST /timetable/generation-runs/{id}/accept` ověří dokončený výsledek,
  aktuální revizi a současný validátor. Zápis i audit jsou atomické
  a idempotentní. Přijetí návrh automaticky nepublikuje.

Solver je omezené hledání v Pythonu bez závislosti na OR-Tools. Rozlišuje
`timed_out`, `cancelled`, `failed`, `interrupted`, `infeasible` a `succeeded`.
Neúspěch omezeného hledání navazujících bloků není označen jako důkaz
neproveditelnosti. `infeasible` se používá pouze při vyčerpání podporované
úplné domény jednotlivých hodin. Ověření platí jen pro uvedená pravidla;
nezadané doby přesunů, nedoložené kvalifikace a optimalita skóre nejsou prokázané.
Aktuální ochranné limity jsou 200 zadání, osm typů týdnů a součet počtu
zpracovávaných dvojic zadání/týden a jejich dotací nejvýše 800. Čas a zrušení
se kontrolují mezi kandidáty; probíhající serverová kontrola se dokončí.
Nejde o výkonnostní garanci. Restart, výkon na reálné škole a instalace
Alpine/amd64/arm64/offline vyžadují provozní ověření.

### Suplování a skutečná výuka

`POST /timetable/lesson-changes/preview` posoudí navrženou dávku bez zápisu.
`POST /timetable/lesson-changes/batch-command` používá revizi a příkaz, posoudí celý
výsledný stav a zapíše všechny změny společně. Obě operace vyžadují
`timetable.substitute`. Stejné oprávnění dovoluje materializovat publikovanou
hodinu přes `/timetable/materialize`; běžný učitel materializuje vlastní.
Původní `/timetable/lesson-changes/batch` zůstává kompatibilní cestou bez
revize a příkazu a vrací seznam změn. Nový kontrakt má vlastní cestu, aby jej
nepřekrývala původní obsluha a OpenAPI odpovídalo skutečnému směrování.

`POST /timetable/substitution-recommendations` řadí známé nekolidující
náhrady učitele nebo místnosti podle společných preferencí. Vrací náhled,
důvody a neověřené podmínky. Neznámá kvalifikace není označena za splněnou.
Navržené náhrady jednotlivé hodiny mohou být prázdné, pokud je nutné změnit
celý navazující blok; takový blok lze předat dávkovému náhledu a potvrzení.

Učitel podá návrh vlastní výuky přes `POST /timetable/change-requests`;
oprávnění `timetable.edit` nepotřebuje. Pověřená osoba použije
`POST /timetable/change-requests/{id}/decide`, nebo provede dávku přímo.
Návrh zachová autora, důvod, původní výuku a rozhodnutí. Nevytváří druhé
povinné schvalování pro přímou změnu pověřenou osobou. Při změně podkladů je
potřeba návrh znovu posoudit. Potvrzená změna jedné konkrétní hodiny vytvoří
jednu lokalizovatelnou událost schránky; retry příkazu další nevytvoří.

Třídnice nadále dovoluje vlastní mimořádnou skutečnou výuku. Nové
`POST /classbook/lessons/{id}/link-occurrence` spojuje již zapsanou skutečnost
s konkrétní hodinou jen při shodě času, výuky i historických účastníků.
Docházku nekopíruje. Podepsaná oprava vyžaduje dosavadní oprávnění a důvod.

### Skupiny, import a přechod roku

Filtry kandidátů rozšiřují `class_ids`, `grade_level` a
`excluded_student_ids`. `POST /school/teaching-groups/filter-previews`
a stránkované `GET /school/teaching-groups/filter-previews/{id}` pracují
s celou stejnou množinou. `POST …/{id}/confirm` ověří revizi a 15minutovou
platnost a založí skupinu i členství atomicky. Pohlaví se nikdy neodvozuje
ze jména; použití filtru vyžaduje vyplněnou politiku `users.gender`.

`POST /school/imports/previews` validuje normalizované řádky
`ImportStudentRow` po jednom. `POST /school/imports/csv-previews` navíc
na serveru čte CSV/TSV s výslovným mapováním `columns`, `defaults` a volbou
`comma`, `semicolon` nebo `tab`; vrací i nepřenesené sloupce. Formát externího
systému neodhaduje. Náhled je platný hodinu a import má nejvýše 2 000 řádků.
`POST /school/imports/{id}/confirm` vyžaduje revizi; celek uspěje, nebo se
vrátí zpět. `GET /school/imports/{id}` vrací stav a `/result` stránkuje výsledek.
Identitu drží dvojice zdroj/external_id a vazba na účet. Import nepřepisuje
existující jména ani minulé intervaly. Nové účty vyžadují současně
`users.manage` a standardní školní roli žáka. Heslo se neukládá do plánu,
auditu ani výsledku; správce vydá přístup přes existující reset účtu.

`POST /school/year-rollovers/previews` připraví nové třídy, žáky, skupiny
s děleními a pravidly a podle volby také kopie plánů a úvazků. Výjimky určují
cílovou třídu žáka; `null` znamená absolventa. Opakování ročníku lze vyjádřit
samostatnou cílovou třídou a výjimkou. Přenášejí se žáci zařazení poslední
den zdrojového roku; přesuny do nového roku nemění zdrojové intervaly.
`POST /school/year-rollovers/{id}/confirm` vyžaduje revizi a hodinovou
platnost. `GET …/{id}` zpřístupňuje stav, původní návrh žáků a výsledek.
Potvrzení je jedna transakce. Dělení po individuálních výjimkách vyžadují
novou kontrolu úplnosti; do jiné zdrojové třídy se členství nepřenáší.
Nedochází k automatickému publikování ani k přepisu minulých rozhodnutí.
Přechod roku sám nerozšiřuje rodičovská pověření. Pověření omezené školním
rokem platí nadále jen pro tento rok; správce případně udělí nové. Evidenci
oprávnění a ověřené zletilosti popisuje samostatná část níže.

### Profil, absence a konfigurace

Výchozí PNG profilovku odvozuje lokální generátor verze 1 z UUID účtu.
Vložení účtu přes ORM pokrývá běžné založení, bootstrap i import. Migrace
doplní chybějící URL starších účtů opakovatelně. Bitmapa vzniká při oprávněném
čtení a nepotřebuje soubor v úložišti. Vlastní fotka má dosavadní chování;
její odebrání obnoví generovanou URL. Odpovědi obrázků mají `no-store`.
Obnova databáze obnoví i identitu generovaného obrázku; vlastní fotky
vyžadují zálohu souborového úložiště.

`GET /admin/role-catalog` dovoluje `users.manage`, `school.manage` nebo
`roles.manage` a vrací pouze identitu, název a `school_role_code`.
Nedovoluje spravovat role. `GET /classbook/my-lessons` a detail vlastní
oprávněné výuky vracejí názvy předmětu i skupiny včetně mimořádných hodin.
Popisky se načítají dávkově.

`POST /classbook/absence-notices` vytvoří budoucí oznámení období bez
existujících ID docházky. Podání vyžaduje vlastní dítě/žáka, omezuje překryvy
otevřených oznámení a používá příkaz. Až podpis a skutečný záznam absence
bez přítomnosti se naváže k oznámení; nic samo neomlouvá ani neoznačuje jako
absentujícího. Rozhodnutí dál probíhají po jednotlivých skutečných položkách.
Po skončení období a vyřízení položek může pověřený třídní učitel použít
`POST /classbook/absence-notices/{id}/close`. Dodatečně dopsaná absence po
výslovném uzavření vyžaduje nový běžný postup omluvení. Souhrn
`GET /classbook/attendance-summary` počítá minuty podle dnů nebo předmětů,
odděluje chybějící docházku, omluvené, neomluvené a nevyřízené minuty.

`GET/PUT /system/configuration` poskytuje jazyk školy a IANA časové pásmo
s revizí. Přednost má `users.locale`, potom jazyk školy, nakonec `cs`.
Nové účty bez výslovné volby převezmou jazyk školy. Nový plán a skutečný
zápis uchovávají své časové pásmo, aby změna konfigurace nepřepočítala jejich
historické okamžiky. Intervaly jsou `[od, do)`, místní zvonění nemá offset,
skutečné okamžiky jej vyžadují. Jazyk školy nepřekládá zpětně uložený text.

### Identita, schránka a přílohy

`POST /auth/password-reset/requests` přijímá e-mail a vrací stejnou obecnou
odpověď HTTP 202 pro známou i neznámou adresu. Obnova používá ověřený kontakt,
jednorázový hashovaný token s 15minutovou expirací, limity pokusů a audit.
`POST /auth/password-reset/complete` odvolá relace a u aktivního MFA vyžaduje
také OTP nebo jednorázový obnovovací kód. Ověření kontaktu používá
`POST /auth/contact-verification/requests` a `/complete`. Změna adresy ruší
její ověření. Zprávy doručuje trvalý šifrovaný outbox až po commitu, se třemi
pokusy a obnovou opuštěného doručování. Tělo tokenu není v auditu.

`POST /auth/mfa/enroll`, `/confirm` a `/disable` vyžadují vlastní heslo;
aktivace a deaktivace odvolají relace. Přihlášení podporuje `otp` nebo
`recovery_code`. Obnovovací kódy jsou jednorázové a uložené pouze jako hashe;
vracejí se při aktivaci. `GET /auth/mfa` vrací stav a počet zbývajících kódů.
Vynucení pro správu systému zapíná `REQUIRE_PRIVILEGED_MFA=true`, viz níže. Ztrátu odpovědi s kódy je
nutné vyřešit novým zabezpečeným nastavením po ověření druhým faktorem.

Doručování vyžaduje `SMTP_HOST`, `SMTP_PORT` (výchozí 587), `SMTP_SENDER`
a podle serveru `SMTP_USERNAME`, `SMTP_PASSWORD`. Používá STARTTLS s kontrolou
certifikátu. `CREDENTIAL_ENCRYPTION_KEY` je klíč Fernet; bez něj není dostupné
nastavení MFA ani šifrované doručování tokenů. Klíč patří do chráněné
konfigurace a zálohy spolu s databází, ne do repozitáře. Telefonní ověřování,
školní SSO a školou schválené postupy obnovy privilegované identity nejsou
implementované.

`GET /notifications` vrací pouze vlastní oprávněné zdroje, lokalizovatelné
typy/parametry, nepřečtený počet, pořadový `watermark` a stránkování přes
`before_sequence`. Událost i doručení vznikají v původní transakci, takže
vrácený zápis nevytvoří oznámení. Práva se znovu kontrolují při čtení,
včetně změny rodičovské vazby či členství. `POST /notifications/read` přijímá
`command_id`, `through_sequence` z posledního přehledu; novější zprávy
nepřečte. Jednotlivou zprávu označuje `POST /notifications/{id}/read`.
`GET/PUT /notifications/preferences` spravuje typy událostí. Výchozí retence
je 180 dnů; přečtení není rozhodnutí o zdrojovém úkolu ani právní doručení.

`POST /media/uploads` přijímá binární tělo, `X-Command-ID`, `X-Filename`
a odpovídající Content-Type; `X-Filename` je percent UTF-8. Limit je 15 MiB, povolené jsou PDF, PNG, JPEG
podle signatury a text UTF-8. Dočasný soubor je platný den. `POST /media/links`
jej připojí ke zdroji, který znovu ověří jeho agenda. `GET /media/files/{id}`
kontroluje aktuální práva a vrací vynucené stažení; samotná URL nedává přístup.
`GET /media/links` stránkuje oprávněné přílohy podle zdroje.
`DELETE /media/links/{id}` kontroluje oprávnění ke změně zdroje. Připojení je
idempotentní. Záloha musí zahrnovat databázi i `MEDIA_ROOT/attachments`.

Údržba `uv run --all-packages python -m server.scripts.maintain_records`
uklidí expirovaná oznámení, nepřipojené soubory včetně sirotků po selhání
zápisu, expirované tokeny a doručování. Volba `--backfill-notifications`
doplní schránku z podporovaných auditních událostí v retenčním období.
Spouštění údržby musí zajistit provozovatel; nejde o automaticky nastavenou
systémovou úlohu.

### Samostatné API základů dalších agend

Nové agendy jsou samostatné Python balíčky s manifestem, vlastnictvím tabulek,
RBAC a entry pointem `bod.modules`. Deklarují `web.enabled=false` a nejsou
nabízeny jako existující frontendový plugin. Jejich API lze použít po
instalaci příslušného balíčku a přidělení oprávnění; žádná role nedostává
nová oprávnění automaticky. Zápisy využívají společné příkazy a audit,
přílohy společné core úložiště. Nevyžadují instalaci všech ostatních agend.

| Agenda | První postup přes API |
| --- | --- |
| `communication` | `/communication/conversations`, členové, textové zprávy a historie; `/read` používá pořadové číslo. Odebrané členství ruší přístup včetně příloh. |
| `grading` | `/grading/grades`, publikování, opravy s důvodem, historie a zrušení. Žák/rodič nevidí koncepty. Škála je součástí záznamu. |
| `assignments` | `/assignments`, publikování skupině, odevzdání, opakované pokusy podle pravidla, pozdní odevzdání podle pravidla, zpětná vazba a historie odevzdání. |
| `calendar` | `/school-calendar/events`, pořadatel, časová či celodenní událost, cílové skupiny, změna a zrušení. Událost sama nemění výuku ani docházku. |
| `reservations` | `/reservations/resources`, rezervace intervalů a zrušení. Souběžné zápisy serializuje školní zámek; kontrola počítá maximální souběžnou kapacitu, výuku a nedostupnosti. Bez pokrytí rozvrhem má rezervace `availability_verified=false`. |
| `forms` | `/forms`, neměnné publikované verze, příjemci, termín, odpovědi a oprávněný stránkovaný CSV export. Odpověď je vázaná na konkrétní verzi; retry ji nezdvojí. |

Tyto základy nepokrývají výpočet vysvědčení, tematické plány, moderaci chatu,
právně účinné souhlasy, matriku, platby, inventář ani automatické přeposílání
přístupových práv. Plná distribuce nových API agend ve stávající OCI/offline
sestavě potřebuje samostatné provozní ověření; frontendové balíčky nevznikly.
Před vydáním je také nutné koordinovat verze a závislosti nových API balíčků
s core kontraktem a podporou API-only agend v distribučním sestavení.

### Stav předání a neuzavřené podmínky

Změny zahrnují zdrojový backend, vlastněné migrace, OpenAPI a regeneraci
klienta. Jádro používá migrační revizi 6, rozvrh 5, škola 5, učebny 3 a třídnice 4;
nové samostatné agendy začínají vlastní revizí 1. Migrace zachovávají staré
záznamy a nedoplňují školní rozhodnutí odhadem.

Zbývá provozní a funkční ověření proti PostgreSQL, restartů, souběhu,
reálných školních dat, výkonnostního limitu a instalací Alpine/amd64/arm64
včetně offline závislostí. V této změně nebyly přidány ani spuštěny testy:
projektové AGENTS.md to bez výslovného vyžádání zakazuje. Statická kontrola
nenahrazuje tyto akceptační scénáře. Tato dodávka proto není prohlášením,
že jsou všechny body API-001 až API-031 produkčně hotové.

Další konkrétní podklady a mezery: školou doplněné časy přesunů,
kvalifikace, právní postavení rodičů a údaje o zletilosti, školní SSO
a schválená obnova
privilegované identity, kompletní řízení uchování/výmazu všech osobních
údajů po jednotlivých datových kategoriích, další nespecifikované agendy
a mobilní synchronizace včetně ukládání citlivých dat offline.
`GET /admin/data-policies` a `PUT /admin/data-policies/{dataset}` poskytují školou vyplněný účel, právní titul,
zdroj, příjemce a uchování. Vyplnění není automatickým odborným ověřením
ani automatickým mazáním historických školních záznamů.

API-015 čeká na skutečné anonymizované vzorky a školou ověřené mapování.
Veřejná dokumentace [Bakalářů](https://napoveda.bakalari.cz/ss_export_import_dat.htm)
popisuje exporty DBF/XML/CSV a [EduPage](https://www.help.edupage.org/?lang_id=2&p=u26/u120/u6574/u6540)
export CSV/XLSX. To samo neurčuje sloupce konkrétního školního exportu.
[Oficiální DiPSy](https://dipsy.gov.cz/skola/nastaveni/zkusebni-mista)
vyžaduje školní přihlášení; veřejný technický kontrakt importu zde není
ověřený. Univerzální mapovaný CSV import proto není označen za hotový
migrační plugin Bakaláři/EduPage ani za implementované rozhraní DiPSy.


### Doplnění časů přesunů a odbornosti

`GET /rooms/transfer-times/{from_room_id}/{to_room_id}` vrací uložený směrový
čas nebo `known=false`, `seconds=null` a revizi prázdného záznamu. `PUT`
stejné cesty přijímá `command_id`, `expected_revision`, `seconds` (0–86 400)
a povinný `source` ověření. Směr se neobrací automaticky. Kolekce má
stránkování a filtr `from_room_id`; odstranění používá příkaz `POST …/remove`.
Vše vyžaduje `rooms.manage`. Poloha v půdorysu ani historický `relative_cost`
se nepřevádějí na sekundy.

Společný validátor porovnává čas mezi sousedními hodinami učitele a každého
jedinečného žáka v témže místním dni. Známý nedostatečný čas vrací
`transfer_time_insufficient`, chybějící směr varování `transfer_time_unknown`.
Kontext má `from_room_id`, `to_room_id`, `required_transfer_seconds`,
`available_transfer_seconds` a dotčené osoby a hodiny. Stejná pole přenáší
publikační kontrola i zamítnuté publikování. Kontrola se uplatní v umístění,
náhledu, generátoru i suplování. Analýza vrací deficit v minutách a odliší
neznámou dobu od nuly. Změna evidence změní revizi plánování a zneplatní staré
návrhy. Zápis správného podkladu sám nepřepisuje již publikovanou výuku;
jeho dopad ukáže diagnostika. Doložení skutečné průchodnosti trasy zůstává
odpovědností školy.

`GET/PUT /school/teacher-qualifications/{teacher_id}/{subject_id}` spravuje
údaj `qualified` nebo `not_qualified`, `[valid_from, valid_to)`, zdroj ověření
a revizi; chybějící údaj se vrací jako `unknown`. Kolekce má filtr učitele
a stránkování. Změny a `POST …/remove` vyžadují `school.manage`, příkaz
a revizi. Stav se neodvozuje z názvu předmětu, úvazku ani role. Doporučení
suplujícího učitele vynechá známé `not_qualified` a řadí doložené kandidáty
před nedoložené. Mimo doložené období zůstává podmínka neověřená. Diagnostika
ukazuje `teacher_qualification_unknown` a `teacher_not_qualified`; samotný
údaj o odbornosti neřeší školní výjimky ani právní způsobilost učitele.

Obě evidence jsou součástí neměnného snímku, vstupní revize i porovnání
variant. Pozdější změna nepřepočítá historický snímek živými údaji.

### Rodičovská pověření a historický rozsah

Vazba `/school/parent-students` nadále eviduje dvojici osob. Samostatná
`/school/parent-access-grants` ukládají pověření a jeho historii:

- `GET /school/parent-access-grants/context/{parent_id}/{student_id}` vrátí
  revizi celého kontextu, počet neodvolaných a původních pověření a informaci,
  zda je doložené datum zletilosti.
- `POST /school/parent-access-grants` vyžaduje tuto `expected_revision`,
  `command_id`, dvojici osob, `relationship` (`parent`, `legal_guardian`,
  `authorized_contact`), zdroj ověření a povolené úkony. `access_from/until`
  omezuje, kdy lze přistupovat, `record_from/to` datum záznamu. Volitelné
  `school_year_id` omezuje školní rok. Konce intervalů jsou výlučné.
- `can_read` a `can_request_excuse` jsou oddělené. Podání omluvenky vyžaduje
  také čtení dotčených záznamů. Samotné označení `parent` či `legal_guardian`
  žádný úkon nepřidává. Záznam vyžaduje školou ověřený podklad `source`.
- `replace_existing=true` standardně odvolá dosavadní pověření dvojice;
  více souběžných rozsahů lze výslovně přidat s hodnotou false. Konflikt
  revize odmítne i souběžné přepsání nově uděleného pověření.
- `POST /school/parent-access-grants/{id}/revoke` je auditovaný příkaz
  s revizí a důvodem. Záznam se nemaže. Smazání rodičovské vazby odvolá
  její pověření; opětovné přidání vazby je tiše neobnoví.

`GET/PUT /school/student-access-contexts/{student_id}` eviduje školou ověřené
`adulthood_on` a zdroj. Od tohoto dne potřebuje rodičovské pověření výslovné
`adult_consent=true`. API samo neodhaduje věk ani právní titul a neověřuje
pravost podkladu či souhlasu. Nezadané datum je neznámý údaj. Správu těchto
evidencí chrání `school.manage`; každá změna má audit a bezpečné opakování.

Migrace původním vazbám zachová dosavadní přístup prostřednictvím pověření
`legacy=true`, `relationship=unspecified`, `source=legacy_parent_students`.
Nejde o potvrzení zákonného zastoupení ani souhlasu zletilého žáka; škola je
musí zrevidovat. První výslovné nahrazení je odvolá. Historie oprávnění,
členství, docházky a rozhodnutí zůstává zachovaná.

Rozsah konkrétního záznamu se kontroluje v rozvrhu, třídnici, souhrnu absence,
hodnocení, úkolech, kalendáři, přílohách a notifikacích. U SQL přehledů třídnice
a hodnocení se oprávnění aplikují před stránkováním. Odebrání aktuálního
pověření zruší i přístup ke staré notifikaci nebo příloze. Oznámení budoucí
absence musí být pokryté pro každý den celého oznamovaného období.

### Obnova příkazů, omluvenky a MFA

`GET /operations/commands/{command_id}?namespace=core|timetable` vrací pouze
potvrzení vlastního příkazu: `committed` nebo `unknown`, datum potvrzení,
název operace a otisk požadavku. Nevrací obsah původního záznamu. `unknown`
není důkaz selhání; klient smí zopakovat původní idempotentní příkaz se stejným
obsahem a ID. Nesmí z něj odvodit nový příkaz s novým ID.

`POST /classbook/excuse-requests` a obě cesty rozhodnutí o položkách mají
volitelné `command_id`. Se zadaným ID se data, audit, událost schránky
a výsledek příkazu uloží společně; opakování vrátí původní odpověď. Aktuální
právo k dotčeným záznamům se kontroluje i při opakování. Vynechání pole
zachová kompatibilní původní chování.

`REQUIRE_PRIVILEGED_MFA=true` omezuje aktivní roli s oprávněním
`users.manage`, `roles.manage` nebo `audit.read`, dokud účet neaktivuje MFA.
Relace pak dovoluje jen vlastní profil a nastavení MFA, `/me` vrací
`mfa_setup_required=true` a pokus o správu má důvod `mfa_setup_required`.
Po aktivaci se staré relace odvolají a další přihlášení vyžaduje druhý faktor.
Volba vyžaduje šifrovací klíč identity a standardně je vypnutá kvůli řízenému
zavedení na stávajících účtech. `POST /auth/mfa/recovery-codes` po ověření
hesla a aktuálního faktoru vymění celou sadu záložních kódů bez vypínání MFA.
Původní kódy přestanou platit; nové se neukládají v čitelné podobě ani do auditu.
Školou schválený postup při ztrátě všech faktorů stále potřebuje organizační
ověření identity, které API nemůže nahradit.

Přehled konverzací počítá nepřečtené přímo agregací SQL jen nad oprávněnou
stránkou. Historie zpráv načte pouze požadovanou stránku; kvůli počtu
nenačítá texty cizích zpráv. Hodnocení také filtruje práva a stránkuje v SQL.

### Přehled rozsahu podle identifikátorů předání

„Zdrojové API“ níže znamená dodanou implementaci, nikoli potvrzení všech
akceptačních scénářů. Funkční, zátěžové a migrační testy nebyly bez vyžádání
spuštěny. Rozlišení je společné pro všechny řádky.

| Požadavek | Dodaný rozsah a zbývající podklad |
| --- | --- |
| API-001 | Generovaný avatar, obnovení po vlastní fotce, opakovatelný backfill. Obnovu úložiště je třeba ověřit provozně. |
| API-002 | Oprávněný souhrn a detail výuky s dávkově načtenými popisky. |
| API-003 | Oznámení období, navázání skutečné absence a rozhodnutí o položkách. |
| API-004 | Samostatný čtecí katalog rolí a jejich školního významu. |
| API-005 | Serverový náhled mapovaného CSV/TSV, konkrétní revize, atomické potvrzení a výsledek importu. |
| API-006 | Školní jazyk a pásmo, priority jazyka, strukturované chyby a explicitní intervaly. Staré textové doménové chyby zůstávají kompatibilní. |
| API-007 | Revize, atomický cyklus, trvalé příkazy a dohledání potvrzení; běhy dlouhého generování. |
| API-008 | Tokeny obnovy a ověření kontaktu, šifrované doručování, TOTP, jednorázové záložní kódy a volitelné vynucení MFA správce. Školní SSO a ověření identity při ztrátě všech faktorů vyžadují konkrétní školní zadání. |
| API-009 | Vlastní schránka, nepřečtené, pořadový limit hromadného přečtení, preference, retence a obnova podporovaných událostí z auditu. |
| API-010 | Dočasné soubory, připojení ke zdroji, aktuální práva, limity, úklid a úložiště pro zálohu. |
| API-011 | Pověření rodiče podle úkonu, roku a data záznamu, odvolání, doložená zletilost a přechod roku s náhledem a potvrzením. Škola musí přezkoumat původní pověření a doložit jejich právní podklad. |
| API-012 | Souhrn absence, SQL stránkování a počítání nepřečtených zpráv; reálnou velikost školy je třeba změřit. |
| API-013 | Audit, historie oprav a katalog školních datových politik. Automatické uchování, archivace a výmaz všech kategorií a legislativní výstupy nejsou dokončené bez určených kategorií, lhůt a odborně ověřených pravidel. |
| API-014 | Vlastnictví tabulek, revize schématu a ochrana staršího kódu; balení manifestů do samostatných archivů a wheelů. OCI aktivace, kompatibilita vydání a offline instalace vyžadují provozní předání. |
| API-015 | Mapovaný import je dostupný. Konkrétní adaptéry DiPSy/Bakaláři/EduPage nejsou hotové bez skutečných vzorků a ověřeného mapování; cizí rozhraní se neodhadují. |
| API-016 | Trvalé DM a skupinové konverzace, zprávy, členství, nepřečtené a přílohy; moderace a školní retence potřebují pravidla. |
| API-017 | Hodnocení se zveřejněním a historií, úkoly, opakované odevzdání a zpětná vazba. Tematické plány, komplexní materiály a uzavření vysvědčení nemají v tomto zadání úplný kontrakt. |
| API-018 | První API kalendáře, rezervací a formulářů. Matrika, inventář, platby, konzultace a externí integrace zůstávají nespecifikovaným výhledem. |
| API-019 | Serverové revize, idempotentní příkazy a jejich potvrzení. Lokální koncepty, ukládání citlivých dat a push potřebují samostatný klientský a bezpečnostní kontrakt; frontend se nemění. |
| API-020 | Celý výběr napříč třídami a stránkami, výjimky žáků, revizní náhled a atomické založení. |
| API-021 | Více pravidel stejného typu, časové preference výuky a konkrétní učebna; sdílený rozklad penalizací. |
| API-022 | Společné atomické umístění a přesun členů bloků, zámky, revize a opakování. |
| API-023 | Doporučení, doplnění části, zlepšení a plný běh v deklarovaných limitech, trvalé stavy a oddělené přijetí. Výkon, restart pracovníka a platformní instalace čekají na akceptační ověření. |
| API-024 | Stabilní důvody a typovaný kontext společného publikačního validátoru. |
| API-025 | Explicitní nula a nezadaný řádek, databázové omezení a návazné kontroly. |
| API-026 | Návrhy učitele, přímá změna pověřené osoby, historie rozhodnutí a spojení skutečného zápisu s hodinou. Škola určí konkrétní pověřené role. |
| API-027 | Analýza období a entit, metriky a zdroje, samostatné stránkování nálezů a přiznané mezery podkladů. |
| API-028 | Původ kopií, neměnné snímky včetně podkladů, rozdíly entit a metrik a označení nesrovnatelných rozsahů/pravidel. |
| API-029 | Náhled, atomická výměna a validované vrácení vlastní operace bez přepsání mezitím změněného rozsahu. |
| API-030 | Kapacity času a odborných učeben, chybějící podklady, společná okna a možné začátky navazujících bloků; samostatná kontrola nezaručuje řešení celé školy. |
| API-031 | Kandidáti suplování, skutečně doložená odbornost, známé přesuny, náhled a potvrzení přes společný dávkový kontrakt. |

Aktuálně ověřené kontroly: Ruff, Bandit, striktní mypy nad 173 zdrojovými soubory,
export OpenAPI, TypeScript kontrola generovaného klienta a celého webu,
Biome nad zdrojovými soubory a sestavení všech 13 backendových balíčků do
zdrojových archivů a wheelů. Sestavil se také host webu a čtyři webové agendy.
Pro všech 89 tabulek bylo zkompilováno PostgreSQL DDL; migrace proti živé
databázi tím ověřena není. Samostatně se sestavil distribuční balíček kalendáře
bez frontendu a ověřila se registrace modelů samotného jádra.
Sdílený build hook přibaluje manifest i vlastní sestavovací kód do archivu,
aby sestavení modulu nezáviselo na nadřazeném checkoutu.

Kontrola před začleněním opravila překrytý kontrakt dávkového suplování,
čtení živých učeben při práci se snímkem, souběh zastavení a dokončení
generátoru, výběr příjemců podle místního dne a jeho obnovu při přesunu
kalendářní události. Rezervace převádějí interval do pásma každého plánu.
Porovnání metrik zachovává kontext jednotlivých porušení téže preference
a odlišuje změnu vah i časového pásma. Balení, instalátor a CI respektují
`web.enabled=false`. Cache detailu třídnice při uložení zachovává popisky.
Kontrola registrace routerů nezjistila duplicitní metody a cesty.
Funkční, integrační a zátěžové testy ani prohlížeč nebyly spuštěné;
provozní databáze ani instalace školy se neměnily.

## Změny API podle požadavků z 8. 12. 2026

Obnova uložených podkladů generátoru i historických snímků rozpoznává UUID,
datum, čas a datum s časem podle SQL typu sloupce. Nevyžaduje `python_type`,
který některé typy SQLAlchemy neposkytují. Hodnoty JSON se nepřevádějí podle
obsahu řetězců. Chybná hodnota se neskrývá přeskočením načítání.

### Generátor a převzetí

`GET /timetable/generation-capabilities` vyžaduje `timetable.edit` a vrací režimy,
výchozí a maximální limity. Limit 200 úvazků platí pro vybranou část včetně
jejích souběžných bloků; plán může být větší. Zůstává limit osmi typů týdnů
a hloubky 800, počítané jako počet dvojic úvazek/týden plus jejich dotace.
Časový limit je nejvýše 300 sekund, uzlový limit 1 000 000.

Běh zachovává dosavadní stavy. `termination_reason` odlišuje `time_limit`,
`node_limit`, `complete`, `search_exhausted`, `search_incomplete`, `invalid_inputs`,
`cancelled`, `worker_stopped`, `worker_lease_expired` a `internal_error`.
Výsledek zlepšování může být dokončený i při vyčerpání limitu; tento údaj
neprokazuje optimalitu. U chybných podkladů `error_reason` obsahuje například
`workload_missing`, `calendar_incomplete`, `time_grid_empty`, `block_workload`,
`block_length`, `teacher_invalid`, `assignment_outside_plan` nebo konkrétní
překročený limit. `error_context` obsahuje související identity nebo chybějící
úvazky/týdny. Interní výjimka vrací `solver_failure`; traceback zůstává v logu.
Identifikátorem pro podporu je `run.id`.

Detail běhu před stránkováním výsledku znovu posoudí aktuální revizi, stav
varianty a validitu navrženého umístění. `result.can_accept` a
`blocking_reasons` určují přípustnost převzetí. `confirmation_required` a
`acceptance_warnings` označují například neověřenou odbornost, přesuny či
chybějící učebnu. Při těchto upozorněních musí příkaz převzetí výslovně poslat
`confirm_warnings: true`. `verification_complete` a `optimality_proven` mají
samostatný význam; neprokázaná optimalita sama převzetí nezakazuje. Stejná
kontrola se provádí při zápisu, který znovu validuje aktuální podklady.

Po převzetí zůstává stav `succeeded`. Pole `accepted_at` a
`accepted_operation_id` trvale odlišují výpočet od potvrzené změny rozvrhu.
Převzetí vytváří standardní operaci s původním a výsledným umístěním a lze
bezpečně opakovat původní příkaz se stejným `command_id`. Migrace doplní čas
historických převzetí z auditu; vazby na dříve neukládané operace nevymýšlí.
Neúspěšný ani nepřevzatý běh rozvrh nemění.

### Čtecí kontexty, bloky a historie

- `GET /timetable/my-teaching-context?date_from=…&date_to=…` vrací učiteli
  s `timetable.read` revizi a stránkovanou vlastní výuku. Období má nejvýše
  93 dní a konec je výlučný. Výuka zahrnuje i jeho původní hodiny se suplováním;
  neobsahuje seznam žáků ani plánování cizí výuky. Pro dosud nematerializovanou
  hodinu zůstává `lesson_occurrence_id=null`; použije se dosavadní materializace.
- `GET /timetable/change-requests/{id}/context` vrací vlastní návrh, případně
  návrh dostupný s `timetable.substitute`, aktuální revizi, příznak zastarání
  a oprávněná rozhodnutí. Získání revize nevyžaduje přehrání navrhované změny.
  Zastaralý návrh lze stáhnout či zamítnout; přijetí dál ověřuje jeho původní revizi.
- `GET /timetable/planning-school-years` a
  `GET /timetable/planning-resources?school_year_id=…` vyžadují `timetable.edit`.
  Podklady obsahují rok, předměty, skupiny daného roku, učebny, jejich typy
  a učitele včetně vlastních školních rolí. U učitelů se vrací jen ID,
  zobrazované jméno a aktivita. Kontakty, hesla ani správa účtů nejsou součástí
  tohoto kontextu. Katalogy předmětů a učeben jsou v této instalaci společné
  pro školu; skupiny se omezují školním rokem.
- `PUT /timetable/teaching-blocks/{block_id}/command` uloží celý blok jedním
  příkazem. Klient zvolí UUID i při založení. Tělo obsahuje `command_id`,
  `expected_revision`, `name`, `cycle_week_id` a úplný seznam
  `teaching_assignment_ids` (2–200). Kontrolují se plán, zmrazení, dotace,
  délky navazující výuky, příslušnost k jiným blokům a již uložené termíny.
  Definice, členové, audit a potvrzení příkazu tvoří jednu transakci.
- `GET /timetable/timetable-versions/{id}/operations?scope=variant` vrací
  s `timetable.edit` historii celé varianty. Výchozí `scope=own` zachovává
  vlastní historii. Každá položka má autora a `summary` s počty přidaných,
  odstraněných a změněných položek a identitami dotčených úvazků/týdnů.
- Připravenost přijímá filtry `status`, `resource_type`, `code` a
  `cycle_week_id`. `total` počítá filtrované nálezy před stránkováním;
  `total_findings`, `blocking_count`, `incomplete_count` a `status_counts`
  popisují celý rozsah. Blokující nález je prokázaný nedostatek nebo obsahuje
  chybu; neúplnost se počítá samostatně a může se s blokováním překrývat.
  Výsledky výpočtu sdílí omezená procesní cache pro stejnou revizi a variantu.

### Historické intervaly odbornosti

Dvojice učitel/předmět může mít více nepřekrývajících se intervalů `[od, do)`.
Primární klíč zahrnuje `valid_from`; migrace zachová stávající řádky a databáze
vynucuje zákaz překryvu. GET detailu a seznamu přijímají `on_date`; bez něj
seznam vrací všechny intervaly a detail nejnovější podle začátku platnosti.
Revize zahrnuje celou historii dvojice, takže souběžné přidání období způsobí
konflikt revize.

PUT upraví interval se stejným začátkem nebo přidá nový. Překryv odmítne;
`close_previous: true` výslovně dovolí uzavřít starší překrývající se interval
k začátku nového. Starší status a zdroj zůstávají zachované. Odstranění při
více intervalech vyžaduje `valid_from`. Kontroly rozvrhu vybírají odbornost
podle data skutečné výuky a připravenost uznává i navazující doložená období.
Uložené historické snímky nadále používají své vlastní podklady.

### Uložené profilovky a návrh stylu

`avatar_url` zůstává jediným způsobem načítání. Generovaný PNG se nyní fyzicky
ukládá do dosavadního úložiště profilovek při založení účtu. Účet a jeho API
obsahují `avatar_kind=generated|uploaded` a `avatar_style_version`; u vlastní
fotografie je verze null. Migrace doplní chybějící generované soubory a označí
původ obrázků. Nahrání vlastní fotky, její normalizace a návrat ke generované
profilovce zůstávají dostupné. Údržba generovaných obrázků vlastní fotky přeskočí.

Aktivní verze 5 kreslí dvoubarevné typografické profilovky: výraznou iniciálu
v geometrické kompozici s jedním obloukem. Normalizované jméno určuje seed
společně s UUID, takže jsou odlišené i účty jmenovců. Přednost má zobrazované
jméno, následuje jméno s příjmením a přihlašovací jméno. Iniciála zachovává
českou diakritiku, zůstává vzpřímená a při změně jména se přepočítá i URL,
aby prohlížeč nepoužil původní obrázek z cache. Generátor nepoužívá postavy,
obličeje ani náhodný stav. Původní návrhy abstraktních tvarů a linek byly odstraněny.

Všechny iniciály používají stejnou velikost fontu bez deformace šířky či výšky.
Diakritika písmeno nezmenšuje; celá viditelná kresba včetně háčků a čárek
se centruje vodorovně i svisle. Migrace převede uložené generované profilovky
na novou verzi a změní URL pro obnovení cache. Verze 4 zůstává dostupná
pro historickou kompatibilitu.

Barvy přebírá z osmi frontendových akcentů a jejich kontrastních textových
rolí. Soubor `avatar-palette.json` je generovaný snímek
`packages/core-web/src/ui/styles/tokens.css`, který se balí do API; po změně
tokenů se obnovuje přepínačem `--sync-palette`. Font Plus Jakarta Sans a jeho
licence jsou přibalené v `bod_core/users/fonts`; jde o kopii fontu z
`apps/web/public/fonts`, bez závislosti na systémových fontech serveru.
Náhled 16 účtů včetně jmenovců ve velikostech 24/32/48/104 px na světlém
i tmavém pozadí lze vytvořit bez databáze:

```sh
scripts/run uv run --all-packages python -m server.scripts.generated_avatars \
  --sync-palette --preview /tmp/bod-avatar-v5.png
```

Samotný `--sync-palette` pouze obnoví snímek barev bez přístupu k databázi.
Stejný modul bez `--preview` a bez `--sync-palette` provede migrace a převede
pouze generované profilovky na aktivní verzi, uloží jejich PNG a aktualizuje
URL. Shodné aktuální URL se při opakovaném převodu přeskočí. Vlastní fotky
zůstávají zachované, včetně změn jména. Původní pixelová verze 1 je dostupná
přes `--version 1` pro historickou kompatibilitu.

Nová migrace při běžném startu API převede uložené generované profilovky
na verzi 4. Staré soubory ponechá pro následný běžný úklid sirotků;
soubory se nemažou před potvrzením databázové transakce. Migrační verze
jsou jádro 8, škola 6 a rozvrh 6 v evidenci `bod_modules`.

Ověření této změny: Ruff včetně formátu, Bandit, striktní mypy nad 134 zdrojovými
soubory a export OpenAPI prošly. V dočasné PostgreSQL databázi proběhly čerstvé
i opakované migrace, převod staršího schématu se zachováním uloženého intervalu
odbornosti a obnovení historického převzetí z auditu. Skutečný pracovník
načetl uložený snímek a sestavil souběžnou výuku; ověřené bylo potvrzení
upozornění, převzetí s operací, opakování příkazu a uzlový limit bez změny rozvrhu.
Výběr části plánu s 203 úvazky uspěl, celý plán byl odmítnut konkrétním limitem.
Konfliktní zápis bloku vrátil původní definici i členy. Učitel s čtecími právy
podal a stáhl vlastní návrh; pověřená osoba zamítla zastaralý návrh. Aktualizace
profilovek zachovala nahranou fotografii a návrat ke generované fungoval.
Náhled kandidáta profilovek byl vizuálně zkontrolován na obou pozadích a ve třech
malých velikostech. Testovací sada projektu ani prohlížeč se nespouštěly.
Původní školní databáze a konkrétní nahlášený běh nebyly dostupné; jeho opakování
nad skutečnými školními podklady zůstává akceptačním krokem před nasazením.
