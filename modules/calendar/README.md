# Školní kalendář

Plánuje školní události pro vybrané účastníky. V API používá cestu `school-calendar`.

Pořadatel může vytvořit sérii událostí a spravovat přihlášky. Jednotlivé termíny lze řešit samostatně.

## Dostupnost a závislosti

| Vlastnost        | Hodnota                               |
| ---------------- | ------------------------------------- |
| Rozhraní         | API a [webové rozhraní](web/src/)     |
| Přímé závislosti | [Evidence školy](../school/README.md) |
| Identifikátor    | [`calendar`](module.json)             |

## Kde začít

Rozsah odpovědi závisí na přihlášeném uživateli.

```http
GET /api/v1/school-calendar/events?date_from=2026-09-01T00:00:00Z&date_to=2026-09-08T00:00:00Z
```

| Oblast              | Zdrojový kód                                                        |
| ------------------- | ------------------------------------------------------------------- |
| Hlavní operace      | [`router.py`](api/bod_calendar/router.py)                           |
| Opakování událostí  | [`series.py`](api/bod_calendar/series.py)                           |
| Přihlášky účastníků | [`routes/registration.py`](api/bod_calendar/routes/registration.py) |

## Oprávnění

| Klíč              | Co umožňuje               |
| ----------------- | ------------------------- |
| `calendar.read`   | Číst školní kalendář      |
| `calendar.write`  | Pořádat školní události   |
| `calendar.manage` | Spravovat školní kalendář |

[Přehled agend](../README.md) | [Práce s API](../../docs/content/development/api.md) | [Architektura backendu](../../docs/content/development/architecture.md#jak-najít-kód-backendu)
