---
title: Evidence školy ve vývojové verzi
description: Import osob, matrika, třídy, kontakty a převod do nového školního roku.
---

> **Vývojová verze.** Tyto postupy popisují rozpracované webové rozhraní.
> Pokud jste systém instalovali z vydání, použijte
> [návody pro vydanou verzi](../getting-started/introduction.md).

## Jak přidělit přístup k matrice

1. Ve **Správě přístupu** otevřete **Role a oprávnění** a zvolte **Nová role**.
   K vytvoření role potřebujete `roles.manage`.
2. Zadejte název **Matrikář** a volný kód, například `matrikar`. Ponechte
   **Provozní role**. Vyberte pouze **Spravovat matriční evidenci**
   (`registry.manage`) a zvolte **Uložit roli**. Tím povolíte i úpravy
   matriky. Pro pouhé čtení výkazů použijte samostatné oprávnění níže.
3. V **Účtech** otevřete u konkrétního člověka **Přiřadit role**. Zachovejte
   jeho dosavadní role, přidejte novou a zvolte **Uložit role účtu**. Ke správě
   účtu potřebujete `users.manage` a pro přidělení role `roles.manage` nebo
   odpovídající pověření `accounts.roles.assign`.
4. V profilu přepněte na novou aktivní roli a otevřete **Škola → Matrika**.
   Ověřte seznam žáků a zkontrolujte, že běžná role bez `registry.manage`
   matriku nezpřístupní. Správce s `audit.read` může vytvoření role a změnu
   účtu ověřit v části **Záznamy změn**.

Samotný název role ani správa školy přístup k matrice nezaručují. Přidáním
oprávnění do společné role by ho získali všichni její držitelé.

### Co zkontrolovat při úpravě role

Ve výchozím režimu `legacy` zahrnuje `registry.manage` všech pět práv
k výkazům včetně stažení XML s rodnými čísly. V režimu `split` se práva
k výkazům přidělují samostatně. V obou režimech můžete dát pracovníkovi
přístup jen k výkazům bez správy celé matriky.

| Činnost na webu | Potřebná oprávnění v odděleném režimu |
| --- | --- |
| Otevřít sběry, číselníky a aktuální údaje žáků ve výkazu | `registry.report.read` |
| Připravit podklad nebo opravit záznam | Ke čtení přidat `registry.report.write` |
| Zapsat stanovisko školy, zkontrolovat data nebo vytvořit snímek | Ke čtení přidat `registry.report.approve` |
| Otevřít uložené verze a historii testů | Ke čtení přidat `registry.report.history` |
| Stáhnout XML z uložené verze | Ke čtení a historii přidat `registry.report.export` |

Výběr nového žáka z matriky a oprava průběhu studia vyžadují navíc
`registry.manage`. Pro samotné odborné posouzení stačí
`registry.profile.approve` a pověření pro konkrétní školu.

Správce instalace může v `config.env` nastavit `BOD_REGISTRY_REPORT_ACCESS=split`.
Nejdřív přiřaďte potřebná práva aktivním rolím. Změnu načte nově vytvořený
kontejner API. Po změně režimu ověřte přístup pod jednotlivými rolemi.

## Jak dohledat změnu

Ve **Správě přístupů → Záznamy změn** otevřete událost. Uvidíte čas,
dostupné údaje o vykonavateli a roli, typ záznamu a jeho identifikátor,
pokud ho událost obsahuje. Pro dohledání jmen jiných účtů potřebujete
také `users.manage`. V **Technických údajích** najdete identifikátor
události, operaci a případné ID účtu. Původní a nové hodnoty polí se
v tomto protokolu nezobrazují.

Volbou **Historie vybraného záznamu** omezíte výpis na stejný typ a
identifikátor. Starší události se načítají postupně. Volba **Celá historie**
filtr zruší.

## Kdo potvrzuje rozsah výkazu M8

