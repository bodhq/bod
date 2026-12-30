# Předání backendu z 28. 12. 2026

[Aktuální přehled všech 74 ID, výsledků a vlastníků](backend-handoff.md) shrnuje stav po posledních opravách. Následující protokol zachycuje postupné běhy na uvedených revizích.

Výchozí revize je `develop 67e32c57`. Zkoušky používají fiktivní školu, Python 3.12.2, SQLite, PostgreSQL 16.16 a Redis 7.4.12 v oddělených službách. Skutečné doručování bylo vypnuté. Ověření nasazené školy a rozhodnutí o pilotu zůstávají na týmu a škole.

## Co bylo ověřeno

| Bod a commit                                                    | Očekávání a místní výsledek                                                                                                                                                                                                                                                             | Důkaz a další vlastník                                                                                                                                                                                                                                 |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AUD-018 a AUD-021, `f2aa206a`, `e9cb4169`, `4807a669`           | Změnu bez správného kódu odmítne ruční zápis i oprava. Náhled zablokuje potvrzení. Návrat bez přerušení a přerušení po ukončení nepřidají řádek. Při souběžné opravě uspěl jeden zápis, další dostal 409.                                                                               | `test_study_import.py` prošel ve všech 27 případech v sadě se SQLite a PostgreSQL. Matrikářka s Filipem potvrdí pravidla souběhu a důvody. Eliáš naváže na nálezy ve webu.                                                                             |
| AUD-005 a AUD-112, `440ac366`, `8259b049`, `dd9eb566`           | Oba vstupy sdílejí kontrolu osoby, kontaktu a práv. Čtyři jmenovci získali čtyři samostatné pozvánky. Opakování nepřidalo účet. Po simulované chybě auditu šel kód použít, při souběhu přišlo 204 a 401.                                                                                | `test_account_issuance.py`, `test_person_identity.py`, `test_privileged_access.py`. Filip a Eliáš domluví vypnutí starého vydávání, účty bez osoby a přechod klientů. Doručení do skutečné schránky a dvě otevřené karty webu nebyly součástí zkoušky. |
| AUD-116, `10c42e96`, `326c3648`, `693b5906`                     | Chyba druhého dne vrátila první zápis. Ruční výjimky přežily vrácení. Ruční úprava vloženého dne vrácení zablokovala i po obnovení původního textu. Změna kopie zachovala zveřejněnou hodinu.                                                                                           | `test_calendar_batches.py`. Ve stávajícím `test_calendar_teaching_impact.py` měl žák před změnou jednu hodinu, po potvrzení žádnou a po vrácení jednu. Eliáš s Filipem ověří regionální podklady, návazné pohledy, ICS a výuku části třídy.            |
| N01 a N02, `a804c5ad`, `699ced9d`                               | Opakování importu dvou sourozenců a dvou rodičů ponechalo čtyři osoby a čtyři pověření. Po povolené opravě se změnila jedna osoba a tři se přeskočily. Pád před pověřením vrátil celou dávku. Po odebrání práva přišlo 403. Po jeho obnovení a opakování příkazu zůstal jeden výsledek. | `test_person_imports.py`. Matrikář s Filipem ověří další zdroje. Každý plán má vlastní transakci. Selhání druhého plánu nevrací již dokončený první plán.                                                                                              |
| N03, `a804c5ad`, `a65ce2ce`, `c98090cd`                         | Převod zachoval hodinu aktuálního roku. V dalším roce vzniklo členství bez zveřejnění rozvrhu. Prošly také rozdělení, sloučení, absolvent a opakování. Převod zachoval tři souběžné skupiny, dotace a členství. Výběr dvou ze tří úvazků vrátil 409.                                    | `test_rollover_destinations.py`, `test_school_year_rollover.py`. Přestup, přijetí prváka a další změna zařazení zachovaly minulý rok. Souběžné evidenční třídy systém odmítl. Rozvrhář ověří další kombinace.                                          |
| N04, `5a90bed1`, `2d9e4b56`, `632dfe33`                         | Nový soubor SQLite zachoval klíče, vazbu na výuku, oprávnění a předchozí verzi studijní události. Přenesla se historie přidání, vrácení a nového přidání dne. Jeden soubor se dvěma vazbami se přenesl jednou. Poškozený nebo chybějící obsah přenos zastavil.                          | `test_school_export.py`. Druhý správce se školou posoudí rozsah exportu a oprávnění na cíli.                                                                                                                                                           |
| AUD-012, AUD-110, AUD-111 a AUD-112, `326c3648` a výchozí testy | Obsah kalendářního dne, historie i přílohy lze odlišit při stejném počtu řádků nebo velikosti. Testy API prověřily omezení auditu a diagnostiku. Obnova je popsána níže.                                                                                                                | `test_restore_evidence.py`, `test_audit_privacy.py`, `test_safe_diagnostics.py`. Škola a správce schválí uchování, prověří staré kopie, skutečné provozní výstupy a nacvičí ztrátu hostitele.                                                          |

## Matrika a vydání přístupů

Oprava nahrazuje poslední platnou verzi v časové ose žáka v jednom zařízení. Zdroj i předchozí řádky zůstávají dohledatelné. Změna oboru a změna formy smějí připadnout na stejný den. Dva stavové přechody v jeden den vyžadují vyřešení konfliktu. U historie bez nástupu lze převzít dílčí změnu. Uzavřené období s chybějícím začátkem nebrání pozdějšímu nástupu. Posun prvního doloženého nástupu za odchod vyvolá konflikt. Ani shoda se starým řádkem neumožní potvrdit import s chybným kódem nebo rozpornou historií. Import nadále vyžaduje úplné údaje pro nástup a důvod odchodu. Ruční zápis umožňuje nedodaný důvod nástupu nebo odchodu. Přítomné hodnoty se kontrolují vůči místním číselníkům.

Pro Nastavení vyberte osobu z `GET /api/v1/people` nebo ji výslovně založte přes `POST /api/v1/people`. Jedna osoba i dávka používají pole `people`. Ukázka pro `POST /api/v1/admin/users/issue-preview` platí i pro `POST /api/v1/accounts/issue-preview`.

```json
{
  "people": [
    {
      "person_id": "00000000-0000-4000-8000-000000000001",
      "username": "demo-student",
      "role_codes": ["student"],
      "delivery_method": "handoff"
    }
  ]
}
```

Úspěšný náhled má `confirmation_available=true`. Nový účet má na řádku `status=invite`, `validity_minutes=15` a prázdné `conflicts`. Pošlete stejné tělo na cestu bez `-preview`, přidejte nové UUID jako `command_id` a hodnotu `revision` jako `expected_revision`. Výsledek `invited` uvádí `invitation_id` a `expires_at`. Při ztrátě odpovědi opakujte původní příkaz. Po 409 znovu zkontrolujte totožnost a vytvořte nový náhled. Po aktivaci s odpovědí 204 následuje přihlášení.

Náhled kontroluje vybrané osoby, přihlašovací jména, jejich účty a pozvánky, oprávnění a nastavení rolí. Vydání nezávislé dávky zachová platnost náhledu. Kolize jména nebo novější pozvánka ke stejnému účtu vyžaduje nový náhled. Před nasazením dokončete otevřené náhledy nebo je po změně zopakujte.

Při osobním převzetí server znovu ověří vazbu na osobu a možnost přidělit nynější role. Čtení stavu pozvánky nezaručuje přístup ke kódu. Vazbu na aktivní osobu server zkontroluje i před odesláním e-mailu a při aktivaci.

Změna e-mailu čekajícího účtu, jeho rolí, oprávnění uvnitř role nebo její vazby na školní roli zneplatní předchozí pozvánku. Pouhé přejmenování role ji zachová. Po pěti chybných pokusech má pozvánka stav `revoked`. Pro nové vydání zopakujte náhled s aktuálními údaji.

## Kontrola importu bez účtů

V režimu `records` uvádí `issues` chyby vstupních polí. V `validation_issues` je důvod a u řádkové chyby také `context.field`, například `records.1.update_identity` nebo `parent_links.4`. Číslování začíná nulou. Neplatný náhled zkouší další řádky v samostatných bodech návratu. Úspěšné osoby jsou po dobu zkoušky dostupné pro kontrolu vazeb. Po ní se všechny zkušební zápisy vrátí. Pole `changes` popisuje osoby, počty chyb vazeb lze získat zvlášť podle cesty. Chybnou dávku nelze potvrdit ani částečně.

## Volno v návrhu plánu

Základní cesta je `/api/v1/timetable/teaching-plans/{plan_id}/calendar-batches`. Přístup vyžaduje `timetable.edit`. Školu určuje samostatná instalace. Identifikátor plánu se vyhodnocuje v její databázi. Pro roky 2026/27 a 2027/28 vrací `GET …/proposals` verzi dat, dostupné regiony a předlohy. Pro jarní prázdniny vyberte region, např. `GET …/proposals?region=Praha%201`. Data pocházejí z místní kopie `czech_terms.json`. Při změně podkladů aktualizujte také tuto kopii. Test ji porovnává s podklady aplikace.

Na `POST …/preview` lze poslat tento výběr. Za `<version>` dosaďte přesnou hodnotu z GET.

```json
{
  "proposals": {
    "ids": ["public", "christmas", "spring"],
    "region": "Praha 1",
    "version": "<version>"
  },
  "selected_days": ["2026-12-24", "2027-02-22", "2027-02-27"]
}
```

Na prázdném plánu 2026/27 se přidá svátek a první den jarních prázdnin. Sobota se vynechá. Při změně verze vrátí server 409. Potvrzený příkaz lze zopakovat i po aktualizaci podkladů. V historii má předloha serveru `from_catalog=true`. U vlastních období původ a verzi uvádí klient. Ruční výběr s výlučným koncem vypadá takto.

```json
{
  "periods": [
    {
      "starts_on": "2026-09-04",
      "ends_on": "2026-09-07",
      "kind": "director_day",
      "source": "manual",
      "version": "1",
      "reason": "Ředitelské volno"
    }
  ]
}
```

Na prázdném plánu pro rok 2026/27 obsahuje odpověď tento výřez. V poli `days` je pátek k přidání a dva víkendové dny s důvodem `weekend`.

```json
{
  "counts": { "add": 1, "skip": 2 },
  "confirmation_available": true
}
```

Pro potvrzení použijte `POST` na základní cestu se stejným výběrem, `command_id` a `expected_revision` z náhledu. Při konfliktu vylučte sporný den přes `selected_days` a vytvořte nový náhled. Výsledek obsahuje `batch_id`, autora, čas a pouze přidané dny. Historie je na `GET` základní cesty. Vrácení ověřte přes `POST …/{batch_id}/undo-preview`. Na `POST …/{batch_id}/undo` pošlete `teaching_plan_id`, nové `command_id` a `expected_revision` z náhledu vrácení. Nově zmrazený plán nebo změněný výběr vrací 409, ztráta práva 403.

## Migrace, návrat a přenos

