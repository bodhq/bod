# Evidence školy

Určuje, kdo ve škole studuje a učí, do jakých tříd a skupin patří a pro které období zařazení platí.

Před hromadným přesunem žáků lze zobrazit dopady na členství ve skupinách. Při změně podkladů je potřeba náhled obnovit.

## Dostupnost a závislosti

| Vlastnost        | Hodnota                           |
| ---------------- | --------------------------------- |
| Rozhraní         | API a [webové rozhraní](web/src/) |
| Přímé závislosti | Pouze společné jádro              |
| Identifikátor    | [`school`](module.json)           |

## Kde začít

Rozsah odpovědi závisí na přihlášeném uživateli.

```http
GET /api/v1/school/classes
```

| Oblast                           | Zdrojový kód                                              |
| -------------------------------- | --------------------------------------------------------- |
| Hlavní operace                   | [`router.py`](api/bod_school/router.py)                   |
| Náhled přesunů a kontrola revize | [`bulk_enrollment.py`](api/bod_school/bulk_enrollment.py) |
| Školní matrika                   | [`registry/router.py`](api/bod_school/registry/router.py) |

## Oprávnění

| Klíč               | Co umožňuje                             |
| ------------------ | --------------------------------------- |
| `school.manage`    | Spravovat evidenci školy, tříd a skupin |
| `registry.manage`  | Spravovat matriční evidenci             |
| `incidents.manage` | Spravovat omezenou evidenci úrazů       |

[Přehled agend](../README.md) | [Práce s API](../../docs/content/development/api.md) | [Architektura backendu](../../docs/content/development/architecture.md#jak-najít-kód-backendu)