Ve **Škole → Správa školy → Příprava výkazů** vyberte školu a otevřete
**Výkaz M8**. Zkontrolujte verzi, rozhodný den a metodiku. V **Potvrzení
rozsahu** se pro každou stranu zobrazuje poslední potvrzení aktuální verze.
Starší doklady najdete v **Dřívějších potvrzeních**.

1. Pracovník s právem schvalovat výkazy zvolí **Zapsat stanovisko školy**. Uvede,
   zda škole stačí základní soubor, a doplní odkaz nebo číslo dokladu.
   Pokud škola potřebuje doplňkové soubory, samotný základní soubor nestačí.
2. Správce s přístupem k výkazům, `registry.manage` a `users.manage` rozbalí **Pověření odborníků**.
   Vyhledá aktivní účet, zkontroluje uživatelské jméno a IZO školy a zvolí
   **Pověřit odborníka**. Účet už musí mít roli s `registry.profile.approve`.
   Stejně lze pověření odvolat. Dřívější potvrzení zůstanou v evidenci.
3. Odborník s tímto oprávněním bez čtení výkazů otevře **Škola → Odborné
   posouzení výkazu**. Pokud má přidělených více škol, jednu vybere.
   Zkontroluje název, IZO a verzi výkazu a zvolí **Zapsat posouzení**.
   S právem číst výkazy najde tuto akci v **Přípravě výkazů**.
   Také v tomto případě potřebuje pověření pro danou školu.

Obě potvrzení dokládají posouzení rozsahu. Přijetí výkazu ministerstvem
ověřte samostatně podle výsledku podání.

Pro vlastní podklad zvolte **Připravit podklad**. Zadejte rozhodný den a
vyhledejte číselník podle kódu. Nová volba verze stejného číselníku nahradí
předchozí výběr. Při změně dne zkontrolujte označené verze. Neplatnou verzi
nahraďte nebo odeberte.

## Jak opravit nález ve výkazu M8

1. V podkladu zvolte **Zkontrolovat data**. Výsledky můžete omezit podle
   závažnosti a vyhledat podle jména žáka, evidenčního kódu, položky nebo
   popisu chyby. U shodných jmen porovnejte evidenční kód.
2. Pokud je chyba ve výkazu, zvolte **Opravit výkazový záznam**. Ověřte
   část školy, období a zdroj. Uveďte důvod opravy. Ve druhém kroku se
   předvybere dotčená položka, pokud ji lze upravit. Další pole otevřete
   volbou **Zobrazit všechny položky**.
3. Pokud nesouhlasí podklad o studiu, otevřete **Průběh studia**.
   Pokud kontrola určila konkrétní události, poznáte je podle štítku
   **Souvisí s nálezem**. Před opravou ověřte datum účinnosti a zdroj.
   U přerušení porovnejte počet celých měsíců s počtem měsíců včetně
   neúplných, pokud je kontrola uvádí. Rozhoduje metodika sběru.
   Původní záznam po
   opravě dohledáte volbou **Zobrazit i záznamy nahrazené opravou**.
4. Po uložení se spustí nová kontrola. Hledání i výběr závažnosti zůstanou
   zachované. Před uložením nové verze projděte také ostatní nálezy.
   Dříve uložené verze a jejich výsledky zůstávají beze změny.

Pokud systém nedokáže žáka jednoznačně přiřadit, zkontrolujte nejprve
jeho údaje v matrice a zopakujte kontrolu.

### Stažení výkazu

U uložené verze zvolte **Stáhnout XML**. Před potvrzením porovnejte
číslo verze, počet záznamů, název souboru a otisk SHA-256. XML může
obsahovat rodná čísla. Uložte ho do úložiště určeného školou.
Potvrzení stažení nemění oprávnění účtu ani neodesílá soubor na portál.

## Jak doložit výsledek podání

Vyberte uloženou verzi a ověřte, že otisk SHA-256 odpovídá odeslanému
souboru. V části **Výsledek z portálu** zvolte **Zapsat výsledek**.
Podle dokladu z portálu vyberte výsledek a uveďte odkaz nebo číslo dokladu.