1. Před nasazením zastavte zápisy a ověřte obnovitelnou zálohu databáze, médií a konfigurace. Nezávislý registr schválených vyřazení uchovávejte mimo zálohu.
2. Start API spustí modulovou migraci `calendar_batch_ownership`. Staré řádky dostanou prázdný `calendar_batch_id`. Ověřte opakovaný start, čtení ručních výjimek a historii. Nové záznamy mají historii v `timetable_commands`.
3. Vrácení dávky je samostatná operace v plánu. Při návratu celé aplikace na předchozí revizi obnovte konzistentní předmigrační kopii do odděleného cíle. Starší API odmítá novější revizi modulu. Před přepnutím vyřešte případné mezitím provedené zápisy a zkontrolujte schválená vyřazení.
4. Pro přenos spusťte na oddělené kopii se správným výběrem modulů `python -m server.scripts.export_school /chraneny-adresar/skola.sqlite3`. Soubor obsahuje osobní údaje v otevřeném tvaru a vznikne s právy 0600. Existující soubor se nepřepíše. Dotaz `SELECT document FROM manifest` vrátí verze, zahrnuté tabulky, počty, pole, primární klíče, reference a výjimky. Přenášejí se jen vyjmenovaná pole. Hesla a přihlašovací relace se vynechají. Cílový systém musí samostatně rozhodnout o oprávněních.
5. Výchozí export zapíše metadata a vazby příloh. Pro přenos obsahu nastavte kořen médií na odpovídající kopii a přidejte `--include-attachments`. Tabulka `attachment_contents` obsahuje pro každý soubor s vazbou jeden řádek s klíčem `file_id` a binárním polem `content`. Porovnejte `file_id` s `media_files.id`, délku se `size_bytes` a SHA-256 s `sha256`. Při chybějícím či poškozeném souboru export skončí bez zveřejnění výstupu. S obsahem příloh zacházejte jako s nedůvěryhodnými daty.
6. V instalaci s rozvrhem obsahuje `calendar_batch_history` jeden řádek za každý změněný den a operaci. Rozlište použití `applied` a vrácení `reverted`. Aktuální výjimku propojte podle plánu, data a hodnoty `teaching_plan_calendar_days.calendar_batch_id` s `batch_id`. Ruční záznamy mají prázdný identifikátor dávky. Zdrojová tabulka `timetable_commands` se jako celek nepřenáší.

## Místní měření

Při původním měření do revize `e0c6dcad` v izolovaném PostgreSQL klesl při vydání 1, 100 a 500 nových účtů počet SELECT z 32, 824 a 4 024 na 30, 624 a 3 024. Náhled měl při všech velikostech 22 SELECT. Čas potvrzení 500 položek byl 70,165 s před změnou a 84,336 s po změně. Při rozdílné souběžné zátěži z těchto dvou běhů nelze vyvodit zrychlení. Hashování hesel zůstalo stejné.

Po změně `dd9eb566` se na PostgreSQL 16 postupně vydalo 601 nových účtů třem různým skupinám fiktivních žáků. Každý účet dostal vlastní pozvánku pro osobní předání. Po jednom zahřívacím náhledu se počítaly jen příkazy SELECT v kontextu daného požadavku. Zkušební běh zahrnující i dotazy procesů na pozadí se do porovnání nezapočítal.

| Počet účtů | SELECT v náhledu | Čas náhledu | SELECT při vydání | Čas vydání |
| ---------: | ---------------: | ----------: | ----------------: | ---------: |
|          1 |               22 |     0,029 s |                29 |    0,143 s |
|        100 |               22 |     0,050 s |               524 |   11,990 s |
|        500 |               22 |     0,170 s |             2 524 |  102,706 s |

Při vydání se ušetřilo jedno čtení na každou pozvánku. Čas poslední dávky byl v tomto jednotlivém měření delší než dříve. Měření na sdíleném počítači nezaručuje dobu odezvy v provozu.

Při obnově na témže stroji se použil celý `pg_dump -Fc`, kopie testovacích médií a `pg_restore` do nové databáze. Samotný výřez schématu na prázdném cíli postrádal rozšíření `btree_gist`. Po obnově celé databáze a dvou spuštěních migrací se shodovaly počty ve 181 tabulkách, 56 otisků a kontrola médií. Obě relace dostaly 403 pro odebraná práva `people.manage`, `accounts.issue` a `accounts.roles.assign`. Žák viděl jednu publikovanou hodinu. Pořízení kopie trvalo 1,00 s a obnova včetně kontrol 13,32 s. Časy platí pouze pro tuto malou sadu. Zkouška nezahrnovala celý instalační balík, ztrátu hostitele, provozní klíče ani měření RPO a RTO.

Použité obrazy měly otisky `sha256:f2f98726820d0342055351c6e9d36e705f5bfffb3dd53ff556325114b08afb6d` pro PostgreSQL a `sha256:8da19c7399dca900c6822a1cf30f9d2285585e2c4b457ff4095b0f4500054d3f` pro Redis.

## Kontroly do revize `e0c6dcad`

- `scripts/run python3 scripts/checks.py unit --suite integration` prošel v 76 případech bez přeskočení na dvou dočasných databázích. Samostatně prošel i následně přidaný test migrace starého ručního dne z `326c3648`.
- `scripts/run python3 scripts/checks.py unit --suite deploy` prošel v 52 případech bez přeskočení s Resticem 0.20.0.
- První souběžné běhy vyčerpaly zámky PostgreSQL při úklidu schémat. Opakování použilo novou instanci s `max_locks_per_transaction=512`. Ve všech třech databázích nové instance po testech zůstalo nula testovacích schémat.
- `pnpm gen:api` v dočasné kopii s Node 22.23.5 a pnpm 9.0.0 vytvořil shodné OpenAPI i lokálního klienta. Klient se v repozitáři neverzuje. Ruff prošel nad upraveným Pythonem a mypy nad 516 zdrojovými soubory.
- Místní testy upozorňují na budoucí změnu podpory httpx v TestClientu. Kompletní CI a školní přejímka zůstávají mimo tento běh.

## Doplňující kontroly do revize `699ced9d`

- Na PostgreSQL prošly oba testy exportu a všech 14 případů vydávání účtů. Při souběžném běhu nad stejnou databází jeden ze šesti testů totožnosti dostal 503. PostgreSQL ohlásil vypršení čekání na sdílený zámek. Samostatný běh opravy vazby na osobu prošel bez změny kódu či limitů.
- Devět případů dávkového volna prošlo včetně kontrol na SQLite i PostgreSQL. Ověření `python scripts/check_school_calendar.py --offline` potvrdilo shodu místních podkladů. Aktuálnost externích dokumentů tato zkouška nepotvrzuje.
- Na SQLite prošlo šest testů importu včetně dávky 600 osob a vydání 500 účtů. Na PostgreSQL prošla oprava jména a náhled s pěti chybnými řádky, který vrátil 409 při potvrzení. Po úpravě počítání osob se ověřil i smíšený vstup s neplatným polem a platnou novou osobou. Prošel přestup do jiné třídy, převod roku, nástup prváka a změna zařazení v cílovém roce.
- Ruff zkontroloval změněný Python a mypy 517 zdrojových souborů. Z aktualizovaného schématu OpenAPI se v oddělené kopii přes `pnpm gen:client` vygeneroval klient včetně `CzechProposals`. Po doplnění proběhly cílené testy. Čísla kompletních sad výše patří k předchozí revizi.

## Kontrola změn do revize `632dfe33`

| Zkouška                                                          | Výsledek                     | Co ověřuje                                                                                                                                                                              |
| ---------------------------------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Devět souborů ze zadání                                          | 72 úspěšných, 0 přeskočených | Matrika, přístupy, audit, diagnostika, historie kalendáře a kontroly obnovy.                                                                                                            |
| `scripts/run python3 scripts/checks.py unit --suite integration` | 81 úspěšných, 0 přeskočených | PostgreSQL 16 a Redis 7 v jednorázových službách. Na prázdném cíli SQLite se zachovala vazba právě platného dne na správnou dávku a obě operace starší dávky.                           |
| `scripts/run python3 scripts/checks.py unit --suite deploy`      | 52 úspěšných, 0 přeskočených | Místní testy nasazení s Resticem 0.20.0.                                                                                                                                                |
| Převod souběžného bloku a dvě nezávislé dávky pozvánek           | 2 úspěšné na SQLite          | Šest zveřejněných hodin zdrojového roku zůstalo beze změny. Nový rok neměl zveřejněné hodiny. Nesouvisející pozvánka nenarušila potvrzení. Kolize jména a novější pozvánka vrátily 409. |

Sady se překrývají. Testy API upozorňují na budoucí změnu podpory httpx v TestClientu. Ruff zkontroloval 28 změněných souborů Pythonu a mypy 517 zdrojových souborů. Tyto doplňky nemění schéma API ani nevyžadují další databázovou migraci. Výsledky platí pro místní fiktivní data. Školní přejímka a obnova po ztrátě hostitele zůstávají otevřené.

## Pozvánky a dávky volna po změně oprávnění

- **AUD-005 a AUD-112** (`21aae1a8`, `281b93da`). Na SQLite a PostgreSQL se při změně oprávnění role odvolaly čekající pozvánky obou dotčených účtů. Třetí účet si svou pozvánku ponechal. Při chybě auditu se vrátila změna role i odvolání. Po vyčerpání pokusů nešel kód předat ani použít. Ze tří zpráv pro neaktivní osobu, vyčerpanou a platnou pozvánku prošla simulovaným doručením jen poslední. Následná aktivace vrátila 204. Eliáš ověří zobrazení stavu a nové vydání na webu, správce zajistí zkoušku doručení do testovací schránky.
- **AUD-116** (`bc2cae0b`). Na PostgreSQL dvě současná potvrzení stejného příkazu vrátila stejnou dávku se čtyřmi dny. Při dvou různých žádostech o vrácení uspěla jedna, druhá vrátila 409. Na SQLite i PostgreSQL smazání a ruční obnova dne se stejnými hodnotami zastavily vrácení všech čtyř dnů. Ve dvou oddělených databázích SQLite druhá škola odmítla cizí relaci stavem 401. Jiný plán téže školy odmítl příkaz stavem 409. Žák viděl stejnou zveřejněnou hodinu před přidáním volna do kopie, po něm i po vrácení. Filip s Eliášem navážou ověřením výuky po zveřejnění a dalších pohledů.
- **Starší odpovědi v aktivitách** (`dcbd0ad7`, návaznost na `2e7abf87`). Na PostgreSQL prošlo všech 15 testů obnovy aktivit a výsledků. Čtyři nové případy prošly také na SQLite. Testy používají fiktivní záznamy ve starším formátu vložené přímo do databáze. Opakované odevzdání uloženého pokusu zachovalo odpověď, jeden bod u kvízu a prázdné hodnocení u ankety. V živém režimu se správnost a 100 bodů kvízu ukázaly až po odhalení výsledku. Anketa zůstala bez hodnocení. Samostatnou anketu dnes zakládají Formuláře. Filip zopakuje kontrolu před rozšířením typů otázek.

V závěrečném běhu do revize `dcbd0ad7` prošlo 90 z 90 případů bez přeskočení. Devět souborů ze zadání mělo dohromady 77 případů, dalších 13 je v `test_calendar_batches.py`. Samostatná sada 51 testů účtů, přihlašování a oprávnění prošla také bez přeskočení. Sady se překrývají. TestClient upozornil na budoucí změnu podpory httpx. Ruff ověřil všech 31 změněných souborů Pythonu a mypy 517 zdrojových souborů. Od revize `632dfe33` se nezměnilo schéma API ani migrace. Celé sady integration a deploy se po posledních úpravách neopakovaly.

