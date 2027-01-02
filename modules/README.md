# Školní agendy

Každá z těchto agend má ve vývojové větvi a v kandidátu `0.2.2` API i webové rozhraní.
Před instalací [ověřte dostupnost webu v konkrétním vydání](../docs/content/getting-started/modules.md#jak-poznat-dostupnost-webu)
a porovnejte jej s katalogem `release.json` příslušného tagu.
Přehled každé agendy uvádí přímé závislosti, oprávnění, příklad dotazu a odkazy do kódu.

| Agenda                                | Funkce                                        | `v0.2.1`  | Rozsah `0.2.2` (pre-release)    |
| ------------------------------------- | --------------------------------------------- | --------- | ------------------------------- |
| [Evidence školy](school/README.md)    | Školní roky, osoby, třídy, skupiny a předměty | Web a API | Hlavní rozsah (pilot, obhajoba) |
| [Učebny](rooms/README.md)             | Budovy, místnosti, vybavení a dostupnost      | Web a API | Hlavní rozsah (pilot, obhajoba) |
| [Rozvrh](timetable/README.md)         | Plány výuky, týdenní cykly a suplování        | Web a API | Hlavní rozsah (pilot, obhajoba) |
| [Třídnice](classbook/README.md)       | Zápisy hodin, docházka a omluvenky            | Web a API | Hlavní rozsah (pilot, obhajoba) |
| [Úkoly](assignments/README.md)        | Úkoly, aktivity, odevzdání a zpětná vazba     | Pouze API | Web a API v náhledu             |
| [Školní kalendář](calendar/README.md) | Události, opakování a přihlašování            | Pouze API | Web a API v náhledu             |
| [Komunikace](communication/README.md) | Konverzace, týmy, kanály a oznámení           | Pouze API | Web a API v náhledu             |
| [Formuláře](forms/README.md)          | Verze formulářů, odpovědi a export do CSV     | Pouze API | Web a API v náhledu             |
| [Hodnocení](grading/README.md)        | Hodnocení výuky, opravné pokusy a klasifikace | Pouze API | Web a API v náhledu             |
| [Rezervace](reservations/README.md)   | Dostupnost zdrojů a opakované rezervace       | Pouze API | Web a API v náhledu             |

Přihlášení, účty a přístupová práva zajišťuje společné jádro. Závislosti jednotlivých agend určuje jejich `module.json`.

[Jak fungují závislosti](../docs/content/getting-started/modules.md) | [Jak vytvořit agendu](../docs/content/development/modules.md)