Chybný zápis upravíte volbou **Opravit výsledek podání**. Změňte výsledek
nebo odkaz a doplňte důvod. Dřívější zápisy najdete v **Předchozích
dokladech**. Bod výsledek pouze eviduje. Soubor odešlete a přijetí ověřte
přímo na portálu.

## Jak zkontrolovat pravidla zpracování dat

V **Systému → Pravidla zpracování dat** rozbalte podrobnosti datové oblasti.
S oprávněním `audit.read` můžete pravidla číst. Pro úpravu potřebujete
`school.manage` nebo `roles.manage`. Pevnou lhůtu vyplňte jen tehdy, když
ji lze určit počtem dní. Vždy popište, od které události se počítá.
Uložení pravidla samo o sobě údaje nesmaže. Provedení výmazu nebo archivace
ověřte zvlášť u správce instalace.

## Základ matriky

Ve **Škole → Matrika** je evidence osob nezávislá na přihlašovacích účtech.
Vyžaduje oprávnění `registry.manage`. Akcí **Založit žáka** vytvoříte samostatný
záznam. Pokud už máte žákovské účty, zvolte **Převzít existující žáky**,
vyberte nejvýše 100 nepropojených účtů a zkontrolujte náhled.
Potvrzení založí osoby a propojí je s vybranými účty společně.

Shoda jména je pouze upozornění na možnou duplicitu. Při nalezené shodě
prohlédněte existující záznam a ověřte, zda účet patří stejné osobě.
**Ponechat jen účty bez konfliktu** odstraní problematické účty z aktuálního
výběru; neprovede jejich propojení ani nezmění existující osoby.

Samostatný záznam lze založit i bez účtu. Oprava jména a propojení či odpojení
účtu vyžadují důvod změny. Jméno v matrice a jméno účtu se upravují nezávisle;
rozdíl je v detailu viditelný. Odpojení nemaže osobu, účet ani historické vazby.
Připojení jiného účtu může být omezené dřívějším zařazením.

S oprávněním `school.manage` ukazuje detail také zařazení vedená pod touto
matriční osobou. Nejde o automatický převod veškeré dřívější evidence účtu.
Tato část zatím pokrývá identity a jejich vazby, nikoli úplné matriční údaje
nebo odeslání povinného sběru.

## Zařazení a přesun do jiné třídy

Akce **Přidat žáky do třídy** v seznamu třídy používá stejný serverový
náhled jako hromadné zařazení ze seznamu tříd. Cílová třída je předvyplněná.
Vyberte den ve školním roce a nejvýše 500 dosud nezařazených žáků. Náhled
ukáže období a překážky; potvrzení uloží vybraná zařazení společně.
Pro kratší vlastní období zůstává samostatná akce **Přidat na vlastní období**.
Ta ukládá jednotlivá zařazení postupně a při částečném neúspěchu zachová
již uložené žáky.

U zařazeného žáka otevřete nabídku akcí a vyberte **Přesunout do jiné třídy**.
Zvolte datum a novou třídu. Náhled ukáže původní i cílovou třídu, opouštěné
skupiny a skupiny získané automaticky. Členství v děleních původní třídy
musíte výslovně vyřešit. Budoucí členství lze odebrat se zachováním záznamu
v historii; zařazení začínající v den přesunu vyžaduje souhlas s nahrazením.
Po změně těchto voleb obnovte náhled a teprve poté přesun potvrďte.

Již zveřejněné úkoly, formuláře a události si ponechají původní příjemce.
Členství v děleních nové třídy zkontrolujte po přesunu. Při změně podkladů
obnovte náhled. Při nejisté odpovědi opakování potvrzení ve stejném dialogu
použije původní příkaz; před ověřením výsledek neupravujte.

Z detailu propojené matriční osoby lze otevřít zařazení žáka a podle
oprávnění také rodičovské vazby. Založení matričního záznamu účet nevytváří.