## Doplnění backendu 29. 12. 2026

### Kalendář po zveřejnění výuky

V revizích `eb990fb4` a `2173695e` přijímá `POST /api/v1/school-calendar/events` a změna události volitelný objekt `teaching`. Režim `mode` rozlišuje informaci, volno, změnu výuky a mimořádný den. Pole `activity` rozlišuje ředitelské volno, exkurzi, kurz, výlet, maturitu a ostatní události. U starších událostí zůstává hodnota prázdná. Škola a pracoviště upřesňují místo akce, výběr žáků dál určují `target_group_ids` podle členství v den výuky. Správce kalendáře může uvést doprovod a místnosti. Veřejná část popisu události jejich identifikátory neobsahuje.

Příklad sobotní akce používá zástupné identifikátory příkazu a skupiny.

```json
{
  "command_id": "45235cbb-7918-4451-bd85-a6600b6574c9",
  "title": "Sobotní výuka",
  "starts_at": "2026-09-05T08:00:00+02:00",
  "ends_at": "2026-09-05T09:00:00+02:00",
  "target_group_ids": ["36031f9b-0fa3-4380-a46c-ee5f14d628aa"],
  "teaching": { "mode": "extra_day", "source_date": "2026-09-01" }
}
```

Po odpovědi 201 použijte `GET /api/v1/timetable/calendar-events/{event_id}/teaching-impact`. Pro výskyt předejte `occurrence_id`. Výřez odpovědi 200 na testovacím plánu ukazuje jednu zdrojovou hodinu a prázdnou sobotu.

```json
{
  "teaching_mode": "extra_day",
  "source_date": "2026-09-01",
  "source_total": 1,
  "total": 0,
  "extra_total": 0,
  "cancellation_count": 0,
  "confirmation_available": false
}
```

`source_lessons` identifikuje verzi zveřejněného rozvrhu, položku, původní den a skutečný čas po změnách. Přehled zdrojů sám hodiny nekopíruje. Informační akce i mimořádný den blokují rušení. U volna a změn výuky ověřte `outcome`, pokrytí rozvrhem, práva k rezervacím a docházce, kolize a zachované hodiny. Pouhá kolize doprovodu či místnosti ani účast části skupiny neopravňuje zrušit cizí hodinu.

K náhledu výběru odešlete na `/preview` pod cestou dopadu pole `expected_impact_revision`, `lessons` s dvojicemi `timetable_entry_id` a `scheduled_date`, případně `extra_lesson_ids` a důvod `reason`. Do `/apply` přidejte nový `command_id` a `expected_selection_revision` z ověřeného výběru. Po 409 načtěte nový náhled. Vrácení přes `/{decision_id}/revert` potřebuje vlastní příkaz a důvod.

V testu žák viděl postupně jednu, žádnou a opět jednu hodinu. Učiteli zůstalo v exportu i odběru ICS stejné UID, během odpadnutí se objevilo `STATUS:CANCELLED`. Nevznikla absence. Podpis třídnice zablokoval zrušení, změna poznámky v suplování zneplatnila náhled. Kontrola vzhledu jednotlivých pohledů a doručení oznámení rodině patří do propojené instalace.

### Vydávání účtů a zátěž N06

Měření obou scénářů níže pochází z revize `11e5a12a`, bez souběžného běhu jiných testovacích sad. Od změny `dec3d8fa` se osoby, role a existující účty ověřují po dávkách. Každý účet dál používá vlastní náhodné heslo a původní nastavení hashování. Jedna dávka využívá nejvýše dvě vlákna pro výpočet hesel. Počty SELECT se vztahují k měřenému požadavku.

| Účty | SELECT v náhledu |  Náhled | SELECT při vydání |   Vydání |
| ---: | ---------------: | ------: | ----------------: | -------: |
|    1 |               22 | 0,173 s |                29 |  0,107 s |
|  100 |               22 | 0,022 s |                29 |  2,970 s |
|  500 |               22 | 0,052 s |                29 | 15,919 s |

Při 500 účtech klesl počet čtení oproti měření `dd9eb566` z 2 524 na 29. Časy pocházejí z jednotlivých běhů na sdíleném počítači.

N06 v `a430d84b` používá šest souběžných klientů FastAPI nad jednou fiktivní třídou, učitelem a žákem. Každá varianta zahrnuje 240 čtení rozvrhu, 60 zápisů minut zpoždění a 60 odevzdání úkolu. Měření běželo na Apple M2 s osmi jádry a 8 GiB paměti. Docker měl 4 CPU a 3 043 840 000 bajtů paměti. Použity byly PostgreSQL 16.16 a Redis 7.4.12 se stejnými otisky obrazů jako v předchozí zkoušce obnovy.

| Varianta               | Rozvrh p95 | Docházka p95 | Odevzdání p95 | Chyby | Maximum RSS procesu testu |
| ---------------------- | ---------: | -----------: | ------------: | ----: | ------------------------: |
| Bez generátoru         |    75,5 ms |      67,3 ms |       69,8 ms | 0/360 |                 301,5 MiB |
| S restartem generátoru |    77,3 ms |      74,0 ms |       69,2 ms | 0/360 |                 308,3 MiB |

Po simulovaném výpadku pracovníka zestárnutím posledního hlášení byl běh označen jako přerušený. Od restartu přes API do převzetí uplynulo 34 ms. Druhý pokus dokončil celý výpočet za 3 041 ms při limitu 10 s. Maximum RSS potomka bylo 185,8 MiB. Zveřejněný rozvrh se nezměnil. Maxima RSS jsou kumulativní hodnoty procesů. Měření nepokrývá síť, proxy, paměť databáze ani provoz celé školy.

Obě měření spusťte v připraveném prostředí s jednorázovými `TEST_POSTGRES_URL` a `TEST_REDIS_URL` a s vypnutým SMTP.

```sh
BOD_MEASURE_ISSUANCE=1 python -m pytest --no-cov -q -s tests/api/modules/school/test_account_batch_queries.py
python -m pytest --no-cov -q -s tests/api/modules/timetable/benchmark_day_start.py
```

### Obnova, diagnostika a přenos

- **Historie a obnova** (`7da2332c`). Na dvou jednorázových databázích proběhl celý `pg_dump -Fc`, kopie médií a `pg_restore`. Po dvou migracích cíle prošlo `python -m server.scripts.check_restore --compare zdroj.json`. Původní JSON vznikl stejnou verzí příkazu bez `--compare`. Počty ve 183 tabulkách, 76 otisků a kontrola médií se shodovaly. V datech byla jedna příloha, koncept akce a dvě verze pracovního vztahu osoby bez účtu. Na cíli změna režimu akce při zachování počtu řádků změnila pouze otisk `school_events`. Po vrácení transakce se inventura opět shodovala. Samostatný test zachytil změnu minut v podepsané třídnici při stejném počtu řádků.
- **Ochrana vyřazených údajů.** Nová potvrzení údržby obsahují otisky identifikátorů událostí. S nezávislým registrem lze po částečné obnově zjistit i návrat vyřazeného řádku nebo původního obsahu po minimalizaci. Starší potvrzení umožňují kontrolu na úrovni dávky. Registr musí správce držet mimo zálohu. Zkouška nezahrnovala ztrátu hostitele ani provozní cíle RPO a RTO.
- **Diagnostika** (`d01cc5d9`). Přes místní HTTP na Uvicornu se společnými obsluhami chyb a filtry API vrátila chyba SQL stav 503 a neočekávaná výjimka 500. V odpovědích a zachycených výstupech nebyly značky z URL, hlaviček, těla a parametrů SQL. Log zachoval službu, operaci, výsledek a serverové ID požadavku. Samostatný test médií ověřil čtení nepřipojeného souboru výhradně nahrávajícím a stav 403 pro obsah i náhled od okamžiku expirace. Zkouška nepokrývá fyzické odstranění po expiraci. Čtenáře, příjemce, dobu uchování a likvidaci starších kopií provozních logů musí potvrdit správce instalace. Caddy, Docker a centrální sběr jsou mimo tento test.
- **Převod roku a přenositelnost** (`c01357e2`). Po opakování převodu zachoval přenosný soubor SQLite podepsanou hodinu, účastníky a sedm minut zpoždění pouze v původním roce. Kontrolní soukromá poznámka v souboru chyběla. Export zahrnuje i vybraná pole mimořádných hodin a historii ukončených členství. Pro plnou obnovu použijte databázovou zálohu a média. Souhrny personalistiky mají samostatný export.

### Personalistika a nasazení

`78e70807` přidává pod `/api/v1/school/personnel` pracoviště instituce, pracovní vztahy osob a souhrny k datu. Zaměstnavatelem je organizace instituce. Osoba může být bez účtu a mít více vztahů. Identitu vztahu určuje organizace, zdroj a reference. Platnost začíná včetně `valid_from` a končí před `valid_to`. Bez konce je vztah časově neomezený. Rozsah má nejvýše čtyři desetinná místa a jednotku `fte` nebo `hours_per_week`. Hodiny výuky jsou samostatné pole `teaching_periods` s výchozí nulou. Kvalifikace dál vede Škola.

| Právo                | Rozsah                                                                 |
| -------------------- | ---------------------------------------------------------------------- |
| `personnel.read`     | Pracoviště, historie vztahů osoby, souhrn a porovnání s druhým zdrojem |
| `personnel.write`    | Založení pracoviště, zápis vztahu a nová verze opravy s důvodem        |
| `personnel.planning` | Osoba, pracoviště, platnost a kladný počet hodin pro plánování         |
| `personnel.export`   | Samostatně auditovaný export souhrnu s ověřením revize                 |

V testu tvoří 0,25 a 0,50 na prvním pracovišti a 0,25 na druhém jeden celý úvazek a jednu osobu za organizaci. Různé jednotky zůstávají oddělené. Porovnání přes `/summary/compare` vrací rozdíly bez přičtení druhého zdroje. Oprava vyžaduje `corrects_id`, `expected_revision` a `correction_reason`. Starý souhrn po opravě vrací při exportu 409. Test `11e5a12a` na PostgreSQL ověřil, že po dobu výpočtu drží export sdílený zámek oprávnění. Jakmile proběhne odebrání práva, stejný požadavek skončí 403.

Před nasazením postupujte podle oddílu o migraci a návratu výše. Na kompletní instalaci po migraci ověřte v `bod_modules` revizi 36 pro Školu a 6 pro kalendář. Vzniknou dvě tabulky `school_workplaces` a `school_employments`, ochrana historie pracovních vztahů proti přepisu v PostgreSQL a volitelný sloupec `school_events.teaching`. Ze stávajících učitelů se automaticky vytvoří nula pracovních vztahů. Nové účty ani personální role se hromadně nepřidělují. Před importem potvrďte odpovědnost za úplnost zdroje a přidělte práva konkrétním rolím. Při návratu ověřte také mezitím provedené opravy a nezávislý registr údržby auditu.

### Kontrola poslední změny kódu `11e5a12a`

