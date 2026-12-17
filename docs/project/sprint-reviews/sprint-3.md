# Sprint 3

**Termín review:** 18. 12. 2026

**Podklady aktualizovány:** 18. 12. 2026

**Předchozí review:** [Sprint 2](sprint-2.md), ukončený 13. 11. 2026

## Cíl a výsledek sprintu

Navázat na tři priority minulého review: zjednodušit práci s rozvrhem,
snížit duplicity v aplikaci a zpevnit nasazování.

Výsledkem je propojený postup od podkladů přes ruční nebo automatické
sestavení až po zveřejnění a následné suplování. Generátor používá
OR-Tools CP-SAT, výpočet běží mimo HTTP požadavek a ověřený výsledek se
přebírá samostatně. Praktická použitelnost byla ověřena na testovací škole;
výkon na celé velké škole zatím doložený není.

## Porovnání se Sprintem 2

| Oblast | Sprint 2 | Stav při tomto review |
|---|---|---|
| Tvorba rozvrhu | Plány, úvazky, varianty, kolize a publikace. | Navazující kroky Podklady, Sestavení rozvrhu a Kontrola a zveřejnění. Ruční umisťování, náhled dopadu změn, historie a porovnání variant. |
| Automatické sestavení | Minulé review generátor jako dokončený výstup neuvádělo. | Generování, doplnění a zlepšování rozvrhu, průběh výpočtu, zastavení a samostatné převzetí výsledku. Zamčené hodiny zůstávají zachované. |
| Podmínky výuky | Základní kontroly kolizí a nedostupnosti. | Skupiny napříč třídami, souběžné bloky, typy a kapacity učeben, přesuny, obědy a upravitelná pravidla. Oddělení povinných podmínek od preferencí. |
| Trvalé a dočasné změny | Minulé review jejich pracovní postup nerozlišovalo. | Stálý rozvrh se připravuje ve variantách. Jednotlivé termíny se mění v Suplování. Návrh učitele čeká na rozhodnutí oprávněného správce. |
| Zveřejnění | Zveřejnění varianty. | Náhled kontrol, ochrana proti souběžnému přepsání a nahrazení platného rozvrhu s návazností historie výuky. |
| Osobní rozvrh | Základní zobrazení školních agend. | Pohled žáka, rodiče a učitele, dělená výuka, detaily hodin, tisk stálého rozvrhu, CSV a kalendářové odběry. |
| Společné rozhraní | Základní vizuální identita a responzivní komponenty. | Sjednocené ovládací prvky, navigace, dialogy, formuláře, načítání a lokalizace. Změny mají společná vizuální pravidla. |
| Provoz a modularita | Příprava nasazení, aktualizací, záloh a obnovy. | Samostatné verzované balíky agend, správa jejich životního cyklu a dokumentovaný instalační postup. Sdílené závislosti dodává jádro. |

## Co přibylo od původního termínu 11. prosince

| Oblast | Co lze předvést | Co ještě ověřit |
| --- | --- | --- |
| Rozvrh | Generátor zohledňuje vybavení učeben, skládá bloky a přiděluje místnosti společně. | Složitější souběhy na zadání celé školy a srozumitelnost výsledku pro rozvrháře. |
| Evidence | Záznam osoby lze vést i bez účtu. Při zařazování žáků lze před zápisem zkontrolovat dopady. | Převod dat existující školy včetně rodin a duplicitních jmen. |
| Komunikace | Týmové kanály, přímé zprávy, společné přílohy a náhled příjemců skupinových zmínek. | Rozlišení citace a samostatného vlákna ve všech částech webu. |
| Další agendy | Ve vývojové verzi mají hodnocení, úkoly, formuláře, kalendář i rezervace vlastní webové rozhraní. | Dokončení jednotlivých postupů pro různé role a ověření všech návazností. |
| Zpětná vazba | Interaktivní ukázka rozvrhu, návody podle rolí a vstup do komunity. | První samostatné průchody lidí, kteří se na vývoji nepodíleli. |

## Eliáš Jan Procházka a práce na rozhraní

- Zjednodušení přípravy rozvrhu a propojení existujících API do pracovního postupu.
- Ruční editor, ovládání generátoru, přehled výsledku a náhled změn před uložením.
- Rozvoj analytického jádra a optimalizace sestavování: úplný kandidát před
  dalším zlepšováním, průběžné ukládání a oddělení přípustnosti od preferenčního skóre.
- Sjednocení společných komponent, přístupnosti, lokalizace a mobilního ovládání.
- Modularita instalace, provozní nástroje, automatizace kontrol a webová dokumentace.
- Propojení nových agend se společným API klientem, práce s přílohami a náhled příjemců zpráv.

## Filip Nagy a práce na serveru a databázi

- Rozšíření kontraktů plánování, školních skupin, učeben a práce se školním rokem.
- API pro změny výuky, schvalování požadavků, přístupy a související školní postupy.
- Analytické kontrakty pro kontroly, porovnávání variant a dopady změn.
- Oddělení osoby od přihlašovacího účtu, příprava importních profilů,
  vazby rodin a kontroly školní evidence.
- Oddělení citace od cíle zprávy, kontroly příjemců a náhled dopadu přesunu události.