## Import žáků a rodin bez účtů

V **Škole → Matrika** otevřete **Importovat do matriky**. Kromě přístupu do
matriky potřebujete `school.manage` a `people.manage`. Vyberte školní rok.
Pro každou část importu použijte stejný zdroj. Identifikátor `external_id`
musí ve zdroji trvale patřit jediné osobě, i mezi žáky a rodiči.

1. Pro **Žáky** přiřaďte `external_id`, `first_name` a `last_name`. Třídu
   vyberte společně nebo přiřaďte `class_name` s jednoznačným názvem v daném
   roce. Bez vlastních sloupců `valid_from` a `valid_to` platí zařazení po
   celý školní rok. Koncové datum je první den mimo zařazení. K zařazení
   můžete doplnit školní identifikátory `study_field_id` a `specialization_id`.
2. Pro **Rodiče** použijte samostatný soubor se stejnými třemi povinnými
   údaji osoby. U obou druhů osob lze doplnit evidenční kód `record_code`,
   e-mail `email`, telefon `phone` a pohlaví `gender` podle nabídky u mapování.
   Při neshodě identity ověřte zdroj a opravte údaje před potvrzením.
3. **Vazby rodičů** přidejte až po ověření obou osob. Vyplňte
   `parent_external_id` a `student_external_id`, vztah, počátek a případný
   konec přístupu a jeho podklad. Pro čtení, omlouvání a souhlas zletilého
   uveďte jednotlivě `true` nebo `false`. Omlouvání vyžaduje i čtení.
   Rozsah a dobu přístupu vždy zkontrolujte podle doloženého pověření.
4. U každého souboru zvolte **Zkontrolovat na serveru**. Ověřte přiřazení
   sloupců, počty, období a upozornění. Pak zvolte **Potvrdit import**.
   Každý soubor se ukládá samostatně. Odmítnutí vazby nevrátí předchozí
   import osob. Při opakování stejných dat zkontrolujte počet nových osob
   a výsledek jednotlivých řádků.

Přístupy se vydávají samostatně. U žáka bez účtu použijte **Vydat přístup**.
Pověřený správce potřebuje `accounts.issue` a právo přidělit příslušnou
roli. Ověřte osobu, uživatelské jméno a způsob předání. Zvolte
**Zkontrolovat přístupy** a po kontrole **Vytvořit účty a pozvánky**.
Založení osoby rodiče ani jeho pověření samo o sobě přístupové údaje nevydá.

## Hromadný nástup žáků a rodičů

Ve **Škole → Třídy** vyberte školní rok a otevřete **Importovat žáky a rodiče**.
Potřebujete oprávnění ke správě školy i uživatelských účtů.

1. Vyberte **Žáci**, **Rodiče** nebo **Vazby rodičů**. Nejdříve importujte
   osoby, potom jejich vazby. Pro všechny související seznamy ponechte stejný
   **Zdroj dat** a stálé identifikátory osob ve zdroji.
2. Nahrajte UTF-8 CSV/TSV do 4 MB nebo vložte tabulku včetně hlavičky.
   Jeden import může obsahovat nejvýše 2 000 záznamů. Zvolte odpovídající
   oddělovač a každému sloupci přiřaďte jeho význam. Hlavičku lze stáhnout
   přímo v dialogu; její pole se přiřadí automaticky.
3. U osob vyplňte identifikátor ve zdroji a uživatelské jméno. Jméno a
   příjmení jsou samostatná pole. Existující účty si zachovají osobní údaje,
   role a hesla. Kontaktní údaje se tímto importem nepřenášejí.
4. Žáky lze zařadit do společné existující třídy. Výchozí období odpovídá
   vybranému školnímu roku; vlastní termíny v souboru mají přednost. Pro
   různé třídy přiřaďte sloupce `class_id` a `valid_from`, případně `valid_to`.
   Třídy musí před importem existovat. Žáky bez třídy lze zařadit později.