| Sada                                                                                 | Prošlo | Přeskočeno |
| ------------------------------------------------------------------------------------ | -----: | ---------: |
| `scripts/run python3 scripts/checks.py unit --suite integration`                     |     90 |          0 |
| `scripts/run python3 scripts/checks.py unit --suite deploy` s Resticem 0.20.0        |     52 |          0 |
| Devět souborů ze zadání, dopady akcí do výuky a personalistika                       |     89 |          0 |
| Import 600 osob s vydáním 500 účtů, počty dotazů, přenosný export a přístup k médiím |     13 |          0 |

Sady se překrývají. TestClient upozornil na budoucí změnu podpory httpx. Ruff ověřil 55 změněných souborů Pythonu a mypy 519 zdrojových souborů. Prošla kontrola OpenAPI a v oddělené kopii i `pnpm gen:api`. Schéma bylo shodné s verzí ve větvi. Vygenerovaný klient zůstal mimo pracovní větev. Nasazení na školní server neproběhlo.

## Kontrola vrácení výuky a přenosu do revize `fdf48ec7`

### Opravy po závěrečné kontrole

- **Vrácení mimořádné hodiny** (`d2978756`). Před opravou vracel PostgreSQL při vrácení přes kalendář 409 a SQLite při vývozu mimořádné hodiny do ICS 422. Modul rozvrhu má nově revizi 23. PostgreSQL dovolí přechod ze zrušené hodiny zpět na publikovanou v transakci vrácení konkrétního aktivního dopadu, který hodinu obsahuje. Přímý pokus o změnu stavu bez této vazby test odmítl. Po vrácení dostane nový příkaz se starým náhledem 409. Opakování původního příkazu zachová výsledek. Ve stejném odběru i exportu ICS zůstalo UID, během odpadnutí přibyl příznak zrušení a po vrácení zmizel.
- **Oznámení** (`afb74662`). U běžné hodiny se před akcí, po odpadnutí a po vrácení shodovala data denního i týdenního rozvrhu žáka, přehledu výuky učitele, změn v suplování a oznámení. U mimořádné hodiny používá API typ `timetable.lesson_changed` se zdrojem `timetable_extra_lessons`. Učitel, žák a oprávněný rodič obdrželi v aplikaci každou ze tří změn právě jednou. Náhled ani opakování příkazu nepřidaly další zprávy. Oznámení po expiraci přístupu rodiče zmizela. Dodatečné přidělení práva jinému rodiči mu starší oznámení nezpřístupnilo. Ověření se týká schránky API. Doručení na fyzické zařízení a zobrazení ve webu vyžadují propojenou instalaci.
- **Přenosný export** (`fdf48ec7`). Tabulka `calendar_impact_lessons` propojuje přes `impact_id` rozhodnutí v `timetable_calendar_impacts` s běžnou nebo mimořádnou hodinou. Export obsahuje identifikátory a časy akcí, sérií a výskytů a historii rozhodnutí o mimořádných hodinách. Po vrácení společné akce byly v SQLite dohledatelné obě hodiny. Test kontroluje v celém souboru nepřítomnost soukromého textu akce, důvodů a poznámek z původního záznamu. U nepřipojených souborů zůstávají technická metadata, název je prázdný a obsah se nepřenáší.

### Ověření migrace

Na odděleném PostgreSQL 16 vznikla databáze s modulem rozvrhu z `873d4cb1` v revizi 22, testovacím účtem a souborem. Po dvou spuštěních aktuální migrace byla v `bod_modules` revize 23 a databáze používala novou kontrolu vrácení. Následoval `pg_dump -Fc`, kopie médií a `pg_restore` do druhé databáze. Po migraci cíle a spuštění `check_restore --compare` se shodovaly počty ve 183 tabulkách, 76 otisků a kontrola médií. Před nasazením zálohujte databázi, konfiguraci a média. Při návratu ke staršímu kódu použijte konzistentní kopii z doby před migrací a postup výše.

### Výsledky posledního běhu

Na revizi `fdf48ec7` prošlo 92 z 92 integračních a 52 z 52 deploy testů bez přeskočení. Samostatně prošlo všech 41 případů kalendáře, přístupů, oznámení a třídnice, 5 testů exportu a 48 kontrol bez značek PostgreSQL a Redis včetně personalistiky, účtů a převodu roku. Sady se překrývají. TestClient upozornil na budoucí změnu podpory httpx. Prošel Ruff nad 59 soubory Pythonu změněnými vůči developu, mypy nad 519 zdrojovými soubory i kontrola OpenAPI. Veřejné schéma API se při této kontrole nezměnilo.

Při opakování N06 na stejném stroji a se stejnou zátěží proběhlo bez generátoru i s restartem po 360 požadavcích bez chyby. Bez generátoru dosáhl p95 rozvrhu, docházky a odevzdání postupně 75,4 ms, 74,7 ms a 69,0 ms. Při restartu byly hodnoty 87,6 ms, 89,0 ms a 70,9 ms. Druhý pokus se dokončil po čekání 37 ms a výpočtu 2 574 ms. Maximum RSS procesu testu bylo v obou případech 336,2 MiB, u potomka 199,8 MiB.

Při 1, 100 i 500 účtech použil náhled 22 SELECT a potvrzení 29 SELECT. Vydání trvalo postupně 0,251 s, 3,290 s a 15,392 s. Výsledky jsou místní měření na fiktivních datech.

## Doplnění pěti bodů z kontroly 29. 12. 2026

### Kalendář a obnova

- Před potvrzením výběru hodin volejte `POST …/teaching-impact/preview`. Pro nový zápis pošlete do `/apply` stejný výběr, důvod, revizi dopadu a `expected_selection_revision` z náhledu. Při záměně 5. a 12. ledna vrátil server 409 se starou revizí výběru i bez ní. Ani jednu hodinu nezrušil. Zdroj mimo školní rok cílových skupin vrací 422. Chybějící zveřejněná verze pro zdrojový den vede k `unavailable`. Při nulovém dopadu zůstává bez práv k docházce stav `restricted`.
- Kontrola obnovy zahrnuje všechny sloupce tabulek instalovaného hodnocení. Test na PostgreSQL zvlášť změnil známku a obsah její revize. Při stejných počtech řádků se v obou případech změnil odpovídající otisk. Po samostatné zkoušce `pg_dump -Fc` a `pg_restore` čisté instalace do jiné databáze se shodovalo 183 počtů a 91 otisků. Obě strany porovnejte stejnou verzí `check_restore`. Starší protokol neobsahuje otisky hodnocení.

### Převod roku a personalistika

Migrace Školy na revizi 36 mění v PostgreSQL omezení překryvu zařazení a vytváří rozsah UUID `bod_study_field_range`. Připravte zálohu a čas na přestavbu indexů tabulky `class_enrollments`. Souběžně lze evidovat dvě různé třídy s různými vyplněnými obory. Chybějící obor koliduje se všemi obory. Výjimka při převodu více studií vyžaduje `source_class_id`. Sloučení obou studií do jedné třídy je chybou. Náhled vypisuje jednotlivá zařazení, výsledek počítá postupující osoby jednou. V detailu žáka je celé pole `enrollments`. Původní `enrollment` má hodnotu jen při jediném zařazení. Test ověřil oba roky a skupiny, opakování příkazu i čtyři vazby na třídy a obory v přenosném SQLite.

Pod `/api/v1/school/personnel/summary` přibyly tři operace.

- `GET /export-preview` vyžaduje `personnel.export`. Vrací organizaci, datum a revizi pro auditovaný `POST /export`. Samotné právo exportu neotevírá čtení historie či běžného souhrnu.
- `GET /period` vyžaduje `personnel.read`. Vrací součty mezi změnami platnosti vztahů, včetně nulových úseků. Zadejte organizaci, počátek včetně a konec výlučně. Limit je 1 000 úseků.
- `POST /period/compare` používá stejné právo, období, `expected_revision` a pole `periods` z druhého zdroje. Rozlišuje chybějící úsek a dodané nulové součty. Porovnává organizaci a pracoviště i při různém rozdělení období. Překryv či přesah vrací 422, zastaralá revize 409.

### Provozní zkouška AUD-110

V oddělené síti Dockeru běžely PostgreSQL 16, Redis, skutečná aplikace na Uvicornu a samostatný testovací sběrač přijímající proud `docker logs --follow`. Python 3.12 použil závislosti z `uv.lock`. Bylo vypnuté doručování i přístupový log. Databáze měla `log_min_messages=fatal`, `log_min_error_statement=panic` a `log_parameter_max_length_on_error=0`. Zkouška použila `json-file` s rotací 3 × 10 MB. Timeout SQL vyvolal 503, výjimka 500. Obě odpovědi měly nové ID. Čas, služba, operace, stav a ID se shodovaly mezi API a sběračem. Testovací hodnoty z cesty, dotazu, hlaviček, těla a parametru SQL se v kontrolovaných výstupech neobjevily.

Pro opakování spusťte výhradně v jednorázové testovací instalaci bez vnějšího přístupu a s prázdným pracovním adresářem `BOD_DISPOSABLE_PROBE=1 python -m tests.api.support.diagnostics_probe` s dostupnými balíčky repozitáře. Příkaz spouští aplikaci včetně migrací, používá smyčku localhost a zapisuje `evidence.json`. Testovací cesta se do běžného API neregistruje. Uložte samostatné výpisy služeb v UTF-8 a ověřte je příkazem

```sh
python -m server.scripts.check_diagnostics --evidence evidence.json \
  --api api.log --database db.log --collector collector.log --max-age-hours 1
```

Hodina byla mez stáří vzorku API při zkoušce. Kontrola odhalí starý záznam v dodaných výpisech. Samotná rotace podle velikosti dobu uchování nezaručuje.

| Vrstva zkoušky      | Čtenář a příjemce                                                   | Vlastník a odstranění kopií                                                                                      |
| ------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| API a Docker        | Správce testovací instalace, izolovaný sběrač                       | Správce testu odstraní po běhu kontejnery i výpisy.                                                              |
| PostgreSQL          | Správce testovací databáze a místní kontrola výpisu                 | Správce testu odstraní po porovnání zdroj, obnovený cíl a archiv.                                                |
| Sběrač              | Správce testu a místní kontrola shody                               | Správce testu po kontrole odstraní sběrač a výstup.                                                              |
| Nepřipojená příloha | Pouze nahrávající po dobu 24 hodin, bez předání v přenosném exportu | Správce spouští `server.scripts.maintain_records`. Po expiraci test ověřil odebrání přístupu, záznamu i souboru. |

Před pilotem musí provozovatel doložit přístup, příjemce, vlastníka, časovou lhůtu a odstranění starších kopií v reálném centrálním sběru a zálohách. Tato zkouška nepokrývala produkční infrastrukturu, Caddy, web ani CI.

### Výsledek ověření

Po úpravě detailu žáka na `e58353b8` prošlo 96 z 96 integračních testů na oddělených PostgreSQL a Redis a 52 z 52 testů nasazení. Žádný se nepřeskočil. Integrační sada ohlásila tři varování. Při cíleném běhu upozornil TestClient na budoucí změnu podpory httpx. Dva další regresní scénáře z `802e5672` pro záměnu hodin a fyzické odstranění přílohy prošly na SQLite i PostgreSQL. Prošly také Ruff nad 71 změněnými soubory Pythonu, mypy nad 521 zdrojovými soubory, kontrola OpenAPI a v dočasné kopii generování klienta příkazem `pnpm gen:api`.