## Ukázka pro review

1. Připravit dělenou třídu, vybrat odbornou učebnu a zamknout jednu hodinu.
2. Sestavit rozvrh, vysvětlit zbývající preference a převzít ověřený návrh.
3. Zveřejnit variantu a ověřit, co vidí konkrétní žák a učitel.
4. Navrhnout jednorázovou změnu, schválit ji a ověřit dopad ve třídnici.
5. Ukázat, kde se hlásí nejasnosti a jak je reprodukovat bez osobních údajů.

## Podklady k týmovému hodnocení

### Co bylo ověřeno

- V oddělené kopii školy generátor dokončil **132 ze 132 hodin přibližně za
  154 sekund**. Jde o výsledek jednoho scénáře, nikoli výkonnostní záruku.
- Převzetí výsledku, opakované generování, zachování zamčené hodiny,
  ruční změna učebny, kopie a nahrazení zveřejněného rozvrhu.
- Žádost učitele sama výuku nezměnila; změna se projevila až po schválení.
  Kontrola odmítla samostatnou změnu porušující společný blok.
- Pohledy žáka, rodiče a učitele, tisk do PDF, CSV, vytvoření a zrušení
  kalendářového odběru.
- Rozvrhové obrazovky na desktopu a při šířce 320 px včetně 200% zvětšení textu.
- Při přípravě podkladů prošlo 263 testů webu a 25 vybraných testů
  se samostatnou databází PostgreSQL. Generátor má samostatný regresní test
  výpočtu, převzetí a publikace. Výsledek platí pro testované scénáře.

### Co zbývá a proč

- Při dřívějším měření dosáhlo pokrytí API 58,16 % oproti cíli 80 %. Pro pilotní
  řadu 0.2.x je dočasně povolen práh 50 % při zachování povinných testů
  a měření. Doplnění regresních testů a návrat k 80 % zůstávají otevřené
  v úkolu #26; výjimka neznamená úplné ověření produkční připravenosti.
- Ověřit shodu náhledu a výsledného zápisu při souběžných změnách
  kapacit a vybavení učeben.
- Ověřit více reálných zadání včetně celé školy přibližně se 40 třídami,
  složitých dělení, odborných učeben a různých týdenních cyklů.
- Nechat rozvrhářku projít celý postup bez vedení autora a zaznamenat místa,
  kde neví, jak pokračovat. Technický průchod nenahrazuje uživatelské ověření.
- Rozlišovat přípustný výsledek, splnění preferencí a prokázané optimum.
  Dokončený výpočet ani nízká penalizace samy nezaručují nejlepší možný rozvrh.
- Pokračovat v napojování zbývajících API do dalších agend. Samostatně
  ověřit, které každodenní postupy školy už aplikace pokrývá.

### Změna oproti minulému výhledu

Minulé review požadovalo hlavně rozvíjet a zjednodušovat tvorbu rozvrhu.
Nyní máme ověřený celý hlavní postup včetně generování. Další prioritou
je doložit jeho použitelnost a výkon na reálné škole, zachovat funkční
regresní kontroly a dokončovat související agendy podle potřeb uživatelů.

## Stav před prvním komunitním testováním

- Web a uživatelská dokumentace jsou nasazené. Pozvánka na Discord vede z webu,
  dokumentace i správně nastavených zpráv bota.
- Nové GitHub vydání nebylo vytvořeno. Čtyři existující vydání jsou koncepty;
  jejich balíčky proto nejsou veřejně ke stažení. Návod k instalaci ze zdrojů
  a interaktivní ukázka zůstávají dostupné. Značky verzí v Git repozitáři jsou
  veřejné jako součást historie kódu.
- Bezpečnostní upozornění a jejich automatické opravy jsou zapnuté pro veřejná
  repozitáře. Při kontrole nebylo otevřené žádné upozornění Dependabot.
- Review je naplánované na 18. 12. 2026. Tento dokument zachycuje stav a
  podklady k review, nikoli výsledek schůzky, která ještě nebyla zaznamenána.

### Navazující issues ve Sprintu 3

- [#28 Průchod rozvrhářky bez nápovědy](https://gitlab.spseplzen.cz/studentske-projekty/projekty-2026-2027/mtp1/navrh-a-implementace-modularniho-skolniho-informacniho-systemu/-/issues/28), Eliáš Jan Procházka.
- [#29 Generování na celé škole se složitým dělením](https://gitlab.spseplzen.cz/studentske-projekty/projekty-2026-2027/mtp1/navrh-a-implementace-modularniho-skolniho-informacniho-systemu/-/issues/29), Eliáš Jan Procházka.
- [#30 Shoda náhledu změny učebny se zápisem](https://gitlab.spseplzen.cz/studentske-projekty/projekty-2026-2027/mtp1/navrh-a-implementace-modularniho-skolniho-informacniho-systemu/-/issues/30), Filip Nagy.
- [#31 Import osob a rodinných vazeb bez duplicit](https://gitlab.spseplzen.cz/studentske-projekty/projekty-2026-2027/mtp1/navrh-a-implementace-modularniho-skolniho-informacniho-systemu/-/issues/31), Filip Nagy.
