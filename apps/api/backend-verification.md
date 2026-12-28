# Předání backendu z 28. 12. 2026

Výchozí revize je `develop 67e32c57`. Zkoušky používají fiktivní školu, Python 3.12.2, SQLite, PostgreSQL 16.16 a Redis 7.4.12 v oddělených službách. Skutečné doručování bylo vypnuté. Ověření nasazené školy a rozhodnutí o pilotu zůstávají na týmu a škole.

## Co bylo ověřeno

| Bod a commit                                                    | Očekávání a místní výsledek                                                                                                                                                                                                                                                             | Důkaz a další vlastník                                                                                                                                                                                                                                 |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AUD-018 a AUD-021, `f2aa206a`, `e9cb4169`                       | Změnu bez správného kódu odmítne ruční zápis i oprava. Náhled zablokuje potvrzení. Návrat bez přerušení a přerušení po ukončení nepřidají řádek. Při souběžné opravě uspěl jeden zápis, další dostal 409.                                                                               | `test_study_import.py` prošel ve všech 23 případech na PostgreSQL. Matrikářka s Filipem potvrdí pravidla souběhu a důvody. Eliáš naváže na nálezy ve webu.                                                                                             |
| AUD-005 a AUD-112, `440ac366`                                   | Oba vstupy sdílejí kontrolu osoby, kontaktu a práv. Čtyři jmenovci získali čtyři samostatné pozvánky. Opakování nepřidalo účet. Po simulované chybě auditu šel kód použít, při souběhu přišlo 204 a 401.                                                                                | `test_account_issuance.py`, `test_person_identity.py`, `test_privileged_access.py`. Filip a Eliáš domluví vypnutí starého vydávání, účty bez osoby a přechod klientů. Doručení do skutečné schránky a dvě otevřené karty webu nebyly součástí zkoušky. |
| AUD-116, `10c42e96`, `326c3648`                                 | Chyba druhého dne vrátila první zápis. Ruční výjimky přežily vrácení. Ruční úprava vloženého dne vrácení zablokovala i po obnovení původního textu. Změna kopie zachovala zveřejněnou hodinu.                                                                                           | `test_calendar_batches.py`. Ve stávajícím `test_calendar_teaching_impact.py` měl žák před změnou jednu hodinu, po potvrzení žádnou a po vrácení jednu. Eliáš s Filipem ověří regionální podklady, návazné pohledy, ICS a výuku části třídy.            |
| N01 a N02, `a804c5ad`                                           | Opakování importu dvou sourozenců a dvou rodičů ponechalo čtyři osoby a čtyři pověření. Po povolené opravě se změnila jedna osoba a tři se přeskočily. Pád před pověřením vrátil celou dávku. Po odebrání práva přišlo 403. Po jeho obnovení a opakování příkazu zůstal jeden výsledek. | `test_person_imports.py`. Matrikář s Filipem ověří další zdroje. Každý plán má vlastní transakci. Selhání druhého plánu nevrací již dokončený první plán.                                                                                              |
| N03, `a804c5ad`                                                 | Převod zachoval hodinu aktuálního roku. V dalším roce vzniklo členství bez zveřejnění rozvrhu. Prošly také rozdělení, sloučení, absolvent, opakování a kontrola úvazků.                                                                                                                 | `test_rollover_destinations.py`, `test_school_year_rollover.py`. Filip a rozvrhář doplní všechny kombinace souběžného studia, přestupu, oprav a bloků.                                                                                                 |
| N04, `5a90bed1`                                                 | Nový soubor SQLite zachoval klíče, vazbu na výuku, oprávnění a předchozí verzi studijní události. Test ověřil i kontrolní součet v soupisu příloh.                                                                                                                                      | `test_school_export.py`. Druhý správce se školou posoudí rozsah exportu a přenos obsahu příloh.                                                                                                                                                        |
| AUD-012, AUD-110, AUD-111 a AUD-112, `326c3648` a výchozí testy | Obsah kalendářního dne, historie i přílohy lze odlišit při stejném počtu řádků nebo velikosti. Testy API prověřily omezení auditu a diagnostiku. Obnova je popsána níže.                                                                                                                | `test_restore_evidence.py`, `test_audit_privacy.py`, `test_safe_diagnostics.py`. Škola a správce schválí uchování, prověří staré kopie, skutečné provozní výstupy a nacvičí ztrátu hostitele.                                                          |