### Přejímka skutečného sběru AUD-110

**Backend je připravený. Produkční přejímka čeká na první nasazení.** K 29. 12. 2026 produkční instalace se sběrem logů ještě neexistuje. Před nasazením určete pro každou vrstvu vlastníka, příjemce, oprávněné role a schválenou dobu uchování včetně starších kopií.

Obě kontroly od revize `0fdd4f63` přijímají chybové záznamy API se stavem 500 nebo 503 v prostém textu i v poli `log` formátu Docker `json-file`. Odmítnou další obsah za ID požadavku, včetně připojených SQL parametrů. Při zkoušce prošlo 28 testů diagnostiky, doručení a přístupu k přílohám.

Po nasazení ověřte doručení na existujících záznamech. Testovací sondu v produkci nespouštějte. Po uplynutí schválené lhůty vyhledejte stejné záznamy ve sběrači a jeho kopiích. Zaznamenejte čas kontroly, rozsah hledání, výsledek a případné schválené výjimky. Samotné stáří nejstaršího záznamu ve výpisu neprokazuje, že proběhlo mazání.

Pro kontrolu bez vyvolání chyby použijte na zabezpečeném místě dva nezávislé výpisy jedné instalace. První obsahuje existující chyby API, druhý odpovídající výstup sběrače včetně jeho nejstarších dostupných záznamů. Zahrňte i období před hranicí uchování. Export omezený jen na schválené období by skryl případné překročení lhůty. Zachovejte původní řádek API s časem, službou, operací, stavem a stejným pseudonymizovaným ID v obou souborech. Ostatní obsah před předáním odstraňte. Výpisy nepatří do repozitáře.

```sh
python -m server.scripts.check_log_delivery \
  --api "$API_LOG" --collector "$COLLECTOR_LOG" \
  --as-of "$EXPORT_TIME" --max-age-hours "$APPROVED_HOURS"
```

`EXPORT_TIME` je společný čas uzávěrky v ISO 8601 s časovým posunem. `APPROVED_HOURS` je schválená maximální doba uchování ve sběrači v celých hodinách. Kontrola používá čas původní události a vypisuje pouze počty. Prázdný vzorek ani záznamy testovací sondy neprojdou. `sample_matches` vyjadřuje shodu v předložených výpisech. Pro přejímku přiložte i účinnou konfiguraci uchování, rozsah exportu, seznam příjemců a oprávněných rolí a důkaz o odstranění po uplynutí lhůty pro indexy, repliky a archivy. U každé vrstvy zaznamenejte vlastníka a schválené výjimky.

### Bod 4 · Kontrola tříd a školních roků po obnově

Od revize `dfb733b5` počítá `server.scripts.check_restore` otisky ze všech sloupců každé tabulky uvedené v manifestu instalovaného modulu Škola. Do protokolu ukládá jeden otisk za tabulku. Ověření na PostgreSQL 16.16 prošlo pro samotné jádro, jádro se Školou i úplnou instalaci. V úplné instalaci se počet otisků zvýšil z 91 na 105 při 183 kontrolovaných počtech řádků.

**Před zálohou vytvořte nový výchozí protokol na zdroji.** Zdroj i obnovenou kopii kontrolujte stejnou verzí nástroje a se stejnou sadou modulů. Protokol z `00cb0803` postrádá 14 otisků. I při nezměněných datech proto nová kontrola proti němu skončí kódem 1. Pokud máte pouze starší protokol, nelze z něj zpětně doložit shodu nově zahrnutých údajů.

Po `pg_dump -Fc` a `pg_restore` do druhé databáze vrátilo `--compare` pro nezměněnou kopii kód 0. Při odebrání třídního učitele nebo přejmenování třídy označilo v `changed_links` tabulku `classes`. Při změně názvu nebo konce školního roku označilo `school_years`. Každý zásah skončil kódem 1 s prázdným `changed_counts`. Současnou změnu obou tabulek nástroj ohlásil v jednom výsledku.

## Dotažení předávky po revizi `69713e2b`

### Nastavení matriky a přístupů

- **AUD-018 a AUD-021** (`7e468b72`). Na rozhodnutí matrikářky čeká povinnost uvádět důvody nástupu a odchodu. Výchozí režim se zachovává. Po schválení lze nastavit `REQUIRE_COMPLETE_STUDY_EVENTS=true`. Pro ruční nástup a přestup do školy pak platí stejné povinné kódy oboru, formy a důvodu jako u importu. Ukončení a přestup ze školy vyžadují důvod. Platí také pro opravy. Chybějící údaje v dosavadní historii se nedoplňují odhadem. Obě varianty prošly na SQLite a PostgreSQL.
- **AUD-005 a AUD-112** (`16652c5a`, `940276d9`). Správce před přepnutím připraví klíč `CREDENTIAL_ENCRYPTION_KEY`, předání kódu a případně SMTP. Eliáš převede Nastavení a demo na postup s náhledem výše. Do té doby zůstávají staré cesty dostupné a v OpenAPI mají označení `deprecated`. Po nastavení `REQUIRE_ACCOUNT_INVITATIONS=true` vrátí oprávněnému uživateli oba starší vstupy `POST /admin/users` a `POST /admin/users/generate` stav 409 s důvodem `account_invitation_required`. Starší školní import zakládá účty včetně rodičů jako neaktivní a čekající na vydání pozvánky. Nový režim zneplatní rozpracovaný náhled tohoto importu. Založení prvního správce, dokončení změny už vydaného dočasného hesla a obnova hesla zůstávají dostupné. Aktivace končí odpovědí 204.
- Obě volby jsou ve výchozím stavu vypnuté. Všechny procesy instalace musí používat stejnou konfiguraci. Při změně restartujte procesy a obnovte náhledy. Pro návrat nastavte příslušnou volbu na `false`. Již čekajícím účtům vydejte pozvánku. Návrat nastavení je automaticky neaktivuje. Tyto změny po `69713e2b` nepřidávají databázovou migraci.

### Obnova a přenos dat

**AUD-012, AUD-111, AUD-112, N01 až N04, K23 a K29** (`a3cd01a9`, `d4562e43`, `5c054d55`, `b38858eb`, `036bc1ee`). Pro kontrolu je potřeba stejná verze zdroje, cíle a nástroje. Vytvořte nový výchozí protokol před zálohou. Kontrola obsahu nově zahrnuje tabulky všech instalovaných agend. V úplné zkušební instalaci tak vzniklo 165 otisků namísto dřívějších 105. Změnu úvazku nebo zvonění zachytí i při stejném počtu řádků. Tajemství přihlašování se do protokolu nevypisují.

Při zkoušce dvou fiktivních škol měly CSV různé pořadí sloupců. Po odvolání vadného importu se nepodařilo starý náhled potvrdit. Opakování opraveného importu zachovalo identitu. Ověřili jsme rodinné vazby, jmenovce, opravenou studijní událost, nového prváka a dva náhledy převodu roku. Před obnovou i po ní vítězný příkaz vrátil stejný výsledek, druhý plán dostal 409 a vznikla jediná kopie výukového plánu.

Zkouška vytvořila pro každý zdroj čistý cíl v jiném kontejneru. Použila `pg_dump -Fc`, média, Restic 0.20.0 s kontrolou dat, `restore --verify`, `pg_restore` a dvojí spuštění migrací. Klíč MFA a registr schválených vyřazení zůstaly oddělené od archivu v rámci stejného testovacího hostitele. Obnova zachovala výjimku z vyřazení, vyřazený záznam chyběl a vlastní schválení bylo odmítnuto. V obou relacích skončilo čtení i zápis bez odebraných práv stavem 403. Po potvrzení OTP dostaly původní relace 401 a nové přihlášení uspělo. Druhý správce dokončil registraci MFA zahájenou před zálohou.

| Škola | Od začátku zálohy do zahájení obnovy | Obnova včetně porovnání | Od zahájení obnovy po přihlášení | Shodné tabulky exportu |
| ----- | -----------------------------------: | ----------------------: | -------------------------------: | ---------------------: |
| 1     |                               4,10 s |                 11,67 s |                          13,84 s |                     55 |
| 2     |                               4,04 s |                  4,00 s |                           4,85 s |                     55 |

Časy zahrnují souběh dalších testů. Provozní odstávku, ztrátu hostitele a splnění RPO a RTO posoudí správce po schválení cílů školou. Potřebuje samostatné úložiště, nezávislou správu klíčů, plánovač a ověřené doručení výstrah. Čas obsluhy dvou skutečných škol zůstává k měření.

```sh
python -m pytest --no-cov -q -s tests/api/application/drill_school_restore.py
DATABASE_URL=sqlite:// python -m server.scripts.compare_school_exports "$BEFORE" "$AFTER"
```

První příkaz vyžaduje místní Docker s obrazem `postgres:16-alpine` a Restic v cestě. Druhý příkaz je samostatná kontrola pro druhého správce. Předejte mu dva nezávislé soubory formátu `bod-school-1` ze stejného okamžiku. Nástroj čte SQLite jen pro čtení. Porovná manifest kromě času vytvoření, sloupce, klíče a obsah včetně přiložených souborů po řádcích. Kód 0 značí shodu, 1 rozdíly, 2 neplatný vstup. Změněné jméno účtu a stejně velká změněná příloha se projevily jen názvy tabulek `users` a `attachment_contents`. Druhý správce ověří účel a rozsah exportu se školou. Extrakt nezahrnuje například přihlašovací údaje, známky ani pracovní vztahy. Obsah připojených souborů vyžaduje při exportu `--include-attachments`.

### N05 a AUD-110

V `3b204909` přibyla kontrola dopadu personalistiky na aktivní učitele celé instalace. Na izolované PostgreSQL kopii ji spusťte k rozhodnému dni. Volitelný parametr `--minutes-per-review` vyplňte podle vzorku práce personalisty. Odhad násobí tento čas počtem učitelů bez platného vztahu. Bez údaje o čase vrátí `null`. Zvlášť jsou uvedení učitelé bez účtu a učitelé s platným vztahem bez hodin výuky. Skript žádný vztah nezakládá. Personalista potvrdí úplnost a náklady migrace.

```sh
python -m server.scripts.personnel_impact --as-of 2026-09-01
```

Od `97f9e3a9` lze doplnit kontrolu doručení o pozdější výpisy sběrače a každé jeho kopie. Použijte stejnou pseudonymizaci jako při první kontrole. Čas druhé kontroly musí být alespoň o celou schválenou dobu uchování později.

```sh
python -m server.scripts.check_log_delivery \
  --api "$API_LOG" --collector "$COLLECTOR_LOG" \
  --as-of "$EXPORT_TIME" --max-age-hours "$APPROVED_HOURS" \
  --follow-up-at "$LATER_TIME" --follow-up-api "$LATER_API" \
  --follow-up "$LATER_LOG" --follow-up "$LATER_COPY"
```

