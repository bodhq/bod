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
navíc. Chybějící úvazek pro typ týdne se počítá jako nula. `editable` popisuje
možnost změny položek varianty, `plan_editable` možnost změny jejího plánu.
Publikovaný plán může být zmrazený i pro další návrh varianty; pro změnu
zadání použij existující operaci klonování.

`GET /api/v1/timetable/timetable-versions/{id}/publication-check` provede
stejnou doménovou kontrolu jako publikování a vrátí `can_publish` a první
blokující problém v `issues` (`code`, česká `message`). Po opravě opakuj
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
časově platného členství a suplování. `publication` zachycuje první blokující
problém celkových pravidel včetně platnosti a rolí; `issues` není vyčerpávající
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
a jednotlivých žáků se u scope `both` záměrně sčítají. Doporučený konkrétní
volný termín se automaticky nehledá a doporučení nezaručuje bezkoliznost.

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
