# Hodnocení

Zajišťuje průběžné hodnocení žáků i uzavření pololetní klasifikace.

Učitel může vypsat hodnocení, zapsat výsledky a evidovat opravné pokusy. Schválení pravidel a oprava uzavřené klasifikace mají samostatná oprávnění.

## Dostupnost a závislosti

| Vlastnost        | Hodnota                               |
| ---------------- | ------------------------------------- |
| Rozhraní         | API a [webové rozhraní](web/src/)     |
| Přímé závislosti | [Evidence školy](../school/README.md) |
| Identifikátor    | [`grading`](module.json)              |

## Kde začít

Rozsah odpovědi závisí na přihlášeném uživateli.

```http
GET /api/v1/grading/assessments
```

| Oblast                           | Zdrojový kód                                                           |
| -------------------------------- | ---------------------------------------------------------------------- |
| Hlavní operace                   | [`router.py`](api/bod_grading/router.py)                               |
| Zápis, publikace a opravy známek | [`grade_changes.py`](api/bod_grading/grade_changes.py)                 |
| Rozhodnutí o klasifikaci         | [`routes/classification.py`](api/bod_grading/routes/classification.py) |

## Oprávnění

| Klíč                             | Co umožňuje                                    |
| -------------------------------- | ---------------------------------------------- |
| `grading.read`                   | Číst vlastní hodnocení                         |
| `grading.write`                  | Zapisovat hodnocení vlastní výuky              |
| `grading.manage`                 | Spravovat hodnocení školy                      |
| `grading.adjustments.manage`     | Spravovat individuální pokyny k hodnocení      |
| `grading.policy.approve`         | Schvalovat závazná pravidla hodnocení          |
| `grading.policy.override`        | Schvalovat odůvodněné výjimky hodnocení        |
| `grading.classification.decide`  | Schvalovat pololetní klasifikaci vlastní výuky |
| `grading.classification.close`   | Uzavírat pololetní klasifikaci školy           |
| `grading.classification.correct` | Opravovat uzavřenou klasifikaci                |

[Přehled agend](../README.md) | [Práce s API](../../docs/content/development/api.md) | [Architektura backendu](../../docs/content/development/architecture.md#jak-najít-kód-backendu)
