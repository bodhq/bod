# Směr produktu

bod má škole zjednodušit běžný den i správu systému. První cíl je použitelný
pilot rozvrhu a třídnice; plná náhrada školního informačního systému vyžaduje
další agendy. Níže je návrh priorit, nikoli seznam hotových funkcí nebo termínů.

## Co chybí k nahrazení Bakalářů

Současný kód má evidenci školy, místnosti a přesuny, přípravu a publikování
rozvrhu, změny výuky, třídnici, docházku a žádosti o omluvení. Účty, role
a oprávnění jsou společným základem. Evidence školy zatím není úplná školní matrika.

| Priorita | Chybějící schopnost | Výsledek pro školu |
| --- | --- | --- |
| 1 | Klasifikace | Průběžné hodnocení, opravné pokusy, uzavření pololetí, přehled pro žáka a rodiče |
| 1 | Komunikace a oznámení | Adresné zprávy, potvrzení přečtení, přílohy a upozornění na změnu rozvrhu nebo žádost |
| 1 | Import a kontrolovaný přechod | Náhled importu osob, skupin, rozvrhu a historie; hlášení chyb před zápisem, export vlastních dat |
| 1 | Provozní spolehlivost | Instalace bez sestavování na serveru, kontrola stavu, zálohy, ověřená obnova a srozumitelné aktualizace |
| 2 | Matrika a školní výstupy | Úplný datový model, katalogové listy, vysvědčení a výkazy; jejich požadavky ověřit s vedením pilotní školy |
| 2 | Úkoly, písemky a plán akcí | Termíny společně s výukou, přílohy, přiměřený přehled zátěže třídy |
| 2 | Tematické plány a kontrola výuky | Plán témat propojený se skutečně odučenými hodinami a přehled chybějících zápisů |
| 3 | Další školní agendy | Přijímací řízení, knihovna a inventář podle poptávky škol; samostatné moduly |

Bakaláři v Evidenci popisují klasifikaci, vysvědčení, matriku a tiskové výstupy.
To je důvod, proč jsou tyto oblasti podmínkou plné náhrady.
[Evidence a matrika](https://mobileapplication.bakalari.cz/Static/evidence).

Komens pokrývá komunikaci školy, rodičů a žáků včetně kontroly přečtení;
odeslání e-mailu proto samo o sobě srovnatelnou agendu nenahrazuje.
[Komens](https://napoveda.bakalari.cz/wa_komens.htm).

Jejich třídnice zahrnuje tematické plány, absenci a návaznost na rozvrh;
editor hodiny také navazuje na poznámky a předchozí výuku. bod má tyto úlohy
spojovat v jednom pracovním kontextu.
[Třídní kniha](https://mobileapplication.bakalari.cz/Static/trkniha),
[zápis hodiny](https://napoveda.bakalari.cz/tk_classbook_cb_lessonedit.htm).

## Jak to udělat lépe

- **Jedna hodina jako pracovní místo.** Den, hodina, docházka a téma spolu;
  později i hodnocení, úkoly a související materiály. Nevynucovat opakované
  hledání stejné třídy v několika agendách.
- **Přehled podle toho, co je třeba vyřídit.** Učiteli otevřít aktuální výuku,
  chybějící zápisy a čekající omluvenky. Žákovi ukázat další skutečnou výuku,
  změny a termíny. Hotové úlohy nemají přehlušit čekající práci.
- **Změna má vysvětlení.** U suplování ukázat původní a nový stav, důvod
  a komu bylo oznámení doručeno. U absence zpřístupnit hodiny, ze kterých
  vznikl součet a procento.
- **Rodič řeší děti jedním účtem.** Přepnutí dítěte zachová kontext; žádosti
  mají jednoznačný stav a konkrétní rozhodnutí třídního učitele.
- **Použitelné na telefonu.** Stejná data a akce bez druhého omezeného produktu;
  rozepsaná práce přežije výpadek sítě. Potvrzený zápis musí mít odpověď serveru.

## Funkce navíc

1. Náhled dopadu změny rozvrhu: dotčené skupiny, přesuny, kolize a zápisy
   před zveřejněním; upozornění mají odkazovat na konkrétní změnu.
2. Společný plán písemek s upozorněním na souběh větších zkoušení třídy.
   O pravidlech rozhoduje škola, systém vysvětlí důvod upozornění.
3. Průvodce začátkem školního roku s náhledem změn členství, úvazků a oprávnění
   před potvrzením, místo opakovaného ručního zakládání.
4. Dokumentované integrace: školní přihlášení, kalendáře, LMS a webhooks.
   Každá integrace musí mít vlastní rozsah přístupu a možnost odpojení.
5. Správa instalace s historií vydání, výsledkem poslední zálohy a možností
   stáhnout diagnostiku bez hesel a osobních údajů.

## Pořadí dodání

Nejdřív dokončit pilot s učitelem, třídním, žákem a rodičem včetně importu,
oprávnění a obnovy. Pak přidat klasifikaci a komunikaci, následně ověřené
školní výstupy. Rozšíření mají vznikat jako celé použitelné postupy, ne jako
prázdné položky navigace. První pilot nemá slibovat úplné nahrazení matriky.

Distribuce a hranice modulů jsou v [architektuře](architecture.md#moduly),
aktuální příkazy správce v [nasazení](deployment.md).
