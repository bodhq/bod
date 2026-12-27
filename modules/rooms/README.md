# Učebny

Popisuje prostory školy od budov a pater až po vybavení jednotlivých učeben.

Při výběru učebny lze ověřit dostupnost místnosti a zjistit, kolik času zabere přesun mezi učebnami.

## Dostupnost a závislosti

| Vlastnost        | Hodnota                               |
| ---------------- | ------------------------------------- |
| Rozhraní         | API a [webové rozhraní](web/src/)     |
| Přímé závislosti | [Evidence školy](../school/README.md) |
| Identifikátor    | [`rooms`](module.json)                |

## Kde začít

Rozsah odpovědi závisí na přihlášeném uživateli.

```http
GET /api/v1/rooms
```

| Oblast             | Zdrojový kód                                           |
| ------------------ | ------------------------------------------------------ |
| Hlavní operace     | [`router.py`](api/bod_rooms/router.py)                 |
| Vyhledávání učeben | [`routes/search.py`](api/bod_rooms/routes/search.py)   |
| Časy přesunů       | [`transfer_times.py`](api/bod_rooms/transfer_times.py) |

## Oprávnění

| Klíč           | Co umožňuje                             |
| -------------- | --------------------------------------- |
| `rooms.manage` | Spravovat místnosti a jejich dostupnost |

[Přehled agend](../README.md) | [Práce s API](../../docs/content/development/api.md) | [Architektura backendu](../../docs/content/development/architecture.md#jak-najít-kód-backendu)