Od `bce4b742` lze parametrem `--follow-up-api` dodat nezávislý čerstvý výpis API ze stejné instalace. S tímto parametrem musí každý pozdější výpis sběrače obsahovat pro každý vzorek právě jeden záznam se shodným ID, časem, operací a stavem. Bez parametru se u čerstvých záznamů ověřuje pouze jejich přítomnost a formát. Přetrvávající původní ID, prošlý záznam nebo prázdný zdroj zabrání kladnému výsledku `retention_sample_passed`. Kontrola platí pro předložené výpisy. Produkční sběr, rozsah kopií a skutečné mazání musí doložit provozovatel po nasazení.

### Rozvrh, rodina a souběh změn

- **AUD-040, AUD-041, AUD-075, K11 a K19** (`0b1e8701`). Rodič s rozdílnými ID osoby a účtu měl dvě děti s odlišnými lhůtami. Po migraci byla v exportu i odběru jen správného dítěte učebna uvedená pouze kódem. Zrušení zachovalo UID hodiny a vrátilo `STATUS:CANCELLED`. V den konce oprávnění vrátil odběr i export 403 a odběr druhého dítěte dále fungoval. Změnu suplujícího po migraci ověřuje další případ v `test_calendar_history.py`. Eliáš s rodinou ověří chování reálného klienta ICS včetně jeho mezipaměti.
- **K07 a AUD-112** (`6e8d7bac`). V `test_timetable_operations.py` si dva rozvrháři ve stejné revizi vybrali jednu volnou učebnu pro různé části souběžného bloku. Potvrzení na PostgreSQL vrátila 200 a 409. Opakování vítězného příkazu vrátilo stejný výsledek. Po odnětí práva dostalo opakování i vrácení 403. Zůstalo jediné umístění ve dvou hodinách stejné skupiny. Žák neměl přístup k návrhu. Obnova návrhu po konfliktu ve webu a viditelnost otevřené karty po odnětí práva patří do společné přejímky.
- **AUD-116**. Backendový náhled, dávka a vrácení mají samostatné scénáře. Dokud klient posílá každý den samostatně, výpadek mezi dvěma HTTP požadavky může ponechat část výběru uloženou. Eliáš převede klienta na dávku a ověří pohledy po změně i vrácení.

### N06 a K07 na PostgreSQL

Běhy `fce1b10d` a `b8382492` použily Apple M2 s osmi jádry a 8 GiB paměti. Docker měl 4 CPU a 3 043 840 000 bajtů paměti. Lokální obrazy PostgreSQL 16.16 a Redis 7.4.12 měly zkrácené identifikátory `f2f98726820d` a `8da19c7399dc`. Testy vyžadují prázdné jednorázové služby v `TEST_POSTGRES_URL` a `TEST_REDIS_URL` a vypnuté skutečné doručování.

```sh
python -m pytest --no-cov -q -s tests/api/modules/timetable/benchmark_day_start.py
python -m pytest --no-cov -q -s tests/api/modules/timetable/benchmark_generation.py
```

Šest klientů FastAPI nad jednou třídou, jedním učitelem a jedním žákem provedlo v každé variantě 240 čtení rozvrhu, 60 zápisů docházky a 60 odevzdání úkolu.

| Varianta               | Rozvrh p95 | Docházka p95 | Odevzdání p95 | Chyby | Maximum RSS procesu testu |
| ---------------------- | ---------: | -----------: | ------------: | ----: | ------------------------: |
| Bez generátoru         |   137,4 ms |     131,4 ms |      121,3 ms | 0/360 |                 300,4 MiB |
| Po restartu generátoru |   241,3 ms |     231,9 ms |      225,4 ms | 0/360 |                 300,4 MiB |

Samostatný proces byl ukončen po převzetí úlohy před spuštěním řešiče. Skutečné čekání na vypršení rezervace trvalo 30,512 s. Druhý pokus po restartu přes API čekal ve frontě 102 ms a trval 3 837 ms při limitu 10 s. Maximum RSS potomků činilo 185 MiB. Jde o kumulativní maxima procesů. Výsledek nezahrnuje síť a provoz celé školy. Při souběžném restartu uspěl jediný příkaz, druhý dostal 409. Opakování vítězného příkazu nezahájilo třetí pokus.

Samostatná zkouška kvality má na každou třídu jednoho učitele a jednoho žáka, čtyři předměty, čtyři výukové dny a stabilní identifikátory. Váhy jsou 3 pro okna, 2 pro pozdní konce a 1 pro přesuny. Vstupní rozvrh i výsledek používají tytéž osoby, úvazky a místnosti. Původní datové sady z předávky nebyly k dispozici. Výsledky nelze porovnávat s původními penalizacemi.

| Třídy | Limit / celkový čas výpočtu | Ukončení  | Umístěno | Penalizace před → po | Neznámé časy přesunů | Neověřené kvalifikace |
| ----: | --------------------------- | --------- | -------: | -------------------: | -------------------: | --------------------: |
|     3 | 20 / 6,12 s                 | dokončeno |       48 |           13 050 → 0 |                    0 |                    48 |
|    12 | 20 / 22,72 s                | limit     |      192 |       52 200 → 4 656 |                  107 |                   192 |
|    42 | 60 / 73,03 s                | limit     |      672 |     182 700 → 17 254 |                  380 |                   672 |

Všechny tři výpočty skončily bez povinných chyb. Počet učitelů i žáků nad limitem oken klesl na nulu. U 42 tříd zůstaly pozdní konce čtyřem učitelům a čtyřem žákům. U 12 a 42 tříd se přesuny týkaly všech učitelů a žáků. Rozvrhář doplní kvalifikace a časy přesunů. Čas celé operace zahrnuje i přípravu a kontrolu výsledku mimo limit řešiče. Samostatný běh s limitem 1 s skončil po 4,90 s s důvodem `time_limit`. Pokračování proběhlo druhým pokusem a převzetí po změně podkladů dostalo 409.

### Co lze převzít na API a co vyžaduje společnou zkoušku

Tabulka se vztahuje ke kódu `6e8d7bac`. K01 až K30 jsou scénáře předávky. Uvedené soubory v `tests/api` ověřují jednotlivé části na fiktivních datech. Přijetí školou se zaznamená zvlášť.

| ID            | Místní důkaz a rozsah                                                                                                                                                                               | Další ověření a vlastník                                                                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K01           | `test_module_layout.py` a sada nasazení kontrolují registraci rozhraní a agend.                                                                                                                     | Správce ověří dostupnost ostatních agend při výpadku jedné z nich v konkrétním balíku.                                                                               |
| K02, K10, K22 | `test_study_import.py`, `test_registry_reconciliation.py`, `test_person_identity.py` a `test_account_issuance.py` pokrývají historii oprav, jmenovce, propojení osob, členství a vydání přístupu.   | Matrikářka dohledá z karty studium k datu a projde cestu od nálezu po opravený souhrn. U učitele porovná obě historie s rozvrhářem.                                  |
| K03, K04, K11 | `test_attendance.py`, `test_classbook_delegations.py`, `test_personal_calendar_and_notices.py` a `test_calendar_history.py` kontrolují minuty, opravy podpisů, odvolání pověření a přístup k dětem. | Učitel a rodina s Eliášem projdou AUD-031, AUD-033, AUD-044, AUD-045 a AUD-100 včetně přílohy, částečného dne, podpisu při suplování a skutečného příjmu připomínky. |
| K05, K06      | `test_activity_result_recovery.py`, `test_activity_grades.py`, `test_assessments.py` a `test_classification.py` ověřují vazbu pokusu na hodnocení, schválená pravidla a opravy uzávěrky.            | Učitel potvrdí pravidla školy, slovní a kompetenční hodnocení. Rodina zkontroluje odkazy oběma směry.                                                                |
| K07, K08, K09 | `test_timetable_operations.py`, `test_timetable_audit.py`, `test_extra_lesson.py` a `test_reservation_series.py` pokrývají střet zápisů, náhradní výuku, kolize a zastaralé změny série.            | Rozvrhář ověří důvody vyřazení a úplnost hledání po dvou přesunech. Správce učeben ověří změny kapacity.                                                             |
| K12, K13, K14 | `test_channels.py`, `test_message_delivery.py`, `test_attachments.py` a `test_push_delivery.py` kontrolují historii při vstupu do skupiny, adresáty, přílohy a zrušení čekajícího doručení.         | Škola rozhodne o rozsahu historie a významu potvrzení. Eliáš ověří příjem a duplicity na telefonu.                                                                   |
| K15, K16      | `test_assignment_lesson_link.py` a `test_activity_recovery.py` ověřují vazbu na hodinu, obnovu konceptu a kompatibilitu uložených odpovědí včetně živé aktivity.                                    | Učitel a žák projdou vrácení a nový pokus s přílohou před termínem, odmítnutí po termínu a přerušení sítě.                                                           |
| K17           | `test_media_permissions.py` kontroluje oprávnění a životnost souborů.                                                                                                                               | Škola vybere dokument, vlastníka, uchování a předání spisové službě.                                                                                                 |
| K18, K19, K24 | `test_calendar_occurrence_impact.py`, `test_calendar_teaching_impact.py` a `test_calendar_history.py` kontrolují výskyt, zachované hodiny, vrácení a odběr.                                         | Eliáš a rozvrhář porovnají čas, učitele a učebnu v rezervacích, třídnici a kalendáři rodiny.                                                                         |
| K20, K25, K26 | Přenos z přijímacího řízení, párování plateb a objednávky obědů nemají v této předávce schválený zdroj dat ani dokončenou přejímku.                                                                 | Škola zvolí vlastníka a službu. Další agendu lze navrhnout po potvrzení poptávky.                                                                                    |
| K21, K23      | `test_classbook_summary.py`, `test_school_export.py` a obnova dvou škol dokládají souhrny, export a zjištění rozdílů.                                                                               | Škola porovná s tiskem opravenou sestavu k rozhodnému dni. Druhý správce samostatně vysvětlí rozdíly exportu a rozsah přenosu.                                       |
| K27, K28      | Ověření na fyzických telefonech a přístupnost vyžadují klienta.                                                                                                                                     | Eliáš s uživateli projde slabý signál, klávesnici, čtečku a návrat fokusu.                                                                                           |
| K29, K30      | `test_privileged_access.py`, `test_calendar_batches.py` a `drill_school_restore.py` kontrolují odebraná oprávnění, vazbu na školu a oddělené obnovy.                                                | Škola schválí matici práv. Provozovatel před centralizací ověří souběh shodných ID, oddělení front, souborů, mezipaměti a obnovu jediné školy za provozu druhé.      |

U AUD-115 obsahuje rozdíl backendu od `67e32c57` zejména pevné školní termíny a jejich zdroje v `czech_terms.json`, číselné klíče databázových zámků a horní mez databázového typu pro počet hodin. Data škol, měřicí limity a místní adresy zkoušek patří do testovacích scénářů. Oba autoři projdou finální rozdíl před sloučením včetně klienta a ukázek. AUD-002, AUD-003, AUD-101, AUD-113 až AUD-115, HIST-001 a BUSINESS-001 vyžadují společné nebo provozní podklady. Místní měření neposkytují srovnání s Bakaláři.

### Výsledky ověření kódu do `6e8d7bac`

