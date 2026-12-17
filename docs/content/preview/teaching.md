---
title: Výuka a třídnice ve vývojové verzi
description: Volné učebny, změny v týdnu, správa třídnice a oznámení absence.
---

> **Vývojová verze.** Tyto postupy popisují rozpracované webové rozhraní.
> Pokud jste systém instalovali z vydání, použijte
> [návody pro vydanou verzi](../getting-started/introduction.md).

## Rezervace volné učebny

Nejprve [vyhledejte dostupnou učebnu](../guides/rooms.md).
Podmínky můžete změnit přes **Upravit hledání**.

Pokud škola používá webové **Rezervace**, může správce zařadit místnost mezi
rezervovatelné učebny. S oprávněním k rezervaci se u volné učebny objeví
**Rezervovat**. Zkontrolujte převzatý čas, doplňte účel a ověřte dostupnost.
Teprve **Rezervovat tento termín** odešle rezervaci. Kapacita učebny udává
počet míst pro žáky, místnost se rezervuje jako celek.

## Změny v týdnu

V **Týdenním rozvrhu** vyberte **Podle data**. Pokud má vybraná třída,
učitel nebo žák změněné hodiny, tlačítko s kalendářem ukáže jejich počet.
Otevřete **Změny v týdnu** a vyberte hodinu. Denní rozvrh se posune přímo
k ní. Stálý rozvrh ukazuje obvyklou výuku bez těchto výjimek.

## Správa třídnice

V **Deníku výuky** otevře **Další nepodepsaná hodina** následující
nezapsanou nebo rozepsanou hodinu ve vybraném týdnu. Výběr respektuje
filtr třídy a skupiny a přeskočí budoucí i zrušené hodiny. Ve školním
přehledu má správce stejnou možnost pod názvem **Další hodina ke kontrole**.
Samotné otevření hodiny zápis nepodepíše.

V **Třídnici → Správa třídnice** jsou evidence docházky a omluvenek,
**Pověření k absencím** a **Snímky zápisů**. Správa vyžaduje oprávnění
`classbook.manage`. Výběr tříd a skupin používá školní evidenci; výběr
pověřeného učitele také adresář účtů.

Pověření platí pro konkrétní třídu, období a vybrané činnosti: zobrazení
důvodů absence nebo rozhodování o omluvenkách. Nenahrazuje roli ani
oprávnění učitele a nedovoluje zapisovat výuku za jiného vyučujícího.
Lze je odvolat; historie zůstává zachovaná. Učitel s oprávněním vyřizovat
omluvenky najde vlastní pověření také u příchozích omluvenek.

Snímek uchová témata a podpisy nejvýše 500 zápisů jedné výukové skupiny
za zvolené období. Je neměnný, ale **neuzavírá období** a neobsahuje
docházku ani pozdější opravy. Po vytvoření lze prohlédnout uloženou kopii
zápisů nezávisle na jejich aktuálním stavu.

U nenavázaného zápisu použijte **Propojit s výukou**. Nabídnou se jen
hodiny se shodnou skupinou, předmětem, učitelem, učebnou a časem. Po uvedení
důvodu opravy server ověří také historické účastníky. Téma a docházka se
nepřepisují. U podepsaného zápisu je potřeba oprávnění k opravě.

## Ověření a stažení oznámení

Postup pro [oznámení budoucí absence](../guides/attendance.md#jak-oznámím-absenci-předem)
je dostupný už ve vydané verzi. Překrývající se otevřená oznámení nelze odeslat.

Při ztracené odpovědi použijte **Ověřit odeslání** ve stejném dialogu.
Údaje zůstanou uzamčené a zopakuje se původní příkaz. Autor může otevřené
oznámení stáhnout v nabídce jeho akcí. Rodič potřebuje pověření k podávání
omluvenek pro konkrétní dítě a celé oznamované období; samotné právo čtení
nestačí.

Škola oznámení najde mezi omluvenkami k vyřízení. Uzavřít je lze po skončení
období a vyřízení navázaných skutečných absencí. Uzavřením se zastaví
připojování dalších absencí, dosavadní rozhodnutí zůstanou v historii.

## Omluvení zaznamenané absence

V **Omluvenkách** zvolte **Nová omluvenka**, vyberte dítě, období a důvod.
Lze poslat nejvýše 100 dostupných absencí najednou; konkrétní hodiny lze
upravit před odesláním. Potvrzené podání otevře svůj detail.

Škola může omluvit jen část hodin a o zbývajících rozhodnout zvlášť.
Zamítnutí vyžaduje důvod, který uvidí žák i oprávněný rodič. Rozhodnutí
žádosti a označení hodin jako neomluvených jsou samostatné údaje.
Stažení otevřené žádosti nevrací již vydaná rozhodnutí.

Při ztracené odpovědi na podání nebo rozhodnutí použijte **Ověřit výsledek**
ve stejné otevřené obrazovce. Údaje zůstávají uzamčené, aby se zopakoval
přesný původní příkaz. Aktuální výsledek se může objevit i během ověřování;
počet ověřovaných hodin stále odpovídá původnímu příkazu. Zavření obrazovky
nevrací případný již uložený zápis.
