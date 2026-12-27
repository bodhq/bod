# Úkoly

Učitel zadává práci skupině žáků a sleduje, kdo už práci odevzdal.

Žák může rozpracovanou odpověď uložit. Učitel může práci vrátit, přidat zpětnou vazbu a dohledat předchozí pokusy.

## Dostupnost a závislosti

| Vlastnost        | Hodnota                               |
| ---------------- | ------------------------------------- |
| Rozhraní         | API a [webové rozhraní](web/src/)     |
| Přímé závislosti | [Evidence školy](../school/README.md) |
| Identifikátor    | [`assignments`](module.json)          |

## Kde začít

Rozsah odpovědi závisí na přihlášeném uživateli.

```http
GET /api/v1/assignments
```

| Oblast                    | Zdrojový kód                                                       |
| ------------------------- | ------------------------------------------------------------------ |
| Hlavní operace            | [`router.py`](api/bod_assignments/router.py)                       |
| Odevzdání a vracení prací | [`submissions.py`](api/bod_assignments/submissions.py)             |
| Výukové aktivity          | [`activities/router.py`](api/bod_assignments/activities/router.py) |

## Oprávnění

| Klíč                 | Co umožňuje                    |
| -------------------- | ------------------------------ |
| `assignments.read`   | Číst vlastní úkoly             |
| `assignments.write`  | Zadávat úkoly vlastní výuce    |
| `assignments.submit` | Odevzdávat vlastní úkoly       |
| `assignments.manage` | Spravovat úkoly školy          |
| `activities.read`    | Číst vlastní aktivity          |
| `activities.respond` | Odpovídat na vlastní aktivity  |
| `activities.write`   | Zadávat aktivity vlastní výuce |
| `activities.manage`  | Spravovat aktivity školy       |

[Přehled agend](../README.md) | [Práce s API](../../docs/content/development/api.md) | [Architektura backendu](../../docs/content/development/architecture.md#jak-najít-kód-backendu)
