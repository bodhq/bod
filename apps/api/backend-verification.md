# Předání backendu z 28. 12. 2026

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
