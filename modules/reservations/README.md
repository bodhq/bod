# Rezervace

Umožňuje vyhledat volný zdroj a zamluvit jej na jeden termín nebo na celou sérii.

Před změnou série lze ověřit dostupnost pro jednotlivé termíny a zjistit, kde by vznikla kolize.

## Dostupnost a závislosti

| Vlastnost        | Hodnota                                                             |
| ---------------- | ------------------------------------------------------------------- |
| Rozhraní         | API a [webové rozhraní](web/src/)                                   |
| Přímé závislosti | [Evidence školy](../school/README.md), [Učebny](../rooms/README.md) |
| Identifikátor    | [`reservations`](module.json)                                       |

## Kde začít

Rozsah odpovědi závisí na přihlášeném uživateli.

```http
GET /api/v1/reservations/resources
```

| Oblast             | Zdrojový kód                                                  |
| ------------------ | ------------------------------------------------------------- |
| Hlavní operace     | [`router.py`](api/bod_reservations/router.py)                 |
| Termíny opakování  | [`series.py`](api/bod_reservations/series.py)                 |
| Náhled změny série | [`series_changes.py`](api/bod_reservations/series_changes.py) |

## Oprávnění

| Klíč                  | Co umožňuje                  |
| --------------------- | ---------------------------- |
| `reservations.use`    | Rezervovat školní zdroje     |
| `reservations.manage` | Spravovat rezervace a zdroje |

[Přehled agend](../README.md) | [Práce s API](../../docs/content/development/api.md) | [Architektura backendu](../../docs/content/development/architecture.md#jak-najít-kód-backendu)