5. U rodičovských vazeb uveďte identifikátory již importovaných osob,
   vztah, období přístupu, oprávnění ke čtení a omlouvání, souhlas a podklad
   oprávnění. Vztah je `parent`, `legal_guardian` nebo `authorized_contact`;
   logické hodnoty jsou `true` a `false`. Systém tato oprávnění neodhaduje.
6. Zvolte **Zkontrolovat na serveru**. Projděte počty, mapování, nepoužité
   sloupce a případné změny existujících rodičovských oprávnění. Chybný
   seznam opravte přes **Upravit data**. Náhled platí jednu hodinu.
7. Potvrďte kontrolu a zvolte **Potvrdit import**. Server uloží celý import
   v jedné transakci. Při změně podkladů je nutný nový náhled. Pokud se
   ztratí odpověď na potvrzení, dialog ověří stav; stejné potvrzení lze
   bezpečně opakovat. Výsledky žáků, rodičů a vazeb jsou stránkované.

Import nevydává hesla. Po dokončení otevřete **Správu přístupu** a novým
účtům vydejte dočasná přístupová hesla přes obnovení hesla. Každému člověku
předejte pouze jeho vlastní údaje. Opakování importu není obnovením hesel.

## Odvolání náhledu importu

Zavřením dialogu zůstává náhled na serveru aktivní až do vypršení platnosti.
Pokud jste například zvolili nesprávnou třídu, otevřete připravený náhled,
zvolte **Odvolat náhled** a potvrďte odvolání. Původní náhled už nelze použít
k importu. Po opravě údajů vytvořte nový.

Po výpadku spojení nejdřív ověřte stav v seznamu posledních importů.
Odvolat lze jen dosud platný náhled. Již dokončený import tím nevrátíte.

## Zařazení a kontakty žáka

Ve **Škole → Třídy a žáci** otevřete třídu. Seznam ukazuje žáky zařazené
k vybranému dni a jejich výukové skupiny. Pole **Najít žáka** prohledá
celou třídu včetně dalších stránek. S přístupem k adresáři lze hledat
i podle uživatelského jména. Výběrem **Výukové skupiny** zúžíte seznam
na její členy. Při změně data se výběr skupiny zruší.

**Detail žáka** je dostupný ze seznamu třídy i přehledu rodinných vazeb.
Ukazuje třídu, obor, zaměření a výukové skupiny k vybranému dni. Kontakty
zohledňují aktuálně platná oprávnění k údajům ze zvoleného dne; nejde o archiv
dřívějších přístupových práv. Stav účtu je také vždy aktuální. Čtení školního přehledu
nevyžaduje celý adresář účtů; správa účtů a rodinných vazeb má vlastní oprávnění.

**Změny tříd** a **Změny skupin** zobrazují neměnný archiv záznamů nahrazených
hromadnou změnou zařazení napříč školními roky. Nejde o úplnou historii
studia ani seznam všech dřívějších členství.

## Přístup rodičů a kontaktů

V **Škole → Třídy a žáci → Rodiče a kontakty** vyberte u žáka
**Správa přístupu**. Přiřazením osoby vzniká rodinná vazba; zkontrolujte také
výchozí pověření, která z ní systém vytvořil. Nejde o potvrzení právního
vztahu ani doloženého souhlasu.

U kontaktu lze udělit přístup ke čtení nebo ke čtení a podávání omluvenek,
omezit platnost přístupu, školní rok a období přístupných záznamů. Zapište
podklad. Souhlas zletilého žáka potvrzujte jen tehdy, pokud je doložený;
zaškrtnutí samo souhlas nezískává. Datum dosažení zletilosti a zdroj jeho
ověření se spravují společně pro žáka, bez zadávání data narození.

Pokud už kontakt pověření má, výslovně vyberte, zda je ponechat a přidat další,
nebo všechna neodvolaná pověření tohoto kontaktu k žákovi ihned odvolat a
nahradit, včetně pověření pro jiné školní roky. Samostatné odvolání vyžaduje
důvod a zachovává historii. Stav **Neodvolané** sám nepotvrzuje aktuální přístup;
uplatní se také období, rodinná vazba, účet kontaktu a případný souhlas.

