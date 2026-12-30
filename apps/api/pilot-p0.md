# P0 pro společnou přejímku rozvrhu

## Oprava poslední změny učebny

Na `1ce77804952b141edbcb6e678c6dd81c3a34dd44` změnil rozvrhář učebnu jediného výskytu. Náhled návratu do původní místnosti vrátil 422 s hlášením „Změna je prázdná.“ Reprodukce je v `tests/api/workflows/test_pilot_substitution.py`.

Pro Eliáše platí následující příklad. Na `POST /api/v1/timetable/lesson-changes/preview` pošli tělo s jedinou opravou.

```json
{"changes":[{"lesson_occurrence_id":"00000000-0000-4000-8000-000000000001","change_type":"modified","room_changed":false}]}
```

Očekávaná odpověď 200 obsahuje `revision`, `can_apply`, `before` a `after`. Po kontrole doplň do stejného těla `command_id` a `expected_revision` z náhledu a pošli na `POST /api/v1/timetable/lesson-changes/batch-command`. Při vrácení poslední náhrady je příkladem odpovědi 200 následující zkrácený výsledek.

```json
{"command_id":"00000000-0000-4000-8000-000000000002","revision":"<nová revize>","changes":[]}
```

Pole `changes` obsahuje uložené výjimky. Po odstranění výjimky načti skutečný stav hodiny. Další náhrady, například změna učitele, zůstávají platné. Kód 409 s `error.reason=stale_revision` vyžaduje nový náhled a potvrzení. Po chybě 403 obnov oprávnění. Při ztrátě odpovědi opakuj shodné tělo včetně ID příkazu. Zakládat prázdnou výjimku bez předchozího přesunu zůstává zakázané (422).

Podoba požadavků, schéma a databázové tabulky zůstávají stejné. Návrat na předchozí verzi aplikace zachová rozvrh i audit. Znovu se projeví původní omezení náhledu. Po změně verze obnov rozpracované náhledy.
