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