## Kontrola skupin před rozvrhem

Ve **Škole → Výukové skupiny → Skupiny** vyhledejte skupinu podle názvu
nebo třídy. Na úzké obrazovce se po výběru otevře detail. Přes
**Všechny skupiny** se vrátíte ke stejnému hledání.

Seznam žáků zahrnuje členství během vybraného školního roku. Akce
**Prověřit výběr žáků** otevře jmenný přehled pro konkrétní den se třídou
a členstvím ve vybrané skupině. Lze hledat a zobrazit jen dosud nezařazené
žáky. Přehled respektuje rozsah skupiny, platné zařazení a aktivní účet.

V části **Souběhy** vyberte druhou skupinu. Společný žák se započítá jen
tehdy, když se období obou členství překrývají. Pro rychlejší kontrolu
zapněte **Jen skupiny se společnými žáky**. Dostupnost vyučujících
a učeben zkontrolujte při sestavení rozvrhu.

U skupiny navázané na dělení třídy se zobrazí **Kontrola dělení**. Stejná
kontrola je také v detailu záznamu v **Dělení tříd**. Prověřuje celé období
platnosti dělení v jeho školním roce, včetně budoucích změn členství.
Ukáže chybějící či vícenásobné zařazení a členství mimo zdrojovou třídu,
případně chybějící výsledné skupiny. Souhrn počítá různé žáky v každé kategorii;
jednotlivá období s nálezy jsou uvedená zvlášť. Dostupnost jmen respektuje
oprávnění k adresáři účtů.

## Rozdělení do nových tříd

Ve **Škole → Třídy a žáci → Třídy** zvolte **Rozdělit žáky do tříd**.
Můžete zařadit žáky do existující třídy nebo připravit více nových tříd
najednou. Pro nové třídy určete názvy, ročníky, případné třídní učitele,
datum zařazení a nejvyšší počet žáků pro tento návrh. Tento počet omezuje
rozdělení; nestává se trvalou kapacitou evidence třídy.

Vyberte nezařazené žáky. Jednotlivci můžete určit konkrétní třídu nebo v
**Možnostech zařazení** omezit povolené třídy. Ostatní server rozděluje podle
jejich volných kapacit. Jeden návrh podporuje nejvýše 100 tříd a 500 žáků;
nejde o automatickou tvorbu výukových skupin ani přijímací řízení.

**Navrhnout rozdělení** pouze připraví kontrolu. Uvidíte obsazení tříd,
zařazení jednotlivých žáků a případné překážky, včetně překryvu s budoucím
zařazením. Návrh s konflikty nelze potvrdit. Teprve **Vytvořit třídy a
zařadit žáky** uloží společně nové třídy i zařazení do konce školního roku.
Pokud se podklady mezitím změnily, vraťte se k výběru a vytvořte nový náhled.

## Přechod do nového školního roku

Ve **Škole → Podklady školy → Školní roky** nejprve založte navazující rok.
Potom zvolte **Připravit nový rok**. Průvodce vyžaduje správu školy a účtů.

1. Vyberte výchozí a nový rok. Přenos skupin je zapnutý; kopie úvazků je
   volitelná a vyžaduje oprávnění upravovat rozvrhy. Konkrétní úvazky
   vyberete v náhledu před potvrzením.
