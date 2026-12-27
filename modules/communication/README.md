# Komunikace

Umožňuje členům školy komunikovat v konverzacích a týmových kanálech.

Uživatel může vyhledat zprávu, zobrazit její okolí nebo si ji uložit. Členství v týmu určuje, kdo má přístup k jeho obsahu.

## Dostupnost a závislosti

| Vlastnost        | Hodnota                               |
| ---------------- | ------------------------------------- |
| Rozhraní         | API a [webové rozhraní](web/src/)     |
| Přímé závislosti | [Evidence školy](../school/README.md) |
| Identifikátor    | [`communication`](module.json)        |

## Kde začít

Rozsah odpovědi závisí na přihlášeném uživateli.

```http
GET /api/v1/communication/conversations
```

| Oblast                          | Zdrojový kód                                                   |
| ------------------------------- | -------------------------------------------------------------- |
| Hlavní operace                  | [`router.py`](api/bod_communication/router.py)                 |
| Vyhledání zprávy a jejího okolí | [`message_search.py`](api/bod_communication/message_search.py) |
| Členství a oprávnění v týmech   | [`teams.py`](api/bod_communication/teams.py)                   |

## Oprávnění

| Klíč                        | Co umožňuje                     |
| --------------------------- | ------------------------------- |
| `communication.use`         | Používat školní komunikaci      |
| `communication.manage`      | Spravovat školní komunikaci     |
| `communication.mention_all` | Zmínit všechny členy konverzace |

[Přehled agend](../README.md) | [Práce s API](../../docs/content/development/api.md) | [Architektura backendu](../../docs/content/development/architecture.md#jak-najít-kód-backendu)
