---
title: Výuka a třídnice ve vývojové verzi
description: Volné učebny, změny v týdnu, správa třídnice a oznámení absence.
---

> **Vývojová verze.** Tyto postupy popisují rozpracované webové rozhraní.
> Pokud jste systém instalovali z vydání, použijte
> [návody pro vydanou verzi](../getting-started/introduction.md).

## Od skupiny k rozvrhu

1. V **Rozvrhu** otevřete **Tvorbu rozvrhu**. V **Podkladech** zkontrolujte
   školní rok a plán. **Přehled** ukáže, kde chybí týdny výuky, skupiny,
   úvazky nebo zvonění. Výběrem řádku otevřete příslušnou část.
2. Ve **Skupinách** vyhledejte třídu nebo skupinu. Zkontrolujte
   [členství a souběhy](school.md#kontrola-skupin-před-rozvrhem).
   Volba **Přejít na úvazky** nastaví filtr a předvyplní skupinu
   při přidání úvazku. U celé třídy můžou ve výběru být i její dělené skupiny.
3. V **Úvazcích** přiřaďte předmět a vyučujícího. Pro každý typ týdne
   vyplňte počet hodin. Nula znamená týden bez výuky. Prázdné pole označuje
   chybějící údaj. Před uložením zkontrolujte náhled změn.
4. V **Sestavení rozvrhu** rozmístěte hodiny. Před zveřejněním projděte
   chyby, upozornění a preference. I když už nic nebrání zveřejnění,
   může zbývat například kontrola odbornosti učitele.

## Ruční sestavení a přesun výuky

Při přechodu ze skupiny nebo z filtrovaných úvazků do **Sestavení rozvrhu**
se přenese vybraná skupina. Zkontrolujte typ týdne. Počet umístěných hodin
odpovídá aktuálnímu výběru třídy, skupiny a vyučujícího.

- Pro novou hodinu vyberte výuku a potom místo v rozvrhu. Můžete začít
  i prázdným políčkem. Výběr úvazku pak respektuje aktivní filtry.
- Pro přesun otevřete hodinu, zvolte **Přesunout** a vyberte nový čas.
  U propojené výuky zkontrolujte v náhledu všechny skupiny a učebny.
  Až **Potvrdit změnu** zapíše přesun do varianty.
- Pokud počet hodin překračuje úvazek, rozbalte **Prověřit hodiny navíc**.
  Vyberte konkrétní hodinu a zkontrolujte, jestli je potřeba upravit
  rozvrh nebo počet hodin v úvazku.

## Automatické sestavení

V části **Sestavit automaticky** zvolte způsob sestavení a rozsah výuky.
Návrh zahrnuje všechny typy týdnů. I při výběru jedné skupiny může zahrnout
další úvazky z propojených bloků. Jejich seznam rozbalíte v části
**Rozsah výuky**. Před spuštěním zkontrolujte počty hodin pro jednotlivé týdny.

V hotovém návrhu otevřete **Změny**. Do hledání můžete napsat několik slov
v libovolném pořadí, třeba příjmení vyučujícího a kód učebny. Hledání zahrnuje
původní i navrženou učebnu. Volbou **Ukázat hodinu** otevřete její umístění.
Přes **Zpět na změny** se vrátíte ke stejnému výběru.

Volba **Použít v této variantě** po potvrzení převezme celý návrh, i když jste
seznam právě zúžili hledáním. Zveřejnění rozvrhu je samostatný krok.

## Porovnání snímků a vrácení úpravy

Před úpravou otevřete **Porovnat varianty** a zvolte **Uložit aktuální snímek**.
Pokud už snímek aktuálního stavu existuje, můžete rovnou začít upravovat.
Po změně uložte další snímek. Směr porovnání můžete obrátit volbou
**Prohodit snímky**. Názvy a časy zvonění se doplňují podle současných údajů
variant. Při vývozu do CSV se použijí jen načtené rozdíly.

V **Historii úprav** zvolte **Moje úpravy**. U propojené výuky rozbalte
**Zahrnuté úvazky**. Před potvrzením volby **Vrátit úpravu** ověřte čas a počet
dotčených hodin. Server zkontroluje, zda lze úpravu vrátit bez přepsání dalších změn.

## Rezervace volné učebny

Nejprve [vyhledejte dostupnou učebnu](../guides/rooms.md).
Podmínky můžete změnit přes **Upravit hledání**.

Pokud škola používá webové **Rezervace**, může správce zařadit místnost mezi
rezervovatelné učebny. S oprávněním k rezervaci se u volné učebny objeví
**Rezervovat**. Zkontrolujte převzatý čas, doplňte účel a ověřte dostupnost.
Teprve **Rezervovat tento termín** odešle rezervaci. Kapacita učebny udává
počet míst pro žáky, místnost se rezervuje jako celek.

## Změna kapacity nebo dostupnosti učebny

Před uložením zkontrolujte výuku a rezervace ve vybraném období. Pokud
některé dopady spadají mimo něj, zvolte **Zkontrolovat celé období**.
Když od kontroly přibyla rezervace, použijte **Obnovit náhled** a projděte
změny znovu. Pokud v učebně stále probíhá naplánovaná výuka, před vyřazením
učebny nejprve zajistěte jinou místnost.

## Zpřístupnění rozvrhu skupiny

V **Týdenním rozvrhu** otevřete **Zpřístupnění rozvrhu**. S oprávněním
`timetable.read` uvidíte svá pověření. Správce s `timetable.edit` uvidí
také pověření ostatních. Pokud má pouze právo upravovat rozvrh, najde stejný
přehled v **Tvorbě rozvrhu**.

1. Předem ověřte, že příjemce má v aktivní roli `timetable.read`.
   Pověření rozšiřuje výběr skupin v rozvrhu a šablonách. Práva k úpravám,
   historii a mimořádné výuce se posuzují samostatně.
   Po odvolání pověření může příjemce dál vidět výuku, ke které má
   přístup ze své role. Například suplující s právem `timetable.substitute`
   má přístup k rozvrhu přes API i bez pověření. Pro otevření týdenního
   přehledu na webu potřebuje `timetable.read`.
2. Zvolte **Přidat pověření**. Pro výběr aktivního účtu potřebujete také
   `users.manage`. Vyhledejte člověka podle jména nebo přihlašovacího jména
   a zvolte **Vybrat účet**.
3. V **Období viditelné výuky** označte první a poslední den výuky, které
   může příjemce vidět. Dny musí patřit do jednoho školního roku.
   Zkontrolujte nabízený školní rok a vyberte výukovou skupinu.
4. V **Platnosti přístupu** určete, kdy může příjemce rozvrh otevřít.
   Například při poradě v úterý může mít na dvě hodiny přístup k výuce
   celého týdne. Platnost končí v zadaný čas a smí trvat nejvýše 366 dní.

U platného nebo plánovaného pověření můžete zvolit **Odvolat pověření**.
V potvrzení zkontrolujte příjemce, skupinu a oba časové rozsahy.
Jiná pověření a přístup vyplývající z role zůstávají v platnosti.

## Změny v týdnu

V **Týdenním rozvrhu** vyberte **Podle data**. Pokud má vybraná třída,
učitel nebo žák změněné hodiny, tlačítko s kalendářem ukáže jejich počet.
Otevřete **Změny v týdnu** a vyberte hodinu. Denní rozvrh se posune přímo
k ní. Stálý rozvrh ukazuje obvyklou výuku bez těchto výjimek.

## Výběr více hodin v suplování

V části **Suplování** otevřete **Hodiny a změny** a vyberte období.
Hodiny jsou seskupené podle dne výuky. U souběžných hodin sledujte vedle
předmětu také skupinu. Hledání můžete kombinovat, například zadat učebnu
a předmět. Počty u filtrů se přepočítají podle hledání.

Zaškrtnuté hodiny zůstávají vybrané i po změně hledání. Pokud některou
nevidíte, zvolte **Zobrazit celý výběr**. V okně **Upravit vybrané hodiny**
ověřte seznam a termíny. Zadané změny se použijí na všechny vybrané hodiny.
Volba **Zkontrolovat změnu** otevře náhled před uložením.

Pokud náhled upozorní na rozdělení společného bloku, zkontrolujte i zbývající
skupiny. Souběžné hodiny mají začínat a končit společně. Když náhled nabídne
**Přidat k úpravě**, ověřte uvedené hodiny a přidejte je do formuláře.
Před dalším náhledem zkontrolujte, že zadaná změna platí i pro přidané hodiny.
Pokud nabídka chybí, ověřte celý blok ručně v rozvrhu.

## Žádost učitele o změnu hodiny

V **Rozvrhu** otevřete **Moje požadavky** a vyberte **Návrhy změn**.
Vyhledejte předmět, třídu nebo učebnu. U přesunuté hodiny vybírejte den,
kdy se má skutečně učit.

1. Vyberte hodinu. Pro přesun zvolte **Změnit termín**, nové datum a hodinu
   podle zvonění. Pro zrušení zvolte **Zrušit hodinu**.
2. Napište důvod a odešlete požadavek. Rozvrh se změní až po schválení.
3. Výsledek najdete v **Podaných požadavcích**. Dokud škola nerozhodne,
   můžete požadavek stáhnout.

O nový termín můžete požádat také u hodiny, kterou suplujete. Při samotném
přesunu zůstává stejný vyučující a učebna. Pokud hodina neměla přidělenou
učebnu, nepřidělí se jí ani po přesunu.

Pokud se mezitím změnil rozvrh, další odeslání znovu ověří vybranou
hodinu. Když se změnila přímo tato hodina, vraťte se na seznam a vyberte
aktuální termín. Při ztrátě odpovědi použijte **Zopakovat stejné odeslání**.
Pokud jste formulář zavřeli, zkontrolujte nejdřív podané požadavky.

## Kontrola změny při suplování

V **Suplování** otevřete **Návrhy změn** a vyberte **Prohlédnout požadavek**.
Porovnejte datum, čas, vyučujícího a učebnu před změnou a podle návrhu.
Pokud náhled ukazuje jiné hodiny nebo obsazení než žádost, schválení se
zablokuje. Zavřete požadavek, obnovte rozvrh a znovu ho otevřete. Pokud
rozdíl trvá, můžete požadavek s vysvětlením zamítnout a změnu připravit
v **Hodinách a změnách**.

## Výuka při školní akci

V **Suplování** otevřete **Školní akce** a u příslušné akce zvolte
**Zkontrolovat dopad do výuky**. Vyberte konkrétní termíny, zkontrolujte
dotčené skupiny a přes **Zkontrolovat vybranou změnu** doplňte důvod.
Zvolte **Ověřit vybrané hodiny**. Teprve **Zrušit vybrané hodiny** změní
výuku. Rezervace zkontrolujte samostatně.

Pokud se akce přesune, otevřete **Provedené změny výuky** a zvolte
**Vrátit změny výuky**. Zadejte důvod a uložte ho. Pokud se dotčené
hodiny mezitím změnily, zkontrolujte aktuální rozvrh.

## Souběžné úpravy rozvrhu

Když jiný rozvrhář mezitím uloží změnu stejného návrhu, použijte
**Obnovit podklady**. Původní potvrzení už nelze použít.
U jednotlivé hodiny porovnejte **Aktuální umístění** a **Váš návrh**.
Přes **Upravit umístění** zkontrolujte čas i učebnu. Vyberte
**Zkontrolovat změnu** a až po přečtení nového náhledu změnu potvrďte.
Pokud už hodinu nelze upravit nebo jste připravovali výměnu hodin,
vraťte se do aktuálního rozvrhu a začněte výběrem hodin.

Po nahrazení zveřejněného rozvrhu se může učebna u dřívější hodiny
lišit od zápisu v třídnici. V takovém případě detail hodiny rozliší
**Učebnu podle rozvrhu** a **Učebnu v třídnici**. Pro ověření skutečného
průběhu výuky otevřete zápis.

## Export vybraného týdne

V režimu **Podle data** vyberte například učebnu a otevřete **Kalendář a CSV**.
Zkontrolujte název a týden. **Stáhnout vybraný rozvrh (.ics)** a **Stáhnout CSV**
zahrnou výuku z tohoto výběru. Stažené soubory se dále neaktualizují.
Máte-li také osobní rozvrh, v části **Osobní rozvrh bez filtrů** najdete
jeho vlastní soubor a [průběžný odběr](../guides/timetable.md#jak-dostanu-rozvrh-do-kalendáře).

## Který pokus učitel hodnotil

V **Úkolech a aktivitách** otevřete zadání a odevzdané řešení. U více
pokusů vyberte číslo pokusu. Zveřejněné známky přiřazené tomuto pokusu
najdete pod řešením. Výběrem známky přejdete na její detail v **Hodnocení**.
Odtud lze otevřít stejný pokus znovu.

Každý pokus má vlastní výsledky. Pokud u posledního pokusu známku nevidíte,
podívejte se i na předchozí. Žák a oprávněný rodič vidí zveřejněné
hodnocení, pokud mají přístup k úkolu i známce.

## Co umožňuje správa bez oprávnění k zápisu

| Oblast   | Co správce může                                                        | Co vyžaduje další oprávnění                                                                                                                                                      |
| -------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kalendář | S `calendar.manage` spravuje jednotlivé termíny, série a přihlašování. | Vytvoření a úprava hlavní události, náhled příjemců a zveřejnění vyžadují `calendar.write`.                                                                                      |
| Známky   | S `grading.manage` spravuje společná zadání.                           | K zápisu, opravě, zveřejnění nebo stažení jednotlivé známky potřebuje také `grading.write`. Samotné právo zápisu platí jen pro vlastní výuku.                                    |
| Třídnice | S `classbook.manage` může upravit koncept zápisu.                      | V deníku podepisuje vlastní hodinu vyučující s `classbook.write`. U podpisu se zaznamená účet podepisujícího. Pro opravu podepsaného zápisu je potřeba také `classbook.correct`. |

Při nastavování vlastní role ověřte, které úkony má daný člověk vykonávat.
Oprávnění k zápisu přidejte jen tam, kde je pro ně potřebuje.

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
