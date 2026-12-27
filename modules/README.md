# Školní agendy

Každá z těchto agend má v této větvi API i webové rozhraní. Před instalací
[ověřte dostupnost webu v konkrétním vydání](../docs/content/getting-started/modules.md#jak-poznat-dostupnost-webu).
Přehled každé agendy uvádí přímé závislosti, oprávnění, příklad dotazu a odkazy do kódu.

| Agenda                                | Funkce                                        |
| ------------------------------------- | --------------------------------------------- |
| [Evidence školy](school/README.md)    | Školní roky, osoby, třídy, skupiny a předměty |
| [Učebny](rooms/README.md)             | Budovy, místnosti, vybavení a dostupnost      |
| [Rozvrh](timetable/README.md)         | Plány výuky, týdenní cykly a suplování        |
| [Třídnice](classbook/README.md)       | Zápisy hodin, docházka a omluvenky            |
| [Úkoly](assignments/README.md)        | Úkoly, aktivity, odevzdání a zpětná vazba     |
| [Školní kalendář](calendar/README.md) | Události, opakování a přihlašování            |
| [Komunikace](communication/README.md) | Konverzace, týmy, kanály a oznámení           |
| [Formuláře](forms/README.md)          | Verze formulářů, odpovědi a export do CSV     |
| [Hodnocení](grading/README.md)        | Hodnocení výuky, opravné pokusy a klasifikace |
| [Rezervace](reservations/README.md)   | Dostupnost zdrojů a opakované rezervace       |

Přihlášení, účty a přístupová práva zajišťuje společné jádro. Závislosti jednotlivých agend určuje jejich `module.json`.

[Jak fungují závislosti](../docs/content/getting-started/modules.md) | [Jak vytvořit agendu](../docs/content/development/modules.md)