Na Pythonu 3.12.2 prošlo 1 046 testů API bez značek PostgreSQL a Redis ve třech oddělených výběrech (172, 581 a 293). Seznamy souborů pokryly všech 97 souborů `test_*.py` v `tests/api` bez překryvu. Na poslední revizi kódu prošlo dalších 107 ze 107 integračních testů na oddělených službách PostgreSQL a Redis a 52 z 52 testů nasazení. Žádné případy se nepřeskočily. Integrační sada hlásila tři varování, místní běhy upozornily na budoucí změnu podpory httpx v TestClientu. Měření zátěže, kvality a obnova dvou škol se spouštěly zvlášť. Běhy byly bez měření pokrytí.

Prošla kontrola OpenAPI, mypy nad 524 zdrojovými soubory a Ruff nad 84 změněnými soubory Pythonu od `67e32c57`. V oddělené kopii `97f9e3a9` prošlo `pnpm gen:api` včetně generování klienta. Výsledné OpenAPI bylo bajtově shodné s verzovaným schématem. V pozdějších změnách se smlouva API nezměnila. Generované soubory klienta jsou v repozitáři ignorované. Web, demo ani nasazení školy se neměnily.

```sh
python -m pytest --no-cov -q -rs -m 'not postgres and not redis' tests/api
scripts/run python3 scripts/checks.py unit --suite integration
scripts/run python3 scripts/checks.py unit --suite deploy
```

## Doplnění předávky po `d272d898`

### Přechod matriky a účtů

**AUD-005, AUD-018, AUD-021 a AUD-112** (`c5552288`). Před přepnutím pravidel spusťte na izolované kopii PostgreSQL se stejnou sadou modulů a konfigurací následující příkaz.

```sh
python -m server.scripts.transition_impact
```

Transakce pouze pro čtení spočítá aktivní dočasná hesla, vazby osob k prověření, čekající aktivace a problematické pozvánky. Ověří formát klíče a přítomnost nastavení SMTP. Doručení ani možnost dešifrovat dříve uložená data tím ověřena není. Ve studijních událostech kontroluje kódy podle pravidel importu, vynechá nahrazené verze a rozliší chybějící a neznámé hodnoty. Jedna událost může mít více nálezů.

Na SQLite i PostgreSQL po opravě klesl počet událostí s chybějícím důvodem z jedné na nulu. Po odvolání pozvánky vzrostl počet čekajících účtů k prověření z nuly na jeden. Výstup obsahoval jen souhrny. Matrikářka rozhodne o důvodech nástupu a odchodu. Správce a Eliáš připraví přechod klientů na pozvánky. Obě výchozí volby zůstávají vypnuté.

### K07 a K08 na fiktivních datech

**Generátor** (`fc685fbc`, PostgreSQL 16). Rozšířená varianta má 24 žáků ve třídě, dvě poloviny pro dělené hodiny, společnou výuku a dvakrát více učitelů než tříd. Cílem je umístit všechny hodiny bez povinných chyb a nezhoršit celkovou penalizaci. V každém běhu porovnáváme stejné vstupy před optimalizací a po ní. Původní zadání z předávky chybí, proto nelze srovnávat historická skóre.

| Třídy | Žáci / učitelé |      Umístěno | Limit / celkový čas | Penalizace před → po | Nad limitem oken U / Ž | Pozdní konce U / Ž | Neznámé přesuny / neověřené kvalifikace |
| ----: | -------------: | ------------: | ------------------: | -------------------: | ---------------------: | -----------------: | --------------------------------------: |
|     3 |         72 / 6 |     132 / 132 |        20 / 21,81 s |     129 968 → 35 889 |                  6 / 0 |             6 / 72 |                                67 / 132 |
|    12 |       288 / 24 |     528 / 528 |        20 / 20,18 s |    519 872 → 177 395 |                17 / 24 |           24 / 288 |                               337 / 528 |
|    42 |     1 008 / 84 | 1 848 / 1 848 |        60 / 65,47 s |  1 819 552 → 583 107 |                62 / 36 |         83 / 1 008 |                           1 178 / 1 848 |

U a Ž udávají počty učitelů a žáků po optimalizaci. Všechny tři výpočty skončily skutečným časovým limitem řešiče a s nulou povinných chyb. Čas celé operace zahrnuje i přípravu a kontrolu. U 42 tříd zůstalo 1 008 žáků s pozdním koncem. Rozvrhář prověří kvalitu po doplnění přesunů a kvalifikací. Jednotlivý běh neposkytuje průměr ani záruku vhodnosti pro školu.

**Suplování** (`3e4da046`). Na SQLite a PostgreSQL byly ze tří náhrad po kontrole kvalifikace dostupné dvě. Omezení výstupu na jednu odpověď ponechalo hledání úplné. Omezení počtu kontrol i simulovaný posun hodin na hranici pěti sekund ukončily hledání po prvním kandidátovi s různými důvody. Po dvou změnách byl aktuální pouze druhý suplující a nebyl mezi doporučenými. Původní a první suplující měli stav `replaced`. Rozvrhář ověří zobrazení výsledků ve webu.

### K15 a vazba známky na pokus

Od `58ed9fc9` přehled práce i seznam úkolů používají stav konceptu přihlášeného žáka a stejné podmínky odevzdání. Před opravou vrátilo `GET /notifications/work` po uložení konceptu `missing`, zatímco `GET /assignments` vrátilo `draft`. Oba scénáře na PostgreSQL prošly s povoleným i zakázaným opakováním. Po vrácení bylo možné odevzdat druhý pokus s přílohou přesně v termínu. Opakování požadavku zachovalo pokus. Zveřejněná známka odkazovala pouze na druhý pokus a odkaz fungoval oběma směry. Při dodatečném zákazu opakování zůstal koncept viditelný bez možnosti odeslání. Po termínu API odmítlo vrácení práce, nové odevzdání i uložení konceptu se stavem 422. Test používá dotaz na příjemce s operátorem JSONB, který zkušební SQLite nepodporuje. Eliáš s učitelem a žákem ověří shodu obrazovek.

### Ztráta zdroje, izolace a uchování

**AUD-012, AUD-111, AUD-112, N01 až N04 a K29** (`b22822bc`). Na místním Dockeru s PostgreSQL 16 a Resticem 0.20.0 zkouška použila `Backup.capture`, `Archive.capture`, kontrolu stáří a `check --read-data`. Pro každou fiktivní školu odstranila výhradně svůj dočasný zdrojový kontejner a adresář instalace včetně médií. Na čistý cíl vrátila vybraný snímek přes `restore --verify`, ověřila balík a spustila `pg_restore` a dvakrát migrace. Ověření zahrnuje vazby, vyřazení a výjimky v auditu, přenosný export s přílohou, odmítnutí zakázaných operací v obou relacích po odebrání práv, OTP a nové přihlášení.

| Škola | Od zahájení zálohy po simulaci ztráty | Obnova a porovnání | Od simulace po přihlášení | Shoda tabulek instalace / exportu |
| ----- | ------------------------------------: | -----------------: | ------------------------: | --------------------------------: |
| 1     |                                4,91 s |             8,45 s |                   12,51 s |                          165 / 55 |
| 2     |                                4,86 s |             7,44 s |                    9,92 s |                          165 / 55 |

Časy pocházejí ze souběhu s integrační sadou a měřením generátoru na revizi zkoušky `723758da`. Konfigurace a údaje vydání jsou zkušební. Místní adaptér nahrazuje volání Compose pro databázi a média. Součástí runtime je kopie OpenAPI. Archiv, registr schválených vyřazení a klíče byly oddělené na jednom počítači. Správce se školou musí ověřit ztrátu celého hostitele, nezávislou úschovu, plánovač, doručení výstrah a splnění schválených RPO a RTO.

**AUD-110** (`bce4b742`, `b8281755`). Místní Uvicorn a PostgreSQL zpracovaly fiktivní chyby 500 a 503. Dvě samostatné instance Redis 7 bez perzistence převzaly záznamy. Ověření výpisů API, databáze a obou kopií nenašlo testovací citlivé hodnoty. Při zkušební době pěti sekund byly oba sběrače prázdné po 5,19 s a při opakování po 5,14 s od posledního zápisu. Přijaly dvě další chyby bez návratu starých ID. Nástroj pro kontrolu provozních výpisů záměrně odmítá `diagnostics_probe`. Produkční instalace zatím neexistuje. Škola schválí dobu uchování a správce ověří skutečný sběr i všechny kopie podle postupu výše.

**K30** (`723758da`). Dvě souběžné instalace měly vlastní PostgreSQL, Redis a adresář médií. Sdílely stejné hodnoty ID účtu, přílohy a položky fronty i stejný název souboru v úložišti. Obsah a uživatelé se lišili. Zablokování přihlášení v první instalaci neomezilo druhou. Čtyři přenosné exporty obsahovaly vždy správné bajty přílohy. Během zálohy a obnovy první instalace proběhlo ve druhé 55 úspěšných kontrol uživatele, souboru, stavu fronty a počítadla přihlášení. Obnovená fronta měla čekající položku, kterou šlo převzít. Druhá instalace si zachovala jediný pokus. Test povolil jen převzetí z fronty, skutečné doručování bylo vypnuté. Správce před případnou centralizací ověří také směrování mezi skutečnými instalacemi.

```sh
python -m pytest --no-cov -q -s tests/api/application/drill_school_isolation.py \
  tests/api/application/drill_school_restore.py tests/api/application/drill_log_retention.py
```

Zkoušky vyžadují Docker s obrazy `postgres:16-alpine` a `redis:7-alpine` a místní Restic. Používají vlastní dočasné služby na místní smyčce.

### Rozsah kontrol

Na Pythonu 3.12.2 prošlo na aplikačním kódu `3e4da046` všech 111 integračních testů na PostgreSQL 16 a Redis 7 a všech 52 testů nasazení. Žádné se nepřeskočily. Integrační sada uvedla tři varování. Ze souborů předepsaných v předávce prošlo 64 místních případů, zbývajících 26 patří do integračního výběru. Další výběr pro úkoly, známky, suplování, inventuru a diagnostiku měl 64 úspěšných případů. Výběry se překrývají. Celá místní sada bez PostgreSQL a Redisu se v tomto kole neopakovala.

Mimo běžnou sadu prošly tři rozšířené a tři menší scénáře generátoru i restart po dosažení limitu se zamítnutím zastaralého převzetí. Na `723758da` prošly všechny čtyři samostatné zkoušky obnovy, izolace a logování. Běhy byly bez měření pokrytí. TestClient upozornil na budoucí změnu podpory httpx.

Prošly kontrola OpenAPI, mypy nad 525 soubory a Ruff nad 16 změněnými soubory Pythonu od `d272d898`. Tyto změny nevyžadují migraci schématu ani regeneraci klienta. Při návratu ke kódu `d272d898` se dříve uložené koncepty zachovají, přehled práce ale znovu přestane zohledňovat jejich stav. Klient, demo a konfigurace nasazení se neměnily.

## Šest následných kontrol před pilotem

### K08 · Důvody vyřazení při suplování

Od `2cc66a87` přidává `POST /api/v1/timetable/substitution-recommendations` pole `rejected_candidates`. Identifikátor `candidate_id` patří osobě učitele nebo místnosti podle `kind`. Pole `reasons` obsahuje jedinečné kódy blokujících důvodů. Příklad zkrácené odpovědi pro učitele s evidovanou chybějící kvalifikací je níže.