2. U každé třídy vyberte **Převést tuto třídu**, **Ukončit studium** nebo
   **Vynechat**. Převod vytvoří novou třídu; ověřte navržený název, ročník
   a třídního učitele. Ukončení zahrne žáky jako absolventy bez nového zařazení.
   Vynechání třídu ani její žáky do tohoto převodu nezahrne a samo nepotvrzuje
   ukončení studia. Ve **Výjimkách žáků** nastavte přestupy, opakování ročníku
   nebo jednotlivce bez nového zařazení. Výběr vychází ze zařazení na konci
   výchozího roku. U celé ukončované třídy nelze jednotlivci nastavit novou
   třídu; pro opakování použijte převod třídy a individuální výjimky.
   Pro rozdělení použijte **Rozdělit do další třídy**, upravte název nového
   cíle a ve **Výjimkách žáků** do něj přesuňte konkrétní žáky. Ostatní
   následují výchozí cíl původní třídy. Výukové skupiny a úvazky se kopírují
   k výchozímu cíli; pro další cílové třídy je připravte po převodu.
   Přímé sloučení více zdrojových tříd do jedné cílové průvodce nepodporuje.
3. V náhledu projděte převody, ukončované a vynechané třídy, žáky a rozsah
   kopírovaných podkladů. Potvrďte kontrolu a teprve poté proveďte převod.
   Při kopii úvazků můžete hledat podle předmětu, skupiny a učitele a omezit
   seznam na konkrétní výukový plán. Filtr nemění předchozí výběr; hromadná
   volba zahrne všechny výsledky hledání, nejen zobrazenou stránku. Úvazek
   bez přenášené skupiny nelze vybrat. Souběžné bloky se přenášejí celé;
   při neúplném výběru nabídne průvodce výběr nebo vynechání celého bloku.
   Po změně výběru zvolte **Obnovit náhled převodu** a znovu potvrďte kontrolu.
   V části **Pravidla rozvrhu pro nový rok** můžete z každého plánu zvolit
   jednu zdrojovou variantu. Po obnovení náhledu uvidíte názvy přenášených
   pravidel a upozornění na neplatné učitele či nedostupné učebny. Pravidla
   vzniknou v nových pracovních variantách bez rozmístěných hodin. Nastavení
   pravidel se nemění a je potřeba je ověřit pro nový rok. Bez výběru varianty
   se její pravidla nekopírují.
   Blokující nálezy učitelů je nutné opravit, vynechat dotčené úvazky,
   nebo vypnout jejich kopii a vytvořit nový náhled. Také při změně podkladů
   nebo vypršení platnosti obnovte náhled; návrat zachová rozepsané nastavení.

Převod vytváří nové třídy a zařazení, původní historii zachovává. Kopírované
úvazky ponechávají původní učitele a dotace; neprovádějí úpravu podle ŠVP
nového ročníku. Po převodu zkontrolujte skupiny, úvazky, kalendář i pravidla
rozvrhu včetně oběda. Rozmístění hodin ani zveřejnění rozvrhu se nepřenáší;
kopie pravidel vzniká jen z výslovně vybraných variant. Přijímané žáky přidejte
importem nebo rozdělením do tříd.

Po zavření průvodce nebo prohlížeče nabídne další otevření stejným účtem
a rolí ve stejném prohlížeči poslední uložený serverový návrh. Nepotvrzený
návrh obnoví nastavení; před zápisem vytvořte čerstvý náhled a znovu jej
zkontrolujte. Rozpracované změny, pro které jste ještě nevytvořili náhled,
se tímto způsobem neukládají. Volba **Začít bez uloženého návrhu** odebere
odkaz na nepotvrzený návrh z prohlížeče.

Pokud už bylo potvrzení odeslané, průvodce nejprve ověří jeho stav.
Dokončený výsledek pouze otevře. Volba **Dokončit původní převod** opakuje
původní příkaz se stejnou identitou; nevytváří další převod. Po ztracené
odpovědi použijte **Ověřit výsledek převodu**. Zavření průvodce probíhající
zápis neruší. Volba **Hotovo** po zobrazení výsledku odstraní uložený odkaz.

Nové třídy musejí mít jedinečné názvy a nesmějí již existovat v cílovém roce.
Přesun do již existujících tříd tento průvodce nenabízí. Pokud vynechané skupiny používají loňské
úvazky, jejich kopii vypněte a podklady připravte v novém roce samostatně.
