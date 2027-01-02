# Třídnice

Zaznamenává průběh výuky a docházku žáků k jednotlivým hodinám.

Na záznamy absence navazují žádosti o omluvení, jejich vyřízení a souhrny docházky za zvolené období.

## Dostupnost a závislosti

| Vlastnost        | Hodnota                                                                                               |
| ---------------- | ----------------------------------------------------------------------------------------------------- |
| Rozhraní         | API a [webové rozhraní](web/src/)                                                                     |
| Přímé závislosti | [Evidence školy](../school/README.md), [Učebny](../rooms/README.md), [Rozvrh](../timetable/README.md) |
| Identifikátor    | [`classbook`](module.json)                                                                            |

## Kde začít

Rozsah odpovědi závisí na přihlášeném uživateli.

```http
GET /api/v1/classbook/attendance-records
```

| Oblast                      | Zdrojový kód                                               |
| --------------------------- | ---------------------------------------------------------- |
| Hlavní operace              | [`router.py`](api/bod_classbook/router.py)                 |
| Souhrny docházky            | [`routes/summary.py`](api/bod_classbook/routes/summary.py) |
| Lhůty pro omlouvání absence | [`deadlines.py`](api/bod_classbook/deadlines.py)           |

## Oprávnění

| Klíč                 | Co umožňuje                                           |
| -------------------- | ----------------------------------------------------- |
| `classbook.manage`   | Spravovat všechny zápisy třídnice a docházku          |
| `classbook.read`     | Číst vlastní výuku nebo výuku svých dětí              |
| `classbook.write`    | Zapisovat vlastní výuku do třídnice                   |
| `classbook.correct`  | Opravovat podepsanou vlastní výuku                    |
| `attendance.mark`    | Zapisovat docházku vlastní výuky                      |
| `attendance.request` | Žádat o omluvení vlastní absence nebo absence dítěte  |
| `attendance.excuse`  | Rozhodovat o omluvené a neomluvené absenci svých tříd |

[Přehled agend](../README.md) | [Práce s API](../../docs/content/development/api.md) | [Architektura backendu](../../docs/content/development/architecture.md#jak-najít-kód-backendu)