```json
{
  "rejected_candidates": [
    {
      "candidate_id": "00000000-0000-4000-8000-000000000001",
      "kind": "teacher",
      "reasons": ["teacher_not_qualified"]
    }
  ],
  "rejection_counts": { "teacher_not_qualified": 1 }
}
```

Souhrn se počítá přímo z jednotlivých vyřazení. `limit` zkracuje jen seznam doporučení. Do vyřazení nepatří vhodné alternativy mimo limit výstupu ani neprověření kandidáti po zastavení hledání. Test `test_extra_lesson.py` ověřil při hledání místnosti i vynechání neveřejného důvodu její nedostupnosti. Rozsah oprávnění zůstal stejný. Eliáš může zobrazit důvody podle ID. Databáze se nemění, při návratu na starší API pole chybí.

### K01 · Izolace chyby databázového schématu

Správce může od `100720e8` použít `python -m server.scripts.module_status` se stejnou konfigurací modulů jako API. Nástroj čte verze, porovná očekávané a uložené revize, zkontroluje existenci tabulek a spustí čtení sloupců bez vrácení řádků. Pro každou agendu použije samostatný návratový bod v transakci pouze pro čtení. Vypíše také nedostupné závislosti. Návratový kód 0 znamená úspěch, 1 neshodu v některé části a 2 selhání přístupu k databázi.

V `test_module_status.py` na dočasném PostgreSQL přestal během provozu existovat očekávaný sloupec úkolů. API odmítlo jejich čtení bez výpisu SQL. Pouze Úkoly hlásily `schema_unreadable`. Žák dál viděl stejnou výuku a správce založil a načetl předmět. Po vrácení sloupce se čtení úkolů obnovilo. Při samostatném výpadku tabulky místností diagnostika rozlišila přímou příčinu u Učeben a závislosti Rozvrhu a Třídnice. Test neověřuje selhání společné databáze nebo importu balíčku při startu.

### K24 · Přesun hodiny do jiné místnosti

V `11edd108` prošel scénář `tests/api/workflows/test_room_change.py` na SQLite i PostgreSQL. Náhled ohlásil aktualizaci konceptu třídnice a nic nezapsal. Po jediném příkazu se změnila učebna v rozvrhu učitele i žáka, v třídnici a v dostupnosti obou rezervačních zdrojů. Původní učebna se uvolnila. Čas, skutečný učitel, výskyt a téma zůstaly zachované. Opakování téhož příkazu vrátilo stejnou odpověď, ponechalo stejný koncept a jedinou změnu hodiny. Test používá budoucí koncept bez docházky. Ochrana podepsané třídnice zůstává zapnutá.

### K07 · Porovnání stejného velkého zadání

Při úpravě návrhu se nejprve posunou společně celé sloupce výuky přes volné hodiny. Zachová se pořadí hodin a souběhy. Tento krok se vynechá u pevných hodin, obědových pravidel, časových preferencí a ve dnech s evidovanou nedostupností. Lokální přesun ponechá původní místnost, pokud je stále volná. Řešič nadále kontroluje celý návrh před přijetím zlepšení. Změny jsou v `0d0f6d11` a `8e10d171`.

| Ukazatel po výpočtu             | Původní postup | Upravený postup |
| ------------------------------- | -------------: | --------------: |
| Umístěné hodiny / povinné chyby |      1 848 / 0 |       1 848 / 0 |
| Penalizace celkem               |        583 107 |         470 515 |
| Učitelé / žáci nad limitem oken |        62 / 36 |         49 / 24 |
| Učitelé / žáci s pozdním koncem |     83 / 1 008 |      82 / 1 008 |
| Penalizace pozdních konců       |        353 684 |         308 502 |
| Učitelé / žáci s přesunem       |       84 / 996 |        84 / 744 |
| Dvojice hodin s přesunem        |          1 178 |           1 095 |
| Čas celé operace                |        63,04 s |         63,03 s |

Oba běhy použily stejných 42 fiktivních tříd, shodné váhy, výchozí penalizaci 1 819 552 a skutečný limit řešiče 60 sekund. Jde o jeden pár běhů. Při pěti dnech a pěti hodinách denně končících do 13 hodin se do tohoto času nevejde všech 32 až 33 hodin žáka. Kvalifikace zůstala neověřená u 1 848 hodin a doba přechodu u 1 095 dvojic. Rozvrhář doplní skutečné podklady a posoudí přijatelnost konců výuky.

Přímá regrese `7fc01b93` spouští řešič nad třemi třídami se 132 hodinami. Zastaví ho až po místním hledání při přechodu do další fáze. Porovná ověřený výsledek s výchozím skóre, zkontroluje počty a povinné chyby, pokles penalizace oken a zachování revize zdroje. Samostatný test pokrývá ve stejném dni dvě souběžné hodiny, omezení, zamčený vstup a obědovou přestávku.

### N06 · Začátek vyučování ve 42 třídách

V `14557786` má škola 1 008 žáků, 84 učitelů, 1 848 hodin týdně a dělenou výuku. Publikovaný týden začal 1. září 2026. Generátor upravoval samostatnou kopii. V každé třídě tři žáci načetli úterní rozvrh, čtvrtý odevzdal práci a učitel mu zapsal pět minut zpoždění. Deset klientů FastAPI střídalo 210 relací. Současně pracovalo šest klientů s rozvrhy, dva s docházkou a dva s úkoly. Každá varianta dostala vlastní čisté schéma a shodný soubor úloh.

| Varianta                  | Rozvrh p95 | Docházka p95 | Odevzdání p95 |   Chyby | Maximum RSS procesu testu |
| ------------------------- | ---------: | -----------: | ------------: | ------: | ------------------------: |
| Bez generátoru            | 1 523,2 ms |     918,0 ms |      818,8 ms | 0 / 210 |                 339,6 MiB |
| S generátorem po restartu | 2 079,4 ms |   1 569,6 ms |    1 680,3 ms | 0 / 210 |                 502,4 MiB |

První pracovník skončil po převzetí úlohy. Do uvolnění úlohy uplynulo 30,408 s. Po restartu přes API čekal druhý pokus 321 ms na převzetí. Výpočet včetně režie trval 37,344 s při limitu řešiče 30 s. Úloha skončila úplným výsledkem. Maximum RSS potomků činilo 485,3 MiB. Hodnoty RSS jsou kumulativní maxima. S během pracovníka se překrylo všech 126 čtení, 42 zápisů docházky a 42 odevzdání. Test porovnal každý rozvrh s očekávanými hodinami v publikované verzi. V databázi zkontroloval přesné vazby žáků na hodiny a úkoly, minuty zpoždění a čísla pokusů.

Měření proběhlo na Apple M2 s osmi jádry a 8 GiB paměti. Docker měl 4 CPU a 3 043 840 000 bajtů paměti. Použité obrazy byly PostgreSQL 16.16 (`f2f98726820d`) a Redis 7.4.12 (`8da19c7399dc`). Časy nezahrnují fyzickou síť a klientská zařízení. Jde o jeden běh každé varianty. Provozovatel ověří přijatelnou odezvu s vybavením pilotní školy.

Obě měření spusťte na prázdných jednorázových službách v `TEST_POSTGRES_URL` a `TEST_REDIS_URL` s vypnutým skutečným doručováním. U N06 lze zkrátit zkoušku nastavením `BOD_BENCHMARK_CLASSES` na 3 nebo 12. Výchozí hodnota je 42.

```sh
python -m pytest --no-cov -q -s tests/api/modules/timetable/benchmark_generation.py -k 'expanded and 42'
python -m pytest --no-cov -q -s tests/api/modules/timetable/benchmark_school_start.py
```

### Úplné ověření backendu 30. 12. 2026

Na revizi `14557786` s Pythonem 3.12.2 prošlo 1 165 testů API. Místní sada bez PostgreSQL a Redisu měla 1 052 úspěšných testů a pokrytí 80,85 % (43 188 příkazů, z toho 8 272 nepokrytých). Samostatná integrační sada na PostgreSQL 16 a Redisu 7 měla 113 úspěšných testů a běžela bez měření pokrytí. Obě sady uvedly po třech varováních. Místní varování se týkala budoucí změny podpory httpx v TestClientu. Prošlo také všech 52 testů nasazení. Žádná ze tří sad nepřeskočila žádný test.

Při jednom dřívějším souběhu se zátěžovým měřením na stejné databázi vrátilo založení školního roku během přípravy K24 chybu HTTP 503. Příčina se nepotvrdila. Samostatné opakování i závěrečná integrační sada prošly. Pro opakování měření použijte oddělené databáze.

Prošly kontrola backendového schématu OpenAPI, Ruff včetně formátování nad 11 změněnými soubory Pythonu a mypy nad 526 soubory. K08 rozšiřuje odpověď API, aktualizované schéma je v `apps/api/schema/openapi.json`. Webový klient zůstal mimo rozsah změn. Žádná z úprav nevyžaduje migraci databáze.

## Opakování menších zadání K07 po úpravě generátoru

Dne 30. 12. 2026 proběhly na `56560494` dva výpočty se změnami řešiče `0d0f6d11` a `8e10d171`. Na stejném stroji a obrazech jako v N06 jsme použili rozšířená fiktivní zadání s dělenou výukou z `fc685fbc`. Příprava dat se od tohoto commitu liší jen podmínkou při nastavování databázového schématu. Oba běhy dosáhly skutečného limitu 20 s a oba umístily všechny hodiny bez povinných chyb.

| Počet tříd | Žáci / učitelé | Hodiny | Penalizace vstupu | Výsledek dříve | Výsledek nyní | Celá operace |
| ---------: | -------------: | -----: | ----------------: | -------------: | ------------: | -----------: |
|          3 |         72 / 6 |    132 |           129 968 |         35 889 |        31 670 |      22,42 s |
|         12 |       288 / 24 |    528 |           519 872 |        177 395 |       135 024 |      24,16 s |

| Počet tříd | Nad limitem oken U / Ž | Pozdní konce U / Ž | S přesunem U / Ž | Dvojice s přesunem | Penalizace oken / konců |
| ---------: | ---------------------: | -----------------: | ---------------: | -----------------: | ----------------------: |
|          3 |                  5 / 0 |             6 / 72 |           6 / 60 |                 76 |          1 185 / 20 982 |
|         12 |                 13 / 0 |           23 / 288 |         24 / 204 |                328 |          4 017 / 89 036 |

U znamená učitele a Ž žáky. Proti předchozím výsledkům klesla celková penalizace o 11,8 % a 23,9 %. Ve třech třídách přibylo devět dvojic s přesunem (67 → 76), ve dvanácti jich devět ubylo (337 → 328). Každý žák měl alespoň jeden pozdní konec. U všech přesunů scházely skutečné časy a u všech hodin ověřené kvalifikace. Rozvrhář posoudí kompromisy po doplnění těchto údajů.

Jde o jediný běh na velikost. U většího zadání běžela ke konci i příprava obnovy na stejném hostiteli. Čas celé operace zahrnuje i režii mimo limit řešiče. Výběr vynechal pět případů pro jiné velikosti, menší model a restart. Předchozí výsledek pro 42 tříd je uveden výše.

```sh
python -m pytest --no-cov -q -s tests/api/modules/timetable/benchmark_generation.py -k 'expanded and not 42'
```