## Matrika a vydání přístupů

Oprava nahrazuje poslední platnou verzi v časové ose žáka v jednom zařízení. Zdroj i předchozí řádky zůstávají dohledatelné. Změna oboru a změna formy smějí připadnout na stejný den. Dva stavové přechody v jeden den vyžadují vyřešení konfliktu. U historie bez nástupu lze převzít dílčí změnu. Import nadále vyžaduje úplné údaje pro nástup a důvod odchodu. Ruční zápis umožňuje nedodaný důvod nástupu nebo odchodu. Přítomné hodnoty se kontrolují vůči místním číselníkům.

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

## Volno v návrhu plánu

Základní cesta je `/api/v1/timetable/teaching-plans/{plan_id}/calendar-batches`. Přístup vyžaduje `timetable.edit`. Školu určuje samostatná instalace. Identifikátor plánu se vyhodnocuje v její databázi. Původ, region, identifikátor návrhu a verzi zadává klient. Server nepotvrzuje správnost externího kalendáře. Pošlete na `POST …/preview` například tento ručně zvolený interval s výlučným koncem.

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
4. Pro přenos spusťte na oddělené kopii se správným výběrem modulů `python -m server.scripts.export_school /chraneny-adresar/skola.sqlite3`. Soubor obsahuje osobní údaje v otevřeném tvaru a vznikne s právy 0600. Existující soubor se nepřepíše. Dotaz `SELECT document FROM manifest` vrátí verze, zahrnuté tabulky, počty, pole, primární klíče, reference a výjimky. Přenášejí se jen vyjmenovaná pole, bez hesel, přihlašovacích relací a binárních příloh. Cílový systém musí samostatně rozhodnout o oprávněních.

## Místní měření

V izolovaném PostgreSQL klesl při vydání 1, 100 a 500 nových účtů počet SELECT z 32, 824 a 4 024 na 30, 624 a 3 024. Náhled měl při všech velikostech 22 SELECT. Čas potvrzení 500 položek byl 70,165 s před změnou a 84,336 s po změně. Při rozdílné souběžné zátěži z těchto dvou běhů nelze vyvodit zrychlení. Hashování hesel zůstalo stejné.

Při obnově na témže stroji se použil celý `pg_dump -Fc`, kopie testovacích médií a `pg_restore` do nové databáze. Samotný výřez schématu na prázdném cíli postrádal rozšíření `btree_gist`. Po obnově celé databáze a dvou spuštěních migrací se shodovaly počty ve 181 tabulkách, 56 otisků a kontrola médií. Obě relace dostaly 403 pro odebraná práva `people.manage`, `accounts.issue` a `accounts.roles.assign`. Žák viděl jednu publikovanou hodinu. Pořízení kopie trvalo 1,00 s a obnova včetně kontrol 13,32 s. Časy platí pouze pro tuto malou sadu. Zkouška nezahrnovala celý instalační balík, ztrátu hostitele, provozní klíče ani měření RPO a RTO.

Použité obrazy měly otisky `sha256:f2f98726820d0342055351c6e9d36e705f5bfffb3dd53ff556325114b08afb6d` pro PostgreSQL a `sha256:8da19c7399dca900c6822a1cf30f9d2285585e2c4b457ff4095b0f4500054d3f` pro Redis.

## Rozsah kontrol

- `scripts/run python3 scripts/checks.py unit --suite integration` prošel v 76 případech bez přeskočení na dvou dočasných databázích. Samostatně prošel i následně přidaný test migrace starého ručního dne z `326c3648`.
- `scripts/run python3 scripts/checks.py unit --suite deploy` prošel v 52 případech bez přeskočení s Resticem 0.20.0.
- První souběžné běhy vyčerpaly zámky PostgreSQL při úklidu schémat. Opakování použilo novou instanci s `max_locks_per_transaction=512`. Ve všech třech databázích nové instance po testech zůstalo nula testovacích schémat.
- `pnpm gen:api` v dočasné kopii s Node 22.23.5 a pnpm 9.0.0 vytvořil shodné OpenAPI i lokálního klienta. Klient se v repozitáři neverzuje. Ruff prošel nad upraveným Pythonem a mypy nad 516 zdrojovými soubory.
- Místní testy upozorňují na budoucí změnu podpory httpx v TestClientu. Kompletní CI a školní přejímka zůstávají mimo tento běh.
