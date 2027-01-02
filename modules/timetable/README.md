# Rozvrh

Propojuje učitele, skupiny a místnosti v plánu výuky. Umožňuje připravit více variant rozvrhu a vybranou verzi zveřejnit.

Při plánování lze zkontrolovat kolize, porovnat varianty a pro konkrétní den řešit suplování.

## Dostupnost a závislosti

| Vlastnost        | Hodnota                                                             |
| ---------------- | ------------------------------------------------------------------- |
| Rozhraní         | API a [webové rozhraní](web/src/)                                   |
| Přímé závislosti | [Evidence školy](../school/README.md), [Učebny](../rooms/README.md) |
| Identifikátor    | [`timetable`](module.json)                                          |

## Kde začít

Rozsah odpovědi závisí na přihlášeném uživateli.

```http
GET /api/v1/timetable/teaching-plans
```

| Oblast                                | Zdrojový kód                                                     |
| ------------------------------------- | ---------------------------------------------------------------- |
| Hlavní operace                        | [`router.py`](api/bod_timetable/router.py)                       |
| Kontrola kolizí a publikovaných plánů | [`validation.py`](api/bod_timetable/validation.py)               |
| Generování návrhů                     | [`generation/router.py`](api/bod_timetable/generation/router.py) |

## Oprávnění

| Klíč                           | Co umožňuje                                 |
| ------------------------------ | ------------------------------------------- |
| `timetable.read`               | Zobrazovat rozvrh                           |
| `timetable.edit`               | Upravovat návrhy rozvrhu                    |
| `timetable.publish`            | Publikovat rozvrh                           |
| `timetable.substitute`         | Spravovat suplování                         |
| `timetable.assignment.request` | Podávat požadavky na přidělení výuky        |
| `timetable.assignment.review`  | Rozhodovat o požadavcích na přidělení výuky |
| `timetable.extra.request`      | Navrhovat mimořádnou výuku                  |
| `timetable.extra.review`       | Rozhodovat o mimořádné výuce                |

[Přehled agend](../README.md) | [Práce s API](../../docs/content/development/api.md) | [Architektura backendu](../../docs/content/development/architecture.md#jak-najít-kód-backendu)

## Český kalendář

V Podkladech otevřete Kalendář → Přidat volno → Český kalendář. Jarní prázdniny se nabídnou po výběru okresu školy nebo městské části Prahy. Zkontrolujte jednotlivé dny a uložte výběr. Existující výjimky zůstanou zachované. Ředitelské volno zadejte ručně.

[Kontrola zdrojů](../../.github/workflows/school-calendar.yml) porovnává denně veřejnou stránku MŠMT, odkazy na dokumenty, PDF evidovaných ročníků a ustanovení o svátcích. Běží i ručně. Změna nebo nedostupnost způsobí neúspěšný běh. Pouze úplná kontrola může vytvořit podklad pro revizi. Otisk PDF může změnit i technická úprava dokumentu. Nový ročník uveřejněný mimo sledovanou stránku nemusí kontrola zachytit.

### Aktualizace termínů

Při změně dat v pull requestu běží `python3 scripts/school_calendar/check.py --offline`. Kontroluje shodu zdrojů, termínů a rozdělení okresů s přijatou verzí. Nepotřebuje připojení ani knihovnu pro čtení PDF.

1. Pro živou kontrolu spusťte v kořeni repozitáře následující příkazy.

   ```sh
   work=$(mktemp -d)
   python3 -m venv "$work/calendar"
   "$work/calendar/bin/pip" install --only-binary=:all: --require-hashes -r scripts/school_calendar/requirements.txt
   "$work/calendar/bin/python" scripts/school_calendar/check.py --candidate "$work/school-calendar-sources.json"
   ```

   Při rozdílu porovnejte návrh s [poslední přijatou verzí](../../scripts/school_calendar/sources.json). Při výpadku zdroje běh zopakujte později.

2. Ověřte původní dokumenty. V [datech kalendáře](web/src/preparation/calendar/czech-terms.json) uveďte ročník podle roku začátku výuky. Každá položka `springStarts` je pondělí pro odpovídající skupinu v `groups`. Živá kontrola čte z PDF začátky a konce prázdnin a přiřazuje jarní týdny podle okresů a poznámek k Praze. Neznámý formát vyžaduje ruční revizi. Zkontrolujte i rozdělení Prahy, přechod roku, velikonoční čtvrtek a hranice léta. Pokud se změní rozdělení okresů, zachovejte starým ročníkům původní mapování.
3. Po úpravě spusťte kontrolu znovu. Teprve po věcné kontrole přeneste úplný návrh otisků do repozitáře. Ověřte čistý běh, náhled, zachování existujících výjimek a přerušení zápisu na fiktivních datech. Předejte změny ke kontrole v pull requestu.

Automatizace nemá přístup ke školním plánům. Aktualizace přibalených termínů sama nemění již uložené dny.
