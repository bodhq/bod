---
title: Design systém
description: Společná vizuální pravidla, komponenty a přístupnost rozhraní bod.
---

# Design system

Sdílené UI sjednocuje ovládání, nikoli pracovní postup všech agend.
Hlavní úloha patří přímo na stránku. Zprávy používají konverzace, historii
zpráv a trvalý editor odpovědi. Hodnocení používá předměty a klasifikační
knihu; úkoly zadání a odevzdání, formuláře vyplnění otázek a rezervace
výběr zdroje a termínu. Nepřeváděj tyto postupy na univerzální seznam
záznamů s řetězcem detailových a editačních dialogů.
Úkoly a formuláře začínají přehledem přes celou šířku s hledáním, kompaktními
filtry a běžnými řádky záznamů. Otevření přejde na samostatný detail nebo
formulář; nevytvářej druhý úzký sidebar a prázdnou kartu „vyberte záznam“.
Výběr, filtr a hledání zůstávají v URL, aby se při návratu neztratily.
`ModuleLayout contentKey` při změně dokumentu vrací obsah nahoru a přesouvá
do něj fokus. Samotné filtrování klíč obsahu nemění.

`CommandForm` sdílí validované odeslání, patičku, stav zápisu, chybu
 a ochranu rozepsaných hodnot. `CommandDialog` je jeho volitelný obal
pro krátkou vedlejší úlohu, nikoli výchozí podoba hlavní práce.
`MasterDetail` drží na desktopu výběr vedle obsahu a na úzkém displeji
zobrazuje jednu část s dostupným návratem. Výšku odvozuje od skutečného
prostoru shellu a vizuálního viewportu včetně mobilní klávesnice; neodpočítává
pevně zadanou výšku mobilní hlavičky. Konverzace si pamatují rozepsaný
text při přepínání v téže relaci; aktualizace zpráv nesmí skákat při čtení
historie. `PanelHeader actionLayout="inline"` zachovává drobné navigační
ikony u nadpisu také na telefonu; při zvětšení textu dovolí jejich přesun
na další řádek, aby nadpis neztratil čitelnost. Pokud na krátkém displeji
nebo při zvětšení textu nestačí výška pracovního prostoru, stránka umožní
svislé posouvání celé plochy místo oříznutí editoru a závěrečných akcí.

Datum s časem zadávej přes `DateTimePicker`, který skládá stejný kalendář
jako ostatní obrazovky a samostatný čas. Hodnoty se interpretují ve školním
pásmu. Celodenní událost nabízí pouze data; výlučný konec vysvětli u výběru.
Přílohy používej přes společné `AttachmentButton` a `Attachments` z jádra,
aby přístup, načítání, formáty a průběh nahrávání měly jednu implementaci.
Učitelská klasifikační kniha podporuje přímý zápis v buňce: žák, výuka a datum
vycházejí z kontextu tabulky. Běžné přidání nesmí vyžadovat samostatnou stránku.
Datové sloupce nejsou identitou společné práce; takovou vazbu musí dodat API.
Při zápisu se kontext nemění a chyba zachová rozepsanou hodnotu.
Hodnocení rodiny vždy patří konkrétnímu dítěti. Výběr dítěte má přednost před
filtrem předmětu a data; známky sourozenců neslučuj do stejné karty předmětu.
Každý výsledek zobraz jednou s datem a zpětnou vazbou. Detail obsahuje žáka,
výuku, hodnocené období a stav jako pojmenované textové hodnoty.
`CommandForm submitTone` předává sémantický tón společným `FormActions`;
potvrzení stažení hodnocení používá destruktivní tón a konkrétní sloveso.
Podrobnosti záznamu skládej z `DetailList` a `DetailSection`; stav, termín,
verze a počet jsou pojmenované textové hodnoty. Delší zadání, řešení, komentáře
a popisy používají `TextContent`, který zachovává odstavce a zalamuje dlouhé
odkazy. Nevytvářej pro stejný text další modulovou podobu.
Výběr záznamu v běžném seznamu zabírá celou šířku řádku; název a doplňující
údaje v `SelectionButton` mají kompaktní společné rozestupy.
Krátké filtry v nástrojové liště používají `ChoiceGroup stretch={false}`:
šířku určuje popisek a volby se podle prostoru zalamují. Každá volba má
minimální dotykovou plochu 44 × 44 px také u jednociferných hodnot. Neroztahuj několik
krátkých filtrů přes celou širokou pracovní plochu.
`RecordRow` nevytváří prázdný nadpis ani prázdné místo pro metadata. Jeho
akce tvoří jednu skupinu `page-actions`; mezery a zalamování neřeš zvlášť
u jednotlivých tlačítek. Prázdné skupiny metadat a akcí nezabírají místo.
Vedlejší čtecí detail, například konkrétní odpověď na formulář, otevři ve
společném `Dialog` místo přidání obsahu za dlouhý seznam. Zachovej kontext
záznamu, jedno zavření a návrat fokusu na ovladač, který detail otevřel.
Popisky a popisy voleb se zalamují také u dlouhých slov; ovládací prvek se
smí zúžit v rámci dostupného sloupce. `NavigationButton` zachovává minimální
dotykovou plochu i ve variantě `default`, bez ohledu na hustotu navigace.
V historii zpráv lze použít `AttachmentButton iconOnly` s popisem zdrojové
zprávy; kompaktní ovladač zachovává stejný dialog, oprávnění a ochranu při
nahrávání jako textová varianta. Přílohy nerozbaluj do posuvné historie tak,
aby při práci se souborem měnily polohu čtených zpráv.

Tento dokument je normativní příručka pro uživatelské rozhraní bod. Určuje
vizuální jazyk, skladbu obrazovek a chování společných komponent. Platí pro
každou novou nebo upravovanou část webu.

## Základní principy

1. **Jedna úroveň pro jednu odpovědnost.** Shell patří aplikaci, navigace
   agendě, nadpis a popis konkrétní obrazovce, sekce souvisejícím úlohám a
   panely jednotlivým obsahovým celkům.
2. **Obsah vede vizuální hierarchii.** Nadpis pojmenovává úkol. Popis vysvětluje
   jeho rozsah nebo důsledek. Pole a akce patří do stejného kontextu.
3. **Primitiva mají jednoho vlastníka.** Barvu, rámeček, radius, fokus, chybu a
   velikost ovládání definuje společná vrstva, ne každá agenda zvlášť.
4. **Stav není jen barva.** Výběr, chyba, úspěch a varování jsou rozpoznatelné
   textem, tvarem nebo sémantikou i bez vnímání barvy.
5. **Rozhraní je ovladatelné klávesnicí, dotykem i asistivní technologií.**
   Úzká obrazovka ani zvětšený text nesmějí skrýt obsah nebo potřebnou akci.

Složitost odkrývej postupně podle úkolu. Hlavní cesta má minimum voleb,
ale zjednodušení nesmí odstraňovat podporovaná nastavení, vazby nebo pracovní
postupy. Méně časté možnosti zůstávají dostupné u obsahu, který mění.

## Mapa dokumentace

- **Tato příručka** stanoví cílové chování a vzory.
- [Architektura](architecture.md#frontend) určuje hranice kódu a vlastníky komponent.

## Značka a produktová paleta

**Nová generace školních systémů.** Navrženo pro lepší školu. Od studentů, pro
studenty. **#myslimenabudoucnost**

Název produktu píšeme `bod` malými písmeny.

| Značková role | Barva | Použití |
| --- | --- | --- |
| Lime | `#B9FF08` | Značka, hlavní akce, nejdůležitější aktivní stav |
| Ink | `#1A2400` | Značkový text a tmavé komunikační plochy |
| Paper | `#F8FFE5` | Světlé komunikační plochy |
| White | `#FFFFFF` | Neutrální plocha |
| Link | `#496600` | Čitelný akcent na světlém pozadí |

Produktové neutrály, stavové role a uživatelské akcenty jsou definované v
[`tokens.css`](../../../packages/core-web/src/ui/styles/tokens.css). Výběr akcentu uživatele
mění aktivní prvky aplikace, ne veřejnou značku. Nepoužívej základní lime jako
text na světlém pozadí; pro textový odkaz a fokus použij kontrastní token.

**Písmo:** Plus Jakarta Sans. Licencované soubory jsou v
[`apps/web/public/fonts`](../../../apps/web/public/fonts/). Volba systémového písma a
velikosti textu musí zůstat funkční. Logo zachovává poměr stran zdrojového
loga: [`logo-black.svg`](../../../apps/web/public/brand/logo-black.svg) pro světlý motiv
a [`logo-white.svg`](../../../apps/web/public/brand/logo-white.svg) pro tmavý motiv; jeho minimální šířka v UI je
40 px pro samostatné logo a ochranná zóna čtvrtina jeho výšky.
Zdrojové SVG přebírej jako celek. Neskládej značku z jednotlivých částí,
neupravuj ručně její písmena a neměň jejich geometrii. Pro vložené logo
zadávej jen výšku; šířku nech dopočítat z vlastního poměru stran SVG.
Vložený název značky v běžném textu nebo popisku tlačítka se měří v `em` a
spodní hranou leží na účaří okolního textu (`vertical-align: baseline`).
Popisek s vloženým logem drž v jednom textovém bloku; flexový obal tlačítka
zarovnává celý popisek vůči ikoně, nikoli jednotlivá slova. Vložené logo
přebírá přesně `currentColor` okolního textu přes výplň vloženého SVG,
včetně tlumeného textu a tlačítek v obou motivech. Má okraj 0,2 em po obou
stranách navíc k běžné mezeře. Krátký nadpis se značkou nech při běžné
velikosti textu na jednom řádku bez vynuceného zlomu; při zvětšení se může
přizpůsobit šířce. Logo a slogan v zápatí sdílejí účaří. Ikony externích služeb v hlavičce
používají neutrální barvu jako sousední navigace, nikoli značkový akcent.
Pozadí přihlášení používá odvozenou dlaždici `login-tile.svg` se stejnou kresbou
jako zdrojové logo. Při změně značky aktualizuj také tuto dlaždici.
Favicon má společný SVG zdroj, PNG variantu, ICO a ikonu pro přidání na plochu.
Adresy ikon obsahují hash SVG, aby změna zdroje obnovila cache prohlížeče;
při změně SVG obnov i rastrové exporty. Dokumentace sdílí veřejné soubory aplikace,
web je přebírá přes `brand:sync`.

### Společná identita webu, dokumentace a aplikace

Všechny tři povrchy používají stejné logo, písmo a značkové tokeny. Dokumentace
importuje tokeny přímo; veřejný web přebírá jejich kopii a společné styly tlačítek
příkazem `npm run brand:sync -- ../bod` ze svého repozitáře. Generované kopie
neupravuj ručně.

Nadpis stránky používá roli `--bod-type-page`, nadpis sekce
`--bod-type-section` a záporný proklad `--bod-tracking-heading`. Velké nadpisy
veřejného webu a úvodní stránky dokumentace používají
`--bod-tracking-display`. Marketingový nadpis může být výraznější; pracovní
obrazovka zachovává kompaktní a čitelnou hierarchii.

Pracovní podklady, text a rámečky používají achromatické neutrály. Lime označuje
hlavní akci, výběr a fokus; stavové barvy označují skutečný stav. Barva značky
je přesně `#B9FF08`, nikoli přibližný převod do jiného barevného prostoru.

| Role | Světlý motiv | Tmavý motiv |
| --- | --- | --- |
| Pozadí pracovní plochy | `#F4F4F4` | `#121212` |
| Panel, dialog a nabídka | `#FFFFFF` | `#1C1C1C` |
| Pole | `#FAFAFA` | `#202020` |
| Vedlejší akce | `#F0F0F0` | `#484848` |
| Hlavní text | `#202020` | `#F5F5F5` |
| Vedlejší text | `#5C5C5C` | `#B3B3B3` |
| Obrys obsahové plochy | `#D8D8D8` | `#3A3A3A` |
| Obrys pole | `#888888` | `#808080` |
| Hlavní akce | `#B9FF08` | `#B9FF08` |
| Text na hlavní akci | `#1A2400` | `#1A2400` |
| 3D základna akcí | Kontrast kalibrovaný podle tmavé varianty | Výchozí tónovaná hrana |
| Čitelný akcent v textu | `#496600` | `#B9FF08` |
| Destruktivní plná akce | `#C83232` | `#C83232` |

Panely odděluje povrch a jemný úplný obrys, bez dekorativního stínu. Dialog navíc
ztlumí okolí; pouze ve světlém motivu používá `--shadow-overlay`. Pole mají
kontrastnější obrys než obsahové plochy. Aktivní navigace, seznam voleb a
vybraná položka dropdownu sdílejí `--selection-background`, `--selection-text`
a `--selection-border`. Barvy se neodvozují znovu v každé komponentě.

Stavová červená, zelená, jantarová a modrá mají samostatné čitelné textové
hodnoty pro oba motivy. Úspěch nepoužívá podpisovou lime. Typy metadat mohou
používat barvy `Badge kind`; nejde o další akcent stránky. Uživatelský akcent
mění akce a výběr, nikoli neutrály a význam stavů.

Uživatelský výběr obsahuje osm stálých identifikátorů: lime, azurová,
fialová, růžová, oranžová, mátová, žlutá a neutrální. Lime zachovává přesnou
barvu značky. Ostatní odstíny používají sytější barevné plochy se souvisejícím
tmavým textem; neutrální je achromatická šedá bez modrého nádechu. Při úpravě
odstínu ověř také jeho čitelnou textovou roli, aktivní volbu a primární 3D akci
v obou motivech. Samotný vzhled vzorníku nestačí.

Používej stávající role `--radius-control` a `--radius-panel`.
Výchozí volba zaoblení je výrazná (`soft`, základ 16 px), odpovídající
dřívější nejvýraznější variantě. Menší volba (`subtle`) nemá zaoblení polí,
tlačítek, panelů ani overlay. Větší volba (`round`) používá plně kulaté
ovládací prvky; velké obsahové plochy mají základ 24 px, aby zůstaly čitelné
a jejich obsah se nevykresloval do oválného rámu. Identifikátory uložených
preferencí zůstávají stejné. Avatary a sémantické kruhové indikátory si
zachovávají vlastní geometrii.
Plné zaoblení ovládání odvozuj od poloviny jeho jednořádkové výšky s ohledem
na hustotu a minimální dotykový rozměr. Nepoužívej nekonečný poloměr pro
víceřádkové volby, tlačítka s popisem ani textová pole: zvětšení jejich obsahu
nesmí vytvořit ovál, jehož okraje zasahují do textu. Jednořádkové ovládání
zůstává kapslí, vyšší plocha zachovává stejný čitelný poloměr.

## Tokeny

[`tokens.css`](../../../packages/core-web/src/ui/styles/tokens.css) je autoritativní
zdroj hodnot pro barvy, typografii, mezery, hustotu, geometrii, rozložení a
pohyb. Komponenty používají sémantické aliasy jako `--theme-surface-100`,
`--color-text-primary`, `--color-border`, `--radius-panel` a `--section-gap`.

| Kategorie | Základní škála | Pravidlo použití |
| --- | --- | --- |
| Mezery | 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 px | Vol token; vytvářej pravidelný rytmus |
| Hustota | kompaktní 40 px, standardní 44 px, prostorná 48 px | Hustota mění výšku běžného ovládání a rozestupy společně |
| Rozvržení | sidebar 232 px, sbalený 76 px, obsah 1440/1120 px | Používej aliasy a breakpointy, ne kopie šířek v modulech |
| Tvar | bez zaoblení, výrazné (výchozí), plné | Pole, tlačítka, panely a overlay odvozují poloměr od uživatelské volby |
| Typografie | stránka, sekce, tělo, ovládání, drobný text | Používej role a `rem`; respektuj zvětšení textu |
| Pohyb | rychlý 140 ms, plocha 220 ms | Preferuj přechody stavů; respektuj omezení pohybu |

Nepřidávej stejnou hodnotu pod druhým názvem. Nový token potřebuje opakované,
pojmenovatelné použití nebo sémantickou roli. Nevkládej náhodné hex/OKLCH barvy,
pevné radiusy ani barevné rámečky do modulového CSS, pokud jejich význam už
pokrývá token.

## Skladba stránky

Každá stránka dodržuje tuto hierarchii; volitelný obsah se vynechá, ale pořadí
zůstává stejné:

```text
Aplikace
├── postranní navigace: globální agendy a účet
└── pracovní plocha
    ├── horní lišta: podstránky aktuální agendy a globální akce aplikace
    └── obsah stránky
        ├── jeden hlavní nadpis h1 (v kartě nebo přístupný název)
        └── obsahové karty
            ├── společná hlavička PanelHeader s nadpisem a popisem
            ├── související filtry, formulář, seznam nebo vizualizace
            └── akce, které mění právě tento obsah
```

### Sekce a karty

Nastavení účtu neopakuje název aktivní záložky v samostatné prázdné kartě.
`AccountPage` ponechává hlavní h1 přístupný čtečkám a název v titulku okna;
viditelné nadpisy patří přímo k obsahovým sekcím. Samostatnou kartu nevytvářej
jen kvůli nadpisu. `ModuleLayout showTitle` používej pro samostatnou úvodní
hlavičku pouze tehdy, když přináší potřebný kontext.
Text, popisy a filtry stránky nikdy neleží volně mimo obsahové karty.
Horní lišta obsahuje navigační záložky a případné globální akce shellu.
Datum, časový rozsah, výběr skupiny, přepínač den/týden a akce agendy patří
přímo do karty, kterou ovlivňují. `PanelToolbar` zůstává v místě použití;
nepřesouvá obsah portálem do horní lišty.
Pracovní vizualizace mohou ponechat hlavní nadpis přístupný bez viditelného
opakování názvu, pokud už jejich nástroje jednoznačně určují kontext.

`Section` je výchozí karta nastavení nebo tematicky samostatného obsahu. Hlavička
je vždy stejná: nadpis vlevo, popis pod ním; vlastní obsah je vpravo na široké
obrazovce a pod hlavičkou na úzké. `Section` používá `Panel` jako jediný zdroj
povrchu, paddingu a radiusu. Nadpis a popis vykresluje stejný `PanelHeader`
jako ostatní karty. Liší se pouze rozložením hlavičky vůči obsahu, nikoli
velikostí, váhou či odsazením typografie. `PageHeader` používá tutéž hlavičku
s úrovní h1; hierarchie nadpisů nemění jejich vizuální styl.

`ContentColumns` skládá samostatné obsahové karty různé výšky do nejvýše dvou
nezávislých svislých sloupců. Další karta navazuje bez mezery odvozené od výšky
sousední karty. Při nedostatku šířky přejde na jeden sloupec; minimální šířku
určuje `--bod-layout-column-min`. Pořadí čtení a fokusu postupuje shora dolů
v prvním sloupci a pak ve druhém. Jeden obsahový celek se mezi sloupce nedělí.
Karty v tomto toku mají samostatný nedělitelný obal zarovnaný k horní hraně.
Vnitřní flexové rozložení karty zůstává zachované; nezařizuj zarovnání změnou
jejího `display`, záporným odsazením ani posouváním prvního prvku druhého sloupce.
Stejné rozložení pro seznamy nabízí `AsyncList layout="columns"`, včetně
načítacích zástupců. Nepiš další lokální kopii CSS sloupců nebo karetního gridu.
Používá se pro dashboard, pravidla, úvazky a seznam oprávnění. Formulářová pole,
tabulky, vzájemně porovnávané volby a doménová plátna zachovávají smysluplné
řádkové zarovnání; nepřevádějí se plošně na nezávislé sloupce.

`Panel` je obecný povrch bez předurčené dvousloupcové hlavičky. Použij jej pro
pracovní plochu, vizualizaci, seznam, záznam, skupinu voleb nebo vnořený obsah.
`PanelHeader` patří dovnitř panelu. Pro vnořený řádek v kartě nepoužívej další
plný panel bez důvodu: hierarchie povrchů musí zůstat čitelná.

Filtry, související seznam a jeho akce tvoří jeden obsahový celek uvnitř
společného panelu. Načítání, prázdný výběr a chyba zůstávají ve stejném panelu;
přechod mezi stavy nemění rámování stránky. Samostatnou kartu přidej pro
samostatný úkol, ne pro každý stav seznamu. Výběrové akce patří k seznamu,
ne do oddělené plovoucí karty.

Seznamy běžných záznamů používají `RecordRow` a `ui-plain-list`: nadpis,
skupina metadat a související akce mají společnou typografii a odsazení.
Doménový řádek s výběrem může mít vlastní rozložení, ale jeho skeleton musí
sdílet stejný rám řádku a zůstat v kartě, která bude obsahovat načtená data.


Tlačítka a ovládání patří dovnitř karty, kterou ovlivňují. Hlavička aplikace
není univerzální místo pro akce stránky. Výjimkou jsou akce shellu, navigační
ovládání nebo nástroje vlastní pracovní ploše (například zoom plánku). Každá
výjimka musí mít zřejmý kontext a popisek.

### Rozložení podle typu stránky

| Typ stránky | Doporučené uspořádání |
| --- | --- |
| Osobní nastavení | Svislý seznam sekcí `Section`; formuláře a přepínače v pravém sloupci |
| Správa přístupů | Navigace mezi oblastmi, pak pojmenované panely s filtrem, seznamem a kontextovými akcemi |
| Školní evidence | Výběr školního roku a podstránky nad obsahem; každá evidence má jasný seznam, prázdný stav a akce |
| Třídnice | Pracovní seznam nebo tabulka odpovídající úloze; datum a stav zarovnat a zachovat kontext hodiny |
| Rozvrh a plánování | Pracovní plocha s vlastními nástroji, kontrolními panely a zřetelným stavem rozpracování |
| Prostory | Prostorová vizualizace jako hlavní obsah; podrobnosti a editace v souvisejících panelech |
| Přehled | Úkoly a dnešní informace před odkazy; sekundární souhrny lze sbalit |
| Přihlášení | Samostatný vstupní tok, ale stejná typografie, validace, fokus a sémantické tokeny |

Karta není automaticky správné zobrazení každého datového problému. Pro plán,
kalendář, prostorovou mapu nebo třídní seznam zachovej tvar, který pomáhá dané
práci; společné mají být rámování, typografie, mezery, ovládání a stavy.

### Ovládání s popisem a načítání seznamu

`ChoiceGroup layout="cards"` používá pro delší porovnávané možnosti vlastní
sdílené rozložení. Popis zadávej přes `description`; jádro propojuje nápovědu
s ovladačem pro čtečky a zachovává nativní ovládání rádii. Nevytvářej lokální
kopii karet voleb pomocí module CSS. Příkaz, který rovnou otevře další postup,
používá `Button description`, nikoli rádio. Oba prvky sdílejí `ControlCopy`
pro typografii popisku a popisu. Běžné varianty a stavy tlačítka se nemění.
Při skládání tlačítek v `ContentColumns` určuje mezery obsahové rozložení;
3D hrana tlačítka nesmí mezery mezi volbami přepsat.

Výchozí řádkový `LoadingState` používá `RecordRow pending`. Konkrétní seznam
má přednostně `AsyncList` a `DataRow`, aby načítání, chyba i prázdný výsledek
zůstaly ve stejné kartě. Zvonění je takový seznam: jeden panel dne, jednotlivé
hodiny jsou řádky s časem, délkou a přestávkou, nikoli další vnořené karty.
Nadpis samostatné sekce dialogu používá `PanelHeader` nebo `DetailSection`,
ne lokální fonty a mezery.
`Dialog` a `Popover` poskytují sdílený kontext povrchu panelu. Nadpis, chyba
a prázdný stav proto nevytvářejí další kartu uvnitř overlay. Výslovný `Panel`
použij pouze pro samostatnou související úlohu, ne jako obal stavu načítání.

### Stabilita rozložení při přepínání

`ResourceWorkspace` vykresluje podkategorie před `beforeResource` a vlastním
obsahem. Podmíněný filtr nebo výběr období nesmí posouvat navigaci. Poskytovatel
školního roku obaluje pouze závislý obsah, nikoli navigační rám. Jeho placeholder
a chyba zůstávají pod záložkami; před získáním kontextu roku se skutečný obsah
nemountuje. Globální číselníky kvůli školnímu roku nečekají.

Načítací i hotová obrazovka modulu používají stejný zdroj navigačních položek,
oprávnění a vybraného cíle. Rozvrh je sdílí přes `useTimetableNavigation`.
Výška a pozice navigace nesmějí záviset na dokončení načítání. Hlavní scrollovací
oblast a obsah dialogů používají `scrollbar-gutter: stable`, aby objevení svislého
scrollbaru neposouvalo ovládání do stran. Nevytvářej prázdné náhradní řádky
nebo odhadované výšky filtrů, které na konkrétní obrazovku nepatří.

### Správa přístupů

Účty, role a záznamy změn používají jednu navigaci. Osobní nastavení je
samostatný návrat, nikoli další vnořená sada záložek. Každý seznam sdružuje
nadpis, hledání, filtry, řádky a stránkování v jednom `Panel`.

Účet a role používají `RecordRow` a `RowActions`. Úprava profilu je oddělená
od přiřazení rolí, resetu hesla a deaktivace. Výběr rolí je místní návrh
s výslovným uložením a ochranou rozpracovaných změn. Reset hesla, deaktivace
a odstranění mají potvrzení popisující výsledek; vratná deaktivace používá
varovný stav, odstranění nebezpečný stav.

Výběr oprávnění nabízí hledání, oblast systému a filtr přiřazených položek.
Filtrování nemění výběr ani pořadí při zaškrtnutí. Rozšíření agend poskytuje
názvy jejich oblastí, jádro nezná konkrétní školní moduly. Audit otevírá
podrobnosti v jednotném dialogu, jeho řádek nerozbaluje celou tabulku změn.

## Komponenty a vlastnictví

| Potřeba | Vlastník | Odpovědnost |
| --- | --- | --- |
| Stránka a obsah modulu | `Page`, `ModuleLayout`, `PageHeader` | Šířka obsahu, horní navigace a hierarchie stránky |
| Seskupení souvisejícího obsahu | `Section`, `Panel`, `PanelHeader`, `ContentColumns`, `ui-stack` | Povrch, nadpis a rozložení karet |
| Akce | `Button`, `ButtonLink`, `FormActions` | Typ, velikost, fokus, zakázaný a čekající stav |
| Formulář | `Field`, `Input`, `Textarea`, `Select`, `Checkbox`, `SwitchField` | Popisek, nápověda, chyba, fokus a ovládání |
| Konečná sada voleb | `ChoiceGroup` | Nativní rádia, výběr klávesnicí a stejný vizuální stav |
| Uložení | `SaveStatus`, `FormActions` | Neuloženo, ukládá se, uloženo a chyba |
| Dialog a potvrzení | `Dialog`, `RecordDialog`, `ConfirmProvider` | Fokus, zavření, potvrzení a návrat fokusu |
| Prázdný či chybový výsledek | `EmptyState`, `ErrorState` | Vysvětlení stavu a konkrétní další krok |
| Obecné evidence | `core/records` | Formuláře a katalog dodaný zapojenými agendami |
| Školní workflow | Příslušná agenda v `modules` | Doménový postup, data a oprávnění |

`ErrorState` používá stejný `PanelHeader` a typografii jako obsahové karty.
Samostatná chyba dostane jeden neutrální panel, uvnitř existujícího panelu
další kartu nevytváří. Chybu označuje červená ikona; celý text ani povrch
neobarvuj červeně. Akce obnovení zůstává u vysvětlení, na úzké ploše se
zalomí pod něj. Samostatná hlavní akce používá primární `Button`, opakování
uvnitř jiné úlohy sekundární. Shell neopakuje nadpis chyby mimo kartu.

Před vytvořením komponenty vyhledej existující řešení v `core/ui` nebo
u vlastníka příslušné agendy. Obecné primitivum nesmí znát školní agendu, roli uživatele ani
API. Modulové CSS odpovídá za lokální grid a doménovou vizualizaci; nedefinuje
nový vzhled tlačítka, pole, výběru, karty, fokusu nebo validace.

### Volba ovládacího prvku

Účel určuje komponentu; priorita a barva se řeší až uvnitř tohoto vzoru.

| Účel | Komponenta | Vzhled a chování |
| --- | --- | --- |
| Provedení úkolu: vytvořit, uložit, odeslat, odstranit, obnovit výchozí nastavení | `Button` | 3D stisk; hlavní krok `primary`, ostatní `secondary` |
| Vstup do úkolu z přehledu nebo prázdného stavu | `ButtonLink` | 3D CTA; zachovává sémantiku odkazu |
| Výběr jedné hodnoty nebo záznamu | `ChoiceGroup`, pro dlouhý seznam `Select` | Plochá volba s trvalým označením; nativní rádio a ovládání šipkami |
| Výběr manipulovatelného prvku plátna | `SelectionButton` | Plochý stisknutý stav; zachovává přetahování a klávesnicový fokus, sdílí vzhled s `ChoiceGroup` |
| Nezávislý filtr nebo výběr více položek | `Checkbox` | Zaškrtnutý stav, například víkend nebo jen vybraní žáci |
| Okamžité zapnutí preference | `Switch` / `SwitchField` | Stabilní přepínač; například omezení animací |
| Přechod mezi sekcemi | `NavLink`, `ViewSwitcher`, textový odkaz | Plochá navigace, aktivní položka zachovává rozměry |
| Stránkování, posun dne, zoom plátna, úchyty, zavření oznámení a ovládání shellu | `NavigationButton` | Plochý ovladač; `icon` pro samotnou ikonu, `default` pro text |

Nastavení vzhledu používá ploché volby pro motiv, barvu, hustotu, šířku,
písmo a rohy; přepínače pro samostatné preference. Obnovení výchozího nastavení
je příkaz, proto má vedlejší 3D tlačítko s varovným tónem. Aktivní role, hodina
v deníku a úvazek v zásobníku jsou výběr kontextu, proto používají `ChoiceGroup`.
Ikona a krátký popisek tvoří společně vycentrovanou skupinu se stálou mezerou;
text se neroztahuje mezi ikonu a okraj. Plnou šířku využívá pouze bohatý obsah
předaný přes `content`; svislý seznam používá `layout="list"`.
Výběr akcentové barvy používá `layout="grid"`: nejvýše čtyři stejně široké
sloupce, které se podle dostupného místa a velikosti textu zredukují.
Poslední položka zachovává šířku buňky a neroztahuje se přes zbylý řádek.
`SelectionButton` patří pouze jednotlivým manipulovatelným prvkům plátna,
například přetahované učebně. Pro běžnou množinu hodnot použij rádio nebo
checkbox. Plátno si může kreslit doménovou vizualizaci, ale nesmí přebarvovat
společný vybraný stav ani přidávat vlastní 3D konstrukci.

V jedné současně dostupné skupině akcí je nejvýše jeden `primary`. V seznamu
záznamů mají detail, úprava a odstranění prioritu `secondary`; vytvoření patří
do hlavičky a může být `primary`. V potvrzovacím dialogu je potvrzení `primary`
a zrušení `secondary`. Barva vyjadřuje význam, nikoli prioritu: červené
odstranění v řádku nemusí soupeřit s hlavní akcí stránky. Běžné uložení zůstává
značkové, schválení a podpis používají `success`, riziková změna `warning`,
detail `info`, odstranění a zamítnutí `danger`.

### Akce

`Button` provádí akci, `ButtonLink` naviguje na jinou stránku se stejným
vzhledem ovládání. Oba používají společné styly `ui-button`; modul nevytváří
vlastní tlačítkové odkazy.

Styly obou komponent vlastní `packages/core-web/src/ui/styles/buttons.css`.
Popisky všech velikostí používají jednotný token `--bod-type-control`.
`size` mění pouze geometrii a odsazení, nikdy velikost písma; stejný popisek
se při přechodu mezi kompaktní a hlavní akcí nezmenšuje ani nezvětšuje.
Dokumentace je importuje přímo a veřejný web přebírá stejný soubor přes
`brand:sync`. `variant` má pouze dvě hodnoty:

| Varianta | Použití |
| --- | --- |
| `primary` | Hlavní akce, akcentová plocha a 3D hrana |
| `secondary` | Vedlejší akce, neutrální nebo jemně tónovaná plocha a stejná 3D hrana |

Význam akce určuje `tone`: `danger` pro odstranění, zamítnutí a zahození změn,
`warning` pro rizikovou změnu jako reset hesla, `success` pro schválení,
podpis a aktivaci, `info` pro otevření detailu. Běžné uložení zachovává značkový
akcent. `primary` používá plnou barevnou plochu; `secondary` jemně tónovanou
plochu a barevný text. Toto rozlišení platí jednotně pro všechny stavové tóny.
Vedlejší plocha míchá 12 % čitelné stavové barvy s neutrálním povrchem.
Její 3D základna míchá tuto plochu se stejnou čitelnou stavovou barvou,
aby například červená akce měla červenou základnu v obou motivech.
Poměry `--action-*-edge-mix` vlastní společné tokeny; světlé varianty jsou
kalibrované podle kontrastu tmavých protějšků. Stejné procento přimíchání
černé na světlé a tmavé ploše nedává stejný kontrast.
Při změně palety porovnej po ustálení motivu všechny primární, vedlejší,
stavové i nedostupné akce. Měří se relativní jas skutečně vykreslené plochy
a základny; cílem je shoda odpovídajících variant mezi motivy, nikoli stejný
kontrast všech různých priorit. Pod základnou není další rozmazaný šedý stín.
Nedostupná akce má neutrální plochu i základnu.
Obě priority zachovávají stejnou 3D konstrukci a pohyb. Popisek vysvětluje akci.
Nejde o další geometrii tlačítka. Stisknutí, trvalý výběr, načítání a nedostupnost jsou stavy,
nikoli další varianty. `isPressed`/`aria-pressed` drží tlačítko zamáčknuté,
`isLoading` ho zamáčkne, zobrazí indikátor a blokuje opakované odeslání.
`disabled` má ztlumenou neutrální plochu, nižší hranu a čitelný text.
Změna stavu zachovává místo tlačítka v rozložení a viditelný fokus.

Klikací oblast a spodní základna zůstávají na místě; pohybuje se horní plocha
společně s obsahem. Hloubku a hover určují `--bod-action-depth` a
`--bod-action-lift`. Oba rozměry jsou v `em`, takže malá, běžná a velká akce
mají hloubku úměrnou vlastnímu písmu. Stejně se škáluje jemný stín, vnitřní
padding, mezera a ikona. Globální velikosti písma a prostorové rozložení jsou
v `rem`; dotykový cíl neklesá pod 44 CSS px a tenké obrysy zůstávají v px.
Při nedostatku místa se `SwitchField` zalomí a ponechá textu celou šířku;
přepínač se přesune pod popisek.
Relativní délky registruje CSS `@property`, aby prohlížeč pro animaci poskytl
vypočtenou délku v px. Pružina pracuje s poměrem stisku k hloubce, proto
zůstává zamáčknutý stav správný i po změně velikosti písma.
`bindButtonInteractions` doplňuje stejnou tlumenou pružinu
pro myš i klávesnici, zachovává rychlost při změně směru a omezuje stisk pevným
dorazem. Bez skriptu fungují základní CSS stavy. Omezený pohyb vypíná pružení.
Tlačítka přebírají značkový akcent, neutrální povrchy a stavové barvy
z `tokens.css`. Primární, vedlejší a destruktivní akce sdílejí jednu 3D
konstrukci v `buttons.css`; veřejné weby používají stejný soubor stylů.
Text 3D tlačítek se nepodtrhává ani při hoveru, včetně `ButtonLink`.
Globální hover styl textových odkazů musí vyloučit `.ui-button`.
Tlačítka nemají dekorativní obrys na přední ploše ani základně. Viditelný
obrys se používá pouze při ovládání klávesnicí jako indikátor fokusu.
Obepíná celý tvar včetně spodní základny, kterou nesmí překrýt; při stisku
zůstává na místě a horní plocha se pohybuje uvnitř.
Všechny varianty odvozují základnu stejným poměrem z vlastní plochy
(`color-mix` v OKLCH se 70 % barvy plochy a černou). Neutrální ani červená
vedlejší varianta nepoužívají jiný typ základny. Ve tmavém režimu má vedlejší
akce světlejší plochu než karta, aby byl čitelný celý tvar. Rozostřený stín
se v dark motivu nepoužívá; světlý motiv zachovává jemný stín základny.

Červený tón patří odhlášení, ukončení relací, odstranění a zamítnutí.
`CancelButton` vlastní společný vzhled a popisek zrušení: bez změn je neutrální,
s `dirty` je červený a nabízí zahození změn. `FormActions` jej používá pro
`onCancel`; samostatné editory používají stejný ovladač. Stav `dirty` se odvozuje
z rozdílu hodnot proti výchozímu nebo naposledy uloženému stavu, ne z návštěvy
kroku nebo samotného otevření dialogu. Návrat mezi kroky, který hodnoty zachová,
zůstává neutrální. Oranžová nikdy neoznačuje zahození rozepsaného formuláře.

`FormActions dirty` zbarví akci zahození změn červeně a výchozí popisek změní
na „Zahodit změny“. Ukládací akce zachovává běžný akcent. Potvrzení zahození
používá `destructive: true`. Běžné formuláře sdílejí `useDiscardChanges`: stejný
callback obslouží zrušení tlačítkem i Escape, během ukládání nic nezahodí
a odmítnutí potvrzení ponechá hodnoty beze změny. Potvrzené zahození resetuje
rozpracovaný formulář; již uložené části vícekrokové operace nemaže.
Samostatná věta o neuloženém stavu se nevypisuje;
`SaveStatus` ukazuje průběh, chybu a úspěch uložení. Hlavní destruktivní akce
má plnou červenou plochu a bílý text. Vedlejší má jemně červenou plochu
a červený text; základna se vždy odvozuje ze skutečné barvy plochy.
Běžná navigace a zrušení bez neuložených změn zůstávají neutrální.

Obecné workflow deklaruje význam přes `WorkflowDefinition.tone`. Stejný tón
přebírá spouštěcí akce i odeslání v `RecordForm`; pokud závisí na rozhodnutí,
funkce ho odvodí z aktuálních hodnot formuláře. Například schválení omluvenky
je zelené a zamítnutí červené. Editory používají `FormActions dirty`, aby
zahození změn zachovalo stejné chování i popisek. Během zápisu jsou související
konkurenční akce nedostupné a právě prováděná akce zobrazuje průběh.

Navigace používá `NavLink` nebo obyčejný textový odkaz. `NavigationButton`
slouží pro otevření, zavření a sbalení navigace, stránkování, posun data
a globální ovládání; sdílí plochý vzhled a nejméně 44px cíl. Konečné množiny voleb používají
`ChoiceGroup`. Nepřidávej pro ně další tlačítkové varianty `ghost`, `outline`
nebo `link`.

Textové ovladače stránkování se při nedostatku místa přesunou na další řádek;
zvětšení textu nesmí oříznout jejich popisky. Aktivní krok průvodce zachovává
hlavní barvu textu; akcent vyjadřuje číslo, podklad a obrys kroku.

- Jedna primární akce na samostatný formulář nebo jasně ohraničený workflow.
- U formuláře následuje primární akce po polích; vedle ní je jen nutná sekundární
  akce, například zrušení.
- Destruktivní akce jsou vizuálně a jazykově rozpoznatelné a pojmenují dopad.
  Potvrzení se požaduje, pokud je akce nevratná nebo má široký rozsah.
- Akce nad řádkem záznamu patří k tomuto řádku; hromadná akce se objeví až po
  výběru a vysvětlí rozsah.
- Ikonové tlačítko má přístupný název a tooltip, kde název není v okolním textu
  viditelný.

## Formuláře a validace

1. Každé pole má viditelný popisek. Placeholder popisek nenahrazuje.
2. Nápověda a chyba jsou propojené s polem přes `aria-describedby`.
3. Chybný stav používá společnou třídu/styl, text s opravou a sémantický atribut
   `aria-invalid`; červený obrys bez sdělení chyby nestačí.
4. Chyby API zůstávají u příslušného formuláře a zachovají zadané hodnoty.
5. Skupina polí má `fieldset` a `legend`, pokud sdílí jeden význam.
6. Formát, meze a pořadí jsou ověřené na klientovi i serveru. Klientská kontrola
   nikdy nenahrazuje validaci API.
7. Datum a období používají skutečná data a školní rok; nezařazuj konec období
   před začátek ani neodvozuj pořadí z textového popisku.
8. Po odeslání je jasný stav čekání, úspěchu nebo chyby; opakovaný submit není
   možný, dokud běží původní operace.

`RecordForm` a `RecordDialog` přijímají `advancedFields`: seznam méně častých
nepovinných polí. Ta se otevírají společným `DisclosureSummary`. Povinné pole
zůstává vždy viditelné. U vlastní hodnoty zavřený ovladač uvádí „vlastní
nastavení“. Skrytí nemění hodnoty ani odesílaný obsah a neukládá data. Číselníky
skrytých polí se načtou až po otevření. Pole i po zobrazení používají stejné
komponenty a validaci jako základní část formuláře.

Nastavení varianty rozvrhu používá stejný formulář při vytvoření i úpravě.
Název, zvonění a platnost jsou základní údaje, model přesunů patří do doplňujících
možností. Nastavení lze otevřít také přímo z neúspěšné publikační kontroly.
Publikační kontrola používá volitelné `PublicationIssue.reason`, `target` a
`field`. Známý důvod se překládá v katalogu agendy a cíl nabídne odpovídající
opravu platnosti, kalendáře, úvazků, skupin nebo rozmístění. Nezařazený problém
zachová serverovou zprávu; neodvozuj cíl z českého textu a neotevírej libovolné
URL dodané serverem. Samotné zveřejnění stále provede serverovou validaci.

Používej sdílené `Field`, `Input`, `Textarea`, `Select` a `FormActions`.
Pro konečný počet přehledných voleb použij `ChoiceGroup`. Datový katalog používá
`Select`: jedna komponenta core zajišťuje vlastní nabídku nad neostylovanými
primitivy [Base UI](https://base-ui.com/react/components/select). Seznamy nad deset
položek automaticky poskytují vyhledávání přes Combobox; `searchable` dovoluje
vzorec určit explicitně. Vyhledávání pouze filtruje nabídku, nemění uloženou
hodnotu ani nepovoluje vlastní text mimo katalog.
Hledání položky konkrétního výběru patří dovnitř jeho nabídky. Nevytvářej
vedle dropdownu samostatný vyhledávací input ani vlastní filtrovací stav;
použij `Select searchable`. Samostatné hledání ponech pro obsah seznamu či tabulky.

Hodnota se předává přes `value` a mění přes `onValueChange(value)`, nikoli přes
smyšlený DOM event. Deklarativní děti `<option value="…">` definují data nabídky;
nativní systémový dropdown se nevykresluje. `name`, `form` a `required` zachovávají
integraci s formulářem. Ref ukazuje na spouštěcí tlačítko. Popisek, nápověda
a chyba používají stejný `Field` jako ostatní vstupy.

Nabídka sdílí povrch `Panel`, typografii a stavy navigace s nabídkou účtu.
Aktuální hodnota má také značku výběru, nedostupná možnost není volitelná.
Klávesnice podporuje šipky, psaní pro nalezení položky, Enter a Escape.
Dlouhé názvy se v nabídce zalomí; na zavřeném ovládání se zkrátí. Nabídka
zůstává v mezích viewportu a posouvá vlastní seznam. Uvnitř nativního dialogu
se portál připojuje k tomuto dialogu; pevné umístění umožňuje překročit jeho
obsahový scroll. Escape zavře nejprve nabídku a vrátí fokus spouštěči.

## Přístupnost a responzivita

Cílovým standardem je **WCAG 2.2 AA**. Minimální kontrolní základ:

- běžný text má kontrast alespoň 4,5:1; velký text alespoň 3:1; hranice a
  grafické stavy potřebné k pochopení ovládání alespoň 3:1 vůči sousední barvě,
- všechny funkce jsou ovladatelné klávesnicí, pořadí fokusu odpovídá čtení,
  fokus je viditelný a není skrytý sticky lištou nebo dialogem,
- stav, instrukce a chyby mají programatický název a nejsou vyjádřeny pouze
  barvou nebo tvarem,
- obsah se při zvětšení a při šířce 320 CSS px přeuspořádá bez horizontálního
  scrollu stránky; dvourozměrná tabulka nebo plán může scrollovat ve vlastním
  pojmenovaném regionu,
- cíle ukazatele splňují WCAG 2.2 2.5.8 (24 × 24 CSS px nebo jeho výjimku).
  Produktový cíl pro běžné ovládání je vyšší: nejméně 44 × 44 px na dotykových
  obrazovkách,
- animace respektují `prefers-reduced-motion` i uživatelskou volbu; obsah
  nebliká a nepohybuje se bez potřeby.

Kontrast ověřuj po aplikaci motivu i uživatelského akcentu, ve světlém i tmavém
režimu, ve výchozím i zvýšeném kontrastu. Stav fokusu kontroluj také na tlačítku,
rádiu, záložce, menu a v dialogu. Používej sémantické HTML; ARIA doplňuje
chybějící význam, nepřepisuje správný nativní prvek.

### Klávesnice v Safari

Společné příkazové a navigační ovladače mají výchozí `tabIndex={0}`. Safari
na macOS je může bez explicitní hodnoty vynechat, pokud uživatel nemá zapnutou
úplnou navigaci klávesnicí. Záměrné `tabIndex={-1}` volajícího respektuj;
nepoužívej kladné hodnoty ani globální přepis klávesy Tab. Stejné pravidlo platí
pro nativní tlačítka plátna a `summary`, které nemají sdílený obal.

`ChoiceGroup` má jeden Tab vstup: vybranou volbu, případně první při prázdném
výběru. Ostatní rádia mají `tabIndex={-1}`, přepínání zůstává na nativních
šipkách a Space. Tab a Shift+Tab skupinu opouštějí podle
[pravidel WAI-ARIA](https://www.w3.org/WAI/ARIA/apg/patterns/radio/).
Skryté vstupy obsluhované viditelným tlačítkem nejsou samostatné zastávky fokusu.
Fokus polí se zobrazuje okamžitě, jeho barva se neanimuje.

Při změně společných ovladačů ověř skutečný průchod pomocí Tab, Shift+Tab,
šipek, Enter, Space a Escape ve WebKitu i Chromiu. Samotné volání `focus()`
neověřuje dosažitelnost klávesnicí; kontroluj také přeskočení zakázaných prvků,
zavřených nabídek a návrat fokusu z dialogů.

## Načítání obsahu

Načítací podoba patří přímo komponentě, která vlastní skutečné rozložení.
Obecný seznam nesmí zastupovat celou stránku, tabulku ani souhrnné počty.
Zachovej názvy, řádky a známé atributy; nahraď pouze hodnoty, na které se čeká.
Knihovna skeletonů sama neodvodí rozložení stránky ani nezrychlí její požadavky.

Host při sestavení předvykreslí anonymní rám pomocí `renderToStaticMarkup`.
Počáteční HTML obsahuje sidebar a mobilní hlavičku se stejnými třídami a tokeny
jako aplikace; nevkládá údaje účtu ani odhadované agendy. CSS se načítá přímo
z HTML a uložený motiv se použije před prvním vykreslením. Nejde o serverové
vykreslování osobních dat. Po spuštění Reactu zůstává jedna instance shellu
přes ověřování relace i načítání katalogu. Preference šířky sidebaru jsou
připravené před prvním renderem. Katalog a relace se načítají souběžně, stejně
jako samostatné frontendové vstupy modulů.

`Skeleton` je adaptér nad [react-loading-skeleton](https://github.com/dvtng/react-loading-skeleton).
Přebírá typografii svého okolí; varianty `text`, `title`, `badge`, `control`
a `block` používají společné tokeny. Komponenta vlastní načítací i hotovou
podobu, takže změna jejího rozložení platí pro oba stavy. Skeleton se zobrazí
hned, bez další fáze s prázdným obsahem. Pohyb respektuje systémové i účtové
omezení animací.

`queryContent` převádí výsledek TanStack Query na `ContentState`: první
načítání, chybu nebo dostupná data s příznakem obnovování. `AsyncContent`
a `AsyncList` řeší oznámení, chybu, opakování a prázdný seznam. Jejich renderer
přijímá `ContentValue<T>`; hodnotu `data` má pouze stav `ready`. Nevytvářej
smyšlené API záznamy ani nevolej datové callbacky při čekání.

```tsx
<AsyncList
  state={queryContent(query, (page) => page.items)}
  onRetry={() => query.refetch()}
  label={t("records.title")}
  empty={<EmptyState title={t("records.empty")} />}
  getKey={(item) => item.id}
  className="ui-plain-list"
>
  {(value) => (
    <DataRow
      value={value}
      title={(item) => item.name}
      fields={[{ key: "status", render: (item) => <ValueText>{item.status}</ValueText> }]}
    />
  )}
</AsyncList>
```

`DataRow` odvozuje placeholdery ze stejných polí jako skutečný řádek.
Složitější obsah, například relace nebo omluvenka, vlastní jeden společný rám
pro obě podoby. Evidence používá `ResourceDefinition`, stejné sloupce a renderer
`ResourceCanvas`; rozvrh stejnou mřížku a denní pohled. Počet placeholderů
nepředstavuje počet záznamů, rozvrhových hodin ani skutečné zvonění.

Při obnovování ponech již dostupná data v UI. Chyba obnovy nabídne opakování
vedle zachovaného obsahu. Stránkování zachovává předchozí stránku pouze v témže
rozsahu dotazu; změna účtu, evidence nebo filtru nesmí ukázat cizí výsledek.
Samotné `isFetching` není důvod k nahrazení obsahu skeletonem.

Každá agenda dodává `ModuleDefinition.loading`, dostupný z lehkého exportu
`./definition` před inicializací jejího vstupu. Používá stejné složení pracovní
plochy a respektuje URL i oprávnění. Před stažením definice host vykreslí pouze
neutrální bootstrapový rám; obsah neznámé agendy nelze odvodit. Známé logo,
ovládání shellu a nadpisy zůstávají skutečné.

`LoadingState` zůstává adaptérem pro obsahové sloty `list`, `detail`, `canvas`
a `inline`; nevydává se za univerzální skeleton obrazovky. Postupná migrace
stávajících doménových nástrojů používá jejich vlastní renderery.

Oznámení načítání leží mimo `aria-busy` oblast, aby je čtečka neodložila.
Vizuální placeholder je `aria-hidden` a `inert`, bez dostupných akcí.
Samostatné použití `Skeleton` potřebuje stav na úrovni své obsahové oblasti;
neoznamuj každou buňku zvlášť. Potvrzení uložení a stav probíhající akce nejsou
skeletony.

## Navigace a pohyb

Globální navigace žije v postranním panelu. Horní lišta pracovního modulu nabízí
jeho podstránky a vlastní pracovní nástroje. Prázdná lišta nezabírá místo.
Na telefonu má shell vlastní stálou hlavičku s názvem aktuální agendy, vstupem
do menu a účtu. Záložky na telefonu a tabletu tvoří jeden posuvný řádek;
aktivní záložka se odhalí při změně sekce i šířky. Rozsáhlá agenda člení evidence do pojmenovaných kategorií přes
`ResourceWorkspace navigationGroups`. Kategorie zůstávají v horní navigaci;
jejich konkrétní podstránky používají společnou `SubNavigation` na začátku
obsahu. Stejnou druhou úroveň používá správa přístupů pro účty, role a audit.
Třídnice používá pro hlavní podstránky stejný `NavList`; podkategorie její
správy poskytuje `ResourceWorkspace navigationPlacement="content"` přes
`SubNavigation`. Pokud hlavní navigaci dodává rodičovská obrazovka, evidence
nesmí registrovat další řadu do horní lišty. Navigace mezi URL jsou odkazy;
`ViewSwitcher` je určený místnímu přepnutí zobrazení, ne náhradě odkazové
navigace. Výběr stavu omluvenky je filtr a zůstává `ChoiceGroup`, nevytváří
další úroveň navigace.

Obě úrovně zachovávají význam na desktopu i telefonu a na úzké ploše se
posouvají pouze uvnitř vlastní řady. Druhá úroveň se nevkládá do hlavní horní
lišty ani se na mobilu neslučuje do seznamu všech evidencí. Seskupení definuje agenda. Každá kategorie deklaruje vlastní stálou ikonu;
nepřebírá ikonu právě vybrané podkategorie. Ikona pojmenovává význam, nikoli
aktuální výběr. V jedné navigační řadě mají odlišné cíle rozlišitelné symboly.
Stejný cíl zachovává stejnou ikonu v horní navigaci i v nabídce účtu;
metadata účtu poskytuje společný `useAccountNavigation`. Globální a
lokální navigace zůstávají vizuálně odlišné. Záložky zachovávají stejnou tloušťku
písma před výběrem i po něm.
Aktivní položka nemění rozměr tak, aby sousední obsah poskočil. Sidebar nabízí
vedle loga rychlé sbalení do pruhu ikon; stejné nastavení je dostupné také ve
vzhledu účtu. Volba se ukládá společně s ostatními preferencemi. Ikony při
přechodu zachovávají vodorovnou pozici a popisky mizí bez zalamování. Profilový
ovladač ve spodní části otevírá nabídku účtu, nastavení motivu a odhlášení.
Používá vzhled navigace bez pružinového stisku. Tablet automaticky využívá pruh
ikon bez přepsání desktopové preference. Telefon má menu přes celou šířku,
s úplnými popisky a přímým vstupem do účtu bez vnořené nabídky. Menu má jednu
posuvnou oblast; zavření zůstává dosažitelné i na krátkém displeji. Všechny
režimy respektují bezpečné okraje displeje. Menu přijíždí zleva, při zavírání
ponechá obsah i modalitu až do dokončení animace a pak vrátí fokus spouštěči.
Pohyb respektuje systémové i uživatelské omezení animací. Časy načtené z CSS
tokenů se interpretují včetně jednotky, protože sestavení může zaměnit `ms` za `s`.

Výběr dne v `DayNavigator` má jedinou řadu nativních rádií s krátkým názvem dne
a číslem data. Celé datum zůstává v přístupném názvu a v datovém vstupu.
Na úzké ploše se řada posouvá uvnitř ovladače, zachová 44px cíle a automaticky
odhalí vybraný den také po změně šířky a velikosti textu. Poslední den se nikdy
neodsune na druhou řadu. Prázdný den nezobrazuje souhrn podpisů 0 z 0.

Dialog má pevnou hlavičku a samostatně posuvný `dialog-content`. Doplňující
popis patří do posuvného obsahu, aby při zvětšení textu nezabral prostor formuláře.
Mřížka filtrů používá `ui-form-grid` s `data-layout="filters"`; počet sloupců
se přizpůsobí dostupné šířce kontejneru i velikosti textu.
Informační detail používá jedno zavření v hlavičce, bez prázdné spodní lišty. Formulářové
`FormActions` a ručně složené `DialogActions` se vykreslují do společné pevné
patičky mimo posuvný obsah. Nativní odesílací tlačítko v patičce musí mít
atribut `form` odkazující na stabilní ID formuláře; zachová se tím validace
i odeslání klávesnicí. Mimo dialog tyto komponenty zůstávají v původním místě. Nadpis přijímá programový fokus při otevření detailu,
ale nekreslí rámeček jako ovládací prvek; fokus tlačítek a polí zůstává viditelný.
Editační dialog zaměří první dostupné ovládání, potvrzení bezpečnou vedlejší akci.

Sticky hlavička nesmí překrýt cílový obsah při navigaci ani fokusování.
`ModuleLayout` měří skutečnou výšku navigace a předává ji posuvnému obsahu
pro `scroll-padding`; nemá pevný odhad, který selže při zvětšení textu. Dialog
omezí vlastní obsahový scroll, nabídne zavření a potvrzení v nízkém okně a po
zavření vrátí fokus spouštěči. Kliknutí mimo dialog není jediný způsob zrušení.

`Popover` používá nativní vrstvu popover pro neblokující nabídku účtu. Escape
zavře nejprve tuto nabídku; teprve další Escape zavře případný nadřazený dialog.
Zavření zachovává smysluplný fokus i při odebrání dialogu z DOM: vrací jej na
původní dostupný ovladač, jinak na hlavní obsah. Mobilní a sbalený sidebar ponechávají
popisky uvnitř nabídky čitelné.

### Průvodce a podkategorie

`StepProgress` patří konečnému postupu s navazujícími kroky: nastavení přesunů,
vytvoření skupiny, příprava zvonění, import žáků nebo první nastavení výuky.
Běžný formulář nerozděluj jen kvůli zobrazení kroků. Podkategorie uvnitř
kroku používají `SubNavigation`. `ViewSwitcher` zůstává pro alternativní pohledy.
Příprava rozvrhu zachovává tři hlavní kroky a pod nimi podkategorie příslušného
kroku; tyto dvě úrovně nezaměňuj.

Kroky mají číselný štítek, popisek a jasné vyznačení aktuálního kroku pomocí
společných výběrových tokenů. Dokončení označuje značka a přístupný text,
nikoli další dekorativní barva. Nepoužívej spojovací čáry, kruhové záře ani
lokální úpravy společné komponenty v agendách. Počet a velikosti se řídí
obsahem a tokeny; úzký kontejner standardně skládá kroky pod sebe. Volba
`compactOnNarrow` u interaktivního postupu ponechá všechny číselné ovladače
v jedné řadě a celý popisek aktuálního kroku v souhrnu nad ní. Ostatní názvy zůstávají
přístupné asistivním technologiím; žádný navigační ovladač se neschová.

Bez `onChange` je indikátor neinteraktivní a změnu kroku zajišťují akce formuláře.
S `onChange` používá skutečná navigační tlačítka ovladatelná Tabem a Enterem;
`disabled` je zablokuje během operace. Při volné navigaci zadávej skutečné
`completed`, nebo nech dokončení neoznačené. Navštívení další obrazovky není
dokončení předchozího úkolu. Mimo aktivní krok se zobrazuje souhrnný stav,
nikdy „Krok 0“. Texty indikátoru vlastní lokalizace core, popisky kroků jejich agenda.

Výběr školního roku a plánu patří před hlavní kroky přípravy rozvrhu.
Vytvoření dalšího plánu je dostupné přímo u tohoto výběru. Založení ani výběr
plánu neopakuj jako úkol hluboko v navazujícím seznamu podkladů.

## Skladba obrazovek

| Oblast | Skladba |
| --- | --- |
| Osobní údaje | `Section` pro fotografii, informace a volitelnou aktivní roli; všechna pole a uložení v kartě |
| Vzhled a přístupnost | `Section` pro každou skupinu voleb; sdílené volby, přepínače a akce |
| Zabezpečení | Sekce pro heslo a relace; hromadné odhlášení v kartě relací |
| Správa přístupů | Jedna hierarchie karty, panelu a záznamu napříč uživateli, rolemi a auditem |
| Přehled | Denní úkol jako první, moduly a sekundární souhrny jako jasně odlišené karty |
| Třídnice | Jednotný vzor záložek, hlaviček a stavů; pracovní seznamy zůstávají tabulkami, kde to pomáhá |
| Prostory | Shodná typografie a akce okolo mapy a učeben; mapu nestavět na formulářové kartě |
| Evidence školy | Stejný obal pro roky, třídy, žáky, skupiny, obory a předměty; pořadí školního roku je chronologické |
| Rozvrh | Jednotný obal pracovních panelů, kontroly publikace a editačních dialogů; zachovat prostorový plán |
| Přihlášení a sdílená workflow | Společné stavy validace, vstupů, dialogů, prázdných stavů a chyb |

Při úpravě stránky ověř její podstránky, prázdné a chybové stavy, dialogy,
mobilní rozložení a chování podle oprávnění.

## Kontrola změny UI

- Vnější struktura stránky odpovídá skladbě výše a má právě jeden hlavní
      nadpis.
- Nadpisy jsou v pořadí `h1` → `h2` → `h3`; žádný stupeň není zvolen kvůli
      výchozí velikosti.
- Karty používají `Section`/`Panel`; neexistují lokální kopie povrchu,
      rámečku, radiusu ani paddingu.
- Každá akce leží u obsahu, který mění; žádná nekontextová tlačítka nejsou
      volně mezi kartami.
- Pole mají popisky, propojenou nápovědu/chybu a společné stavy validace.
- Omezené množiny voleb používají sdílený vzor; interakce funguje bez myši.
- Rozložení funguje při 320 px a zvětšeném textu; široký obsah scrolluje jen
      ve vlastním pojmenovaném regionu.
- Ověřeny světlý/tmavý motiv, uživatelský akcent, fokus a stav bez barvy.
- Popis změny uvádí skutečně provedené ověření; trvalá pravidla zůstávají zde.

## Odkazy na standardy

- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) — normativní požadavky na přístupnost.
- [Carbon: spacing](https://www.carbondesignsystem.com/building-blocks/foundations/spacing/overview/) — příklad škálovatelných tokenů a rytmu mezer.
- [Carbon: typography](https://www.carbondesignsystem.com/building-blocks/foundations/typography/overview/) — typografické role a hierarchie produktového rozhraní.
- [Material Design 3: typography](https://m3.material.io/styles/typography/overview/) — role typografických tokenů.

Tyto design systémy jsou referenční zdroje, nikoli závislosti projektu. Implementace
bod zůstává ve vlastních tokenech a komponentách.

## Rozvrh: společná vizuální implementace

Stálý rozvrh sdružuje podklady, sestavení a publikaci pravidelné výuky.
Datované změny patří do existujícího Suplování, které má společné podkategorie
hodin a změn, návrhů změn a nepřítomností učitelů. Nevytvářej druhou správu
stejných změn v podkladech rozvrháře. Dostupnost vychází z oprávnění,
nikoli z názvu role; chybějící oprávnění se neobchází přidáním správy stálého rozvrhu.

Rozhodnutí o návrhu probíhá v témže náhledu jako přímá změna výuky:
konkrétní hodiny, kontrola kolizí a následné potvrzení. Poznámka patří
jednomu rozhodnutí, nikoli společně celému seznamu požadavků. Zastaralý návrh
má vysvětlení a blokované schválení; zamítnutí zůstává samostatnou akcí.
Schválené, zamítnuté a stažené návrhy mají čitelný detail bez rozhodovacích akcí.

`modules/timetable/web/src/grid/TimetableGrid` vlastní mřížku pro čtecí rozvrh
všech rolí i editor rozvrháře. Dny jsou v řádcích, hodiny podle zvonění ve
sloupcích; číslo hodiny se nikdy neodvozuje z dostupných hodin uživatele.
Prázdné hodiny zůstávají viditelné. Buňky mají přirozenou výšku podle obsahu, bez čtvercových dlaždic
a přepínání hustoty. Týdenní tabulka vyplní dostupnou šířku bez vodorovného
posouvání. Čtecí rozvrh využije také zbývající výšku pracovní plochy: volný
prostor se rozdělí mezi řádky. Delší obsah posouvá stránku, nikoli vnitřní
oblast rozvrhu s vlastní omezenou výškou. Pokud se všechny sloupce nevejdou v čitelné šířce (také při zvětšení
textu), stejná data se automaticky zobrazí jako seznam hodin vybraného dne,
včetně volných oken. Výběr dnů se zalamuje bez vodorovného posouvání. Obě zobrazení používají
stejný renderer obsahu buňky. Denní pohled používá řádky s časem vlevo,
celým názvem předmětu a příjmením vyučujícího vlevo v obsahu a skupinou
s učebnou vpravo. Na telefonu se metadata přesunou pod předmět. Prázdné
hodiny jsou úsporné řádky; výběr dne používá krátké názvy s datem.

`TimetableLesson` vlastní hierarchii obsahu hodiny: nejprve předmět se střídmou
zkratkou a plným názvem, pod ním jedna skupina atributů. Skupina a učebna
jsou vedle sebe; příjmení vyučujícího a případný stav následují pod nimi.
Metadata začínají na stejné úrovni i v řádcích se změnou výuky. Celé jméno
zůstává v detailu a přístupném názvu hodiny. Běžné atributy používají
`ValueText`; tónované štítky mohou doplnit stav konkrétní hodiny. Buňka nemá
vlastní kartu ani obrys a celá otevírá detail hodiny. Výběr, zamčení, změna či kolize používají
stejné stavy napříč rolemi. Oprávnění určují dostupné akce; žádná role si
nekreslí vlastní kartu nebo tabulku. Styly těchto dvou komponent jsou pouze
v `modules/timetable/web/src/grid/grid.css`. Plánovací návrhy umístění zůstávají odpovědností
editoru, nikoli novou vizuální implementací rozvrhu.

Karta rozvrhu obsahuje nástroje pohledu přes `PanelToolbar`: společný výběr
týdne s kalendářem, filtr zobrazeného rozvrhu a přepínač týden/den. Vedle
kalendáře neopakuj šipky ani návrat na dnešek. V denním pohledu neopakuj
vybraný den samostatnou hlavičkou pod výběrem dnů. Hodiny školy zobrazuj pouze
během výuky nebo přestávky, nikoli na cyklickém plánovacím plátně.

Příprava má tři hlavní kroky v `StepProgress`: Podklady, Sestavení rozvrhu a
Kontrolu a zveřejnění. Pod nimi je `SubNavigation` pro přímé přepínání
příslušných podkladů či nastavení. Podklady se otevírají přímo na týdnech výuky;
samostatný úvodní přehled ani mezikrok nepřidávej. V kroku bez sourozeneckých
obrazovek podnavigaci neopakuj. Vyplnění podkladů neznamená ověřený rozvrh.
Rok a plán výuky
zůstávají na stejném místě ve všech částech. Variantu rozvrhu a týden vybírej
přímo u rozvrhu. Pro jediný týden stačí text, pro dva nebo tři použij
`ChoiceGroup`. Třídu či samostatnou skupinu vybírej přímo v nástrojích plátna;
výchozí pohled upřednostní celou třídu. Třída zahrnuje vlastní podskupiny
i společnou výuku s jejími žáky, nikoli jen úvazky přiřazené celé třídě.
Vazby vycházejí z evidovaného dělení a členství, nikdy z odhadu podle názvu.
Stejný rozsah celé třídy platí v běžném týdenním rozvrhu i jeho exportech.
U konkrétního dne vychází příslušnost podskupiny z platného členství žáků
ve třídě. Osobní rozvrh žáka, rodiče či vyučujícího zachovává vlastní rozsah
přístupných hodin. Souběžné skupiny řaď ve stejném pořadí podle názvu.
Výsledek generování ukazuje počet rozmístěných a požadovaných hodin za celý
zvolený rozsah, nikoli jen aktuální stránku výsledků. Tyto počty nepřebírej
z uloženého rozvrhu: neuložený návrh generátoru je samostatný výsledek.
Při jeho zobrazení neopakuj počítadlo zbývajících hodin uložené varianty.
Konfigurace odděluje povinné podmínky od preferencí. Pravidla seskupuj do
karet podle jejich typu, s viditelným rozsahem, aktuální hodnotou a přímou
úpravou. Oběd a časové cíle zobrazují okno vůči zvonění; pás neznázorňuje
skutečně naplánovanou pauzu. Denní cíle rozložení předmětů jsou preference,
nikoli náhled umístěných hodin. Na desktopu jsou karty ve dvou nezávislých svislých sloupcích, na telefonu
v jednom. Obsahové karty různé výšky se nezarovnávají do společných řádků;
následující karta navazuje s běžnou mezerou bez ohledu na sousední sloupec. Uložené a výchozí hodnoty
neopakuj vedle sebe v hlavním přehledu; výchozí hodnoty jsou dostupné v editoru.
Váha preference není tvrdý zákaz. Před spuštěním
zobraz přehled skutečně uložených pravidel, ne jen odkaz do nastavení. Režimy
mají viditelné popisy, hlavní akce výsledku předchází dlouhému seznamu nálezů.
Historie a technické podrobnosti mají samostatné místo.
Výběr varianty patří do společného kontextu roku a plánu, neopakuj samotný
název a stav v samostatné kartě. Návrh generátoru používá stejnou mřížku jako
editor, s jasným přepínáním původního stavu a návrhu. Změny páruj podle identity
hodiny, nikoli odhadem. Společné pravidlo otevírej přímo ze souhrnu nálezů.
Závěrečná kontrola odděluje nutné opravy, neověřené údaje a preference.
Překryv s publikovanou variantou vysvětli před souhrnem nálezů; nález neopakuj
v seznamu. Ostatní kolize ani jejich skutečné počty se tím nesmějí skrýt.
U již zveřejněné varianty neprezentuj požadavek na pracovní stav jako chybu.
 Oběd učitele vyžaduje
výslovné pravidlo; samotný překryv s obědovým oknem není ověřená pauza.

Preferované konce mají společný čas a explicitně zapínané výjimky pro
jednotlivé dny. U každého dne ukaž zděděný nebo vlastní čas; vypnutí časové
preference pro den odliš od návratu ke společnému času. Výjimky jsou měkké
preference a nesmějí vypadat jako zákaz výuky. Souhrn pravidla musí uvést
nastavené denní výjimky, nejen společný čas.

Podskupinu lze výslovně vybrat samostatně, všechny skupiny jsou výslovná volba.
Souběžné hodiny zobraz přímo v buňce. V kompaktním plátně stačí kód předmětu
a krátké označení podskupiny; plné názvy zůstávají dostupné asistivním
technologiím a v detailu. Metadata se v úzkých buňkách nesmějí překrývat.
V pohledu konkrétní třídy neopakuj její název v každé hodině. Zachovej označení
dělené skupiny, například A/B; úplná identita zůstává v detailu. Obsah hodin
svisle centruj jako jeden celek, aby samostatná hodina seděla uprostřed buňky
protažené sousední souběžnou výukou. Klikací plocha nadále vyplňuje celou buňku.
Ruční editor používá vlastní pracovní rozložení téže komponenty hodiny:
předmět a označení podskupiny nahoře, příjmení a učebna na samostatných řádcích.
Nezmenšuj písmo ani nezalamuj kódy, aby se údaje vešly do dvou řádků. Osu dnů
lze zkrátit lokalizovanou zkratkou při zachování plného přístupného názvu.
Obsazená buňka nemá další řádek s tlačítkem plus. Bez zvolené výuky otevře
hodina detail; po zvolení výuky otevře kliknutí na cíl náhled umístění.
Kalendář má jedinou posouvatelnou mřížku, vnější panel už nescrolluje.
Jeho nástroje a patička zůstávají dostupné. Zvětšení pracovní plochy může
dočasně skrýt navigaci přípravy, ale její návrat musí být přímo u plátna.
Filtry vyučujícího
a víkendu jsou přímo v pracovní ploše. Počty zbývajících hodin odpovídají
zobrazené výuce; kontrola před zveřejněním vždy posuzuje celou variantu.

Pokud generátor vychází z existujícího úplného rozvrhu, vysvětli to ve stavu
hledání. Rychlé zveřejnění výchozího kandidáta nevydávej za nové sestavení.

`ContentColumns` používá pro dvojici souvisejících panelů nebo sekcí
`layout="paired"`: obě části začínají nahoře, zachovávají vlastní výšku
a na úzké ploše se skládají pod sebe. Výchozí tok `flow` je pro delší seznamy
karet, které se skládají do sloupců bez prázdných mezer mezi řádky.

Nastavení generátoru používá stejnou hierarchii jako správa přístupů:
samostatnou kartu s `PanelHeader`, volbami postupu a rozsahu a jednou hlavní
akcí v hlavičce. Uložená pravidla mají vedlejší samostatnou kartu; na úzké
ploše následují pod nastavením. Karty nevnořuj do další společné karty.
Historie sestavování je samostatný stránkovaný seznam s datem, stavem a přímým
otevřením návrhu, nikoli výběr běhu skrytý v rozbalovacím seznamu.

Hlavní výsledek generování odpovídá na použitelnost návrhu, konkrétní
neověřené podmínky a dopad převzetí. Vážená penalizace, její graf, důkaz
optimality a technické metriky patří do podrobností pro správce. Nezadané
časy přesunů vysvětli jako nemožnost potvrdit stíhání přesunu, nikoli jen
jako kód nálezu. Nesplněné preference odděl od neověřených podmínek;
u oken a pozdních konců uváděj počet dotčených osob, ne součet penalizací
a opakovaných nálezů. Pro úplné varianty ukaž původní a navržený počet osob
vedle sebe. Při neúplných dotacích kterékoliv varianty porovnání vynech
s vysvětlením; odstranění výuky nesmí vypadat jako zlepšení kvality. Počty
se vztahují k celému období a každou osobu započítávají jen jednou.
Připravenost vychází z úplných nálezů aktuálního
návrhu, nikdy z první stránky výsledků. Zastaralý náhled nesmí působit jako
souhlas s aktuálním výsledkem.
Před převzetím uveď cílovou pracovní variantu, počet fyzicky upravených,
doplněných a odebraných umístění a dotčené skupiny. Pouhá výměna identifikátoru
není změna času nebo učebny. Potvrzení opakuje tento dopad a neověřené podmínky;
zveřejnění je samostatný krok. Průběh ukazuje skutečnou serverovou fázi a čas.
Historie kvality čerpá jen z ověřených bodů, zobrazuje aktuální pokus a spojuje
pouze stejnou úroveň úplnosti a přidělení učeben. Starým běhům historii
nedopočítávej.

Dokončení kola optimalizace označuj jako připravený návrh, nikoli jako
prokázané optimum. U nepřevzatého výsledku nabídni „Vylepšovat dál“ vedle
existujícího postupu převzetí; uživatel neopakuje celé zadání. Počet větví
není procento dokončení. Výrazné zlepšení a malé uložené doladění rozlišuj
vysvětlením výsledku, nikoli falešným ukazatelem průběhu.

Analýza začíná souhrnem; okna, délka dne a dotace mají cílené pohledy.
Denní výsledky řaď podle závažnosti nad celým serverovým rozsahem před
stránkováním. Hodnoty, osoby a data v tabulce jsou text, nikoli tagy.
Vysvětlení výpočtu a zdrojové hodiny jsou dostupné z pojmenovaných akcí;
neodsouvej hlavní výsledky dlouhou technickou nápovědou. Stav úplnosti celého
výpočtu nezaměňuj se stavem konkrétní metriky.

Ruční sestavení, generátor, historie, porovnání a analýza jsou viditelné
podkategorie druhého kroku. Používají jednu `SubNavigation`, nikoli další
vnořenou sadu stejných záložek nebo nabídku skrytou za obecnou akcí.
Na desktopu má pracovní plocha vedle sebe výběr výuky a plátno. Panely mají
stejnou dostupnou výšku okna, obsah se posouvá uvnitř nich; na úzké ploše se
skládají pod sebe. Výběr výuky není schovaný v dialogu.
Na nižším desktopu zachovej čitelnou minimální výšku obsahu plátna a dovol
posun uvnitř jeho panelu; nezmenšuj mřížku až na samotné záhlaví.
Seznam standardně nabízí neumístěnou výuku; dokončené úvazky lze zobrazit
zrušením filtru. Nezobrazuj trvalý třetí sloupec s detailem. Vybraná výuka
má hlavní akci pro návrh místa v nástrojích plátna, ruční umístění zůstává
v buňkách. Volba místnosti, časové nápovědy a návrhu místa mají stálé místo
v patičce plátna. Před výběrem jsou neaktivní, neodstraňují se z rozložení.
Výběr ani jeho zrušení nesmějí změnit polohu mřížky; proměnlivé popisy
nepatří do hlavičky nad ní.
Nepřepisuj plátno opakovanými dlouhými důvody v každé buňce; konkrétní důvody
jsou při kontrole umístění. Neutrální buňka není potvrzení úplné validace.

Běžné hodiny předmětu se při sestavování přednostně rozkládají do různých
dnů s odstupem. Tři samostatné hodiny při volném zadání přirozeně vedou
na pondělí, středu a pátek; pět na pracovní dny po jedné. Nejde o zákaz
jiného řešení při kolizích. Vícehodinový blok je výslovná vlastnost úvazku,
typicky cvičení, nikoli výsledek seskupení stejných předmětů kvůli pohodlí
generátoru. Při posuzování rozložení se společně počítá teorie a cvičení
skutečných žáků napříč podskupinami. Publikovaný rozvrh se změnou výchozích
pravidel nepřepisuje.

Existující hodina otevírá jednotný dialog s metadaty a akcemi podle oprávnění.
Zamčené umístění nenabízí přesun bez odemčení. Kontrola před zveřejněním
seskupuje výsledek, konkrétní nálezy a závěrečné akce. Publikační tlačítko
patří do této karty. Nález s odkazem na hodinu umožní její přímé zobrazení;
nezaváděj vedle každého výsledku sadu obecných tlačítek na všechny podklady.

Nástroje zůstávají vedle dat, která ovládají; horní navigace neobsahuje
ovládání času ani filtry. Zápis, publikování a další změny dat patří
k příslušnému obsahu.

Aktuální nebo vybranou položku neoznačuj dekorativním levým pruhem ani
jednostranným inset stínem. Použij stav společného ovládacího prvku, štítek
nebo obrys celého prvku. Platí i pro třídnici a přehled učitele.

## Tisk stálého rozvrhu

Tisk patří k běžnému zobrazení rozvrhu a je dostupný každému uživateli,
který smí daný rozvrh číst. Není akcí administrace, přípravy ani sestavování.
Používá aktuální oprávněný kontext, včetně vybraného dítěte rodiče; nevyžaduje
plánovací práva a nenabízí cizí rozvrhy. Ovládání je u akcí zobrazeného rozvrhu.

Tisk vytváří dokument z položek vybrané stálé verze, nikoli seznam datovaných
hodin. Dočasné změny a suplování do něj nevstupují. Výchozí mřížka slučuje
shodné hodiny všech týdnů; označení týdne patří pouze střídajícím se hodinám.
Pro odlišné A/B hodiny nevytvářej automaticky dva celé dokumenty.

Dokument má sazbu A4 na šířku, skutečné osy zvonění, název třídy/skupiny,
učitele nebo učebny, legendu předmětů a platnost verze. Návrh je výslovně
označený. Při tisku celé třídy zahrň i dělené skupiny podle ověřeného členství;
chybějící vazby vysvětli, neprezentuj neúplný výběr jako úplný rozvrh třídy.
Náhled a tisk sdílejí jediný renderer. Tiskový dokument používá světlé
kanonické tokeny i při tmavém motivu aplikace a hodnoty tiskne jako text.

Ovládání používá běžný `Dialog`, výběry a společné akce. Fyzicky široký
tiskový náhled může mít vlastní pojmenovanou posouvatelnou oblast dostupnou
klávesnicí; patička s tiskem a zavřením zůstává dosažitelná. Export datovaných
hodin do CSV/ICS je samostatná akce a neslibuje tisk stálého rozvrhu.

## Porovnatelné záznamy

Pro záznamy, které uživatel porovnává napříč řádky, používej společnou
`DataTable`. Hlavičky a hodnoty mají stejné sloupce a akce společný prostor.
Na úzké ploše se stejný DOM přeskupí pod sebe s viditelnými popisky; nepřidávej
druhou mobilní kopii dat. Všechny hodnoty buněk včetně stavu jsou text,
případně `ValueText` se sémantickým tónem. Důvody a poznámky zůstávají textem. Písmo, povrch a odsazení vlastní společné UI.

Evidence deklaruje důležité sloupce přes `ResourceDefinition.listFields`;
`readFields` dál určuje úplný detail. Seznam nevybírá náhodné první údaje podle
toho, které hodnoty jsou vyplněné. `getLabel` poskytuje lidský název souvisejícího
záznamu pro seznam, detail i výběr. Pokud jeho název potřebuje jiné evidence,
deklaruje je přes `labelReferences`. Sdílený resolver načte jen výslovně uvedené
zdroje v rámci oprávnění a využije jejich cache; nevytvářej požadavek pro každý
řádek. `getValue` patří vlastníkovi agendy a
vrací krátký popisek, případný stavový tón a volitelný vysvětlující popis.
Popis zůstává mimo štítek; hledání zahrnuje popis i stav. Stejnou hodnotu
používá seznam i detail; hledaný text odpovídá tomu, co uživatel vidí. Obecná tabulka
nezná API ani pravidla docházky. Nepotvrzená omluva neoznačuje neomluvené hodiny a
přítomný žák se nezobrazuje jako čekající na omluvení.

Technické názvy polí a UUID nejsou uživatelské popisky. Auditní časy a autoři
patří do detailu pod čitelnými názvy. Hlavní identitu neopakuj mezi fakty,
pokud už je nadpisem záznamu. Dlouhé důvody lze v seznamu zkrátit; celý obsah
zůstává v detailu.

Při změně CSS `display` zachovej tabulkové role, hlavičky a pořadí čtení.
Explicitní role doplňují nativní HTML kvůli možné ztrátě sémantiky při
responzivním přeskupení; tento případ popisuje
[MDN](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/table_role).

`ResourceManager` vlastní jednu kartu pro hlavičku, hledání, obsah a stránkování.
`ResourceHeader`, `ResourceCanvas` a `DataTable` skládají její obsah bez vlastní
vnořené karty. Načítání, prázdný výsledek i chyba zůstávají uvnitř stejného
rámu; opakování požadavku neodstraňuje kontext evidence.

Doplňkové akce řádku sdružuje `RowActions`: jedna viditelná akce pro otevření,
vedle ní nabídka úpravy nebo odstranění. Počet dostupných akcí nemění výšku
řádku a destruktivní akce zůstává významově červená. Otevření nabídky je
navigační ovládání, její příkazy používají běžná sdílená akční tlačítka. Nabídka
se zobrazí až po umístění u spouštěče, bez záblesku v rohu stránky.

Formulářové akce v úzkém obsahu používají celou stejnou šířku, místo aby se
různě dlouhá tlačítka lámala do nepravidelného pravého okraje. O tom rozhoduje
šířka skupiny akcí přes container query, ne šířka okna.

### Detail záznamu

`DetailHeader` odděluje identitu od stavu a vedlejších metadat. `DetailList`
používá sémantické dvojice popisek–hodnota: v širokém detailu zarovnané sloupce,
v úzkém prostoru popisek nad hodnotou. Rozhoduje šířka obsahu, nikoli celé
obrazovky. Jednotlivé údaje neobaluj dalšími kartami.

Detail výuky, omluvenky a obecného záznamu používá stejné `DetailList` a
`DetailSection`; v dialogu nevytvářej další karty jen pro každý nadpis.
Souhrn plánované výuky vlastní veřejné `ScheduleLessonSummary` v rozvrhu,
roster a rozhodování zůstávají ve třídnici. Šířku dialogu určuje `size`;
`workspace` patří prostorovému editoru, nikoli běžnému detailu. Agenda nemění
rám, radius ani patičku společného dialogu vlastním CSS.

`DetailSection` odděluje delší obsah a skupiny údajů jemnou linkou a krátkým
nadpisem ve větném zápisu. Důvody, vyjádření a pojmenované hodnoty detailu
jsou text. Stavové štítky mohou doplnit identitu záznamu, nikdy nenahrazují
hodnotu pole v detailu. Auditní datum a čas
zůstávají dostupné. Nadpis detailu nemá horní odsazení navíc oproti tělu dialogu.

## Historie změn

Audit porovnává uložené snímky pomocí společné `DataTable`: údaj, hodnota před
změnou a hodnota po změně. Datum a čas respektují jazyk rozhraní a časové
pásmo školy; booleany, stavy a role mají čitelné hodnoty. Popisky a typy
polí poskytují metadata vlastníka evidence, nikoli zvláštní mapa školních
agend ve společném auditu.

Systémová ID, automatické časy zápisu, neznámá či strukturovaná pole patří
do rozbalovacího technického detailu. Ten zachovává přesné uložené hodnoty;
čitelné zobrazení nesmí nahrazovat chybějící název vazby technickým ID.
Hesla, tokeny a další přihlašovací tajemství zůstávají skrytá také ve
vnořených technických hodnotách. Mobil přeskupí stejné porovnání pod sebe
s viditelnými popisky sloupců.

## Deník výuky

Deník začíná dnem a kontextem výuky, nikoli výběrem všech hodin školy.
Učitel má ve výchozím stavu vlastní hodiny. Správce bez vlastní výuky otevírá
jednu dostupnou třídu; její podskupiny zahrnuje podle metadat rozvrhu, nikdy
podle názvů. Výběr třídy a hodiny přežije obnovení stránky. Širší školní
pohled je dostupný jen s odpovídajícím oprávněním; nezakládá právo zapisovat
za jiného učitele.

Na desktopu používá deník dva sloupce: seznam hodin ve vlastním panelu
a zápis s docházkou vedle něj. Volba je společný `ChoiceGroup`, žádné velké
mřížky opakovaných karet. Na užší ploše patří společný hledatelný `Select`
pro hodinu přímo ke dni a třídě; detail následuje bez další výběrové karty.
Nedoplňuj pevné výšky ani vnořené posouvání seznamu. Přehled podepsaných
zápisů se vztahuje pouze ke skutečně zobrazené výuce.

Detail pro správce ukazuje vyučujícího a uloženou docházku ke čtení.
Neexistující zápis vysvětlí; nevytvářej jej jen kvůli otevření náhledu.
Změna dne, třídy, rozsahu i hodiny zachovává ochranu rozepsané práce.
Technickou evidenci označ jako správu záznamů, aby se nepletla s běžným
zápisem výuky a vyřizováním absence.

## Omluvenky

Schránka žádostí uvádí počet žádostí odděleně od počtu hodin. Hledání resetuje
stránku, dlouhý seznam má společné stránkování. Na řádku žádosti jsou období
absence a počet hodin hlavní textové hodnoty; datum podání a stav mohou být
ve štítcích. Tento řádek sdílí školní schránka i vlastní odeslané žádosti.

Detail žádosti ukazuje konkrétní hodiny bez úvodního rozbalování. Při částečném
vyřízení odděluje hodiny k rozhodnutí od celé historie; výběr přes stránky
zachovává a patička uvádí vybraný počet vůči dostupným hodinám. Rozhodnutí
Omluvit nebo Zamítnout je viditelná společná volba nad hodinami. Zamítnutí
vyžaduje důvod a vede na jeho pole, schválení má nepovinnou viditelnou poznámku.
Oba rozepsané texty se zachovávají při přepínání. Jedinou explicitní zavírací
akcí je společný CancelButton v patičce; rozepsaný stav má destruktivní tón.
Do patičky načítacího nebo chybového stavu nepatří aktivní rozhodnutí.


Třídní učitel má samostatný přehled Absence žáků, včetně hodin bez podané
žádosti. Výchozí období pokrývá posledních 30 dní, aby začátek měsíce neschoval
nedořešené hodiny z předchozího měsíce. Přehled odděluje nevyřešenou absenci,
čekající omluvenku, zamítnutou žádost a výslovně neomluvenou absenci.
Stáří záznamu ani zamítnutí žádosti samo nepřepíná absenci na neomluvenou.
Školní lhůty se neodvozují z pevně zadaného počtu dní v klientovi.

Filtr K vyřešení obsahuje nevyřešené a zamítnuté absence bez čekající
žádosti. Hodiny v čekající omluvence mají samostatný pohled a cestu k žádosti.
Počty žáků a hodin odpovídají právě filtrovaným záznamům; nejstarší datum
vychází z času výuky, nikoli pořadí odpovědi. Detail zachovává období a rozsah
třídy nebo skupiny a výslovně ukazuje všechny stavy daného žáka v tomto rozsahu.
Při přímém vyřízení absence bez žádosti se nejdříve vybírají konkrétní
hodiny, teprve poté rozhodnutí a důvod.
Dlouhý seznam má stránkování; výběr přes stránky zůstává zachovaný.
Zavření chrání také samotný výběr a poznámku v jiném režimu rozhodnutí.

U hodin bez čekající žádosti může oprávněný učitel přímo označit omluvení,
neomluvení nebo vrátit stav k vyřešení. Výběr je výslovný, nejvýše 100
záznamů, s důvodem viditelným žákovi a rodiči. Čekající žádost se vyřizuje
stávajícím postupem, aby se nerozcházela žádost a skutečná docházka.
Rozhodnutí má serverový audit; změna počtů docházky nesmí přepsat už
vyřešené omluvení či neomluvení. Přístup k vlastním třídám a ochranu proti
souběžné změně vynucuje API, nikoli pouze filtr uživatelského rozhraní.


Osobní historie zahrnuje žádosti ke stejnému žákovi i při podání rodičem.
Stažení nabízí pouze autorovi žádosti. Oprávnění seznamu musí odpovídat čtení
detailu a omezení se uplatní před stránkováním.

Osobní historie a správní evidence otevírají stejný doménový detail omluvenky:
období, důvod, konkrétní hodiny, rozhodnutí a vyjádření školy. Technický strom
vazeb nenahrazuje detail. Rozhodovací akce patří do pracovního přehledu učitele
a řídí se oprávněními a možnostmi vrácenými API.

Přehled absence je oddělený od podání omluvenky. Tvorba i historie jsou pod
jednou navigační položkou Omluvenky. Formulář má období a jeden společný důvod;
dostupné nevyřešené absence v období zahrne automaticky. Příjemce určuje
systém podle oprávnění a třídního učitele. Odeslání nepotřebuje další dialog
se stejným obsahem. Po úspěchu následuje historie a stručné potvrzení.

Učitel má po otevření omluvenky připravené všechny dostupné hodiny. Běžné
omluvení je jedna akce, nepovinná poznámka a výběr jednotlivých hodin jsou
sbalené možnosti. Zamítnutí vyžaduje vysvětlení. Po uložení se učitel vrací
do seznamu; částečně vyřízená omluvenka v něm zůstává.

Otevření detailu ani výchozí zahrnutí hodin nejsou neuložené změny.
Potvrzení odchodu chrání rozepsaný text. Změna období ho nemaže; změna dítěte
s rozepsaným důvodem vyžaduje potvrzení. Chyba odeslání zachovává text a přesný
výběr. Limit 100 hodin se vysvětluje, obsah se potichu nezkracuje. Rozhodnutí
neopakuj po konfliktní odpovědi bez kontroly aktuálních dat.

Současný API kontrakt pracuje se zapsanou absencí; formulář proto neslibuje
omluvení dosud nezapsané nebo budoucí výuky. Odeslaná omluvenka a skutečné
omluvení docházky jsou dva odlišné stavy.

## Štítky jsou doplňující informace

`Badge` není univerzální renderer hodnoty. Štítek smí doplňovat identifikovatelný
obsah, například stav u názvu žádosti nebo skupinu u názvu hodiny. Nesmí
nahrazovat samotnou informaci. O použití rozhoduje význam v konkrétním místě,
nikoli datový typ: datum, učitel i stav mohou být hlavní hodnotou nebo doplňkem.

| Kontext | Zobrazení |
| --- | --- |
| Hodnota buňky tabulky, včetně sloupce Stav | Běžný text, případně `ValueText` se sémantickým tónem |
| Pojmenované pole detailu, například Učebna: D201 | Text v `DetailList`, nikoli štítek |
| Hlavní číslo, výsledek metriky, hodnota před/po | Text nebo číselná vizualizace; nikdy samotný štítek |
| Datum jako hodnota pole nebo buňky | `DateText` nebo formátovaný `<time>` |
| Několik hodnot jednoho pole | `ValueGroup` nebo čitelný seznam |
| Doplňující stav a kontext u názvu konkrétní karty/řádku | `Badge`, více doplňků v `BadgeGroup` |

`ValueText` přebírá velikost písma okolí, dovoluje zalomení a může zachovat
sémantickou barvu. Nemá obrys, výplň, zaoblení ani geometrii štítku. Samotné
přepnutí štítku na `variant="plain"` nenahrazuje správné použití textové hodnoty.
Sdílený renderer evidence vrací text; štítek vyžaduje výslovný doplňující kontext.

V jedné kartě nebo řádku musí být doplňující štítky pohromadě na jednom místě
pod nadpisem. Skupina se může na úzké ploše zalomit, ale zůstává jediným blokem.
Nadpis, název, souvislý obsah a hlavní hodnoty zůstávají běžným textem.

Jednotlivý štítek je vždy jednořádkový, včetně varianty `plain`. Na další
řádek se může přesunout celý štítek uvnitř `BadgeGroup`, nikdy část jeho textu.
Pokud se nevejde ani samostatně, použije výpustku; celý text zůstává v DOM
a textové štítky mají úplný popisek také v `title`. Delší vysvětlení přesuň
mimo štítek. Kombinovaný název odkazovaného záznamu, například předmět, třída
a termín výuky, je čitelný text identity a může se zalomit mimo štítek.

Vzhled štítku určuje pouze sdílený `Badge`: výchozí varianta `soft` má oblý
tvar, jemný obrys a tónované pozadí. Varianta `plain` zachovává typografii,
barvu a povinnou typovou ikonu bez pozadí, obrysu a paddingu; používá se pro běžné
atributy v husté datové vizualizaci, například rozvrhu. `kind` označuje typ
údaje, ale nepřidává další barvu. Každý štítek začíná ikonou ze společné
mapy v `Badge`; konzument nesmí volit vlastní ikonu. Ikona je dekorativní,
skrytá před čtečkou a nesmí nahrazovat čitelný text.

| Typ `kind` | Význam ikony |
| --- | --- |
| `date`, `time`, `week` | Kalendář, hodiny, období cyklu |
| `person`, `group`, `role` | Osoba, skupina, oprávnění/role |
| `room`, `subject` | Učebna, předmět |
| `count`, `code` | Počet nebo doplňující kód |
| `locked` | Uzamčení |
| `status` | Stavová ikona podle sémantického tónu |
| `label` | Obecný doplňující štítek |

Stavový štítek používá `kind="status"` i v neutrálním stavu, aby neměnil
typ ikony na obecný štítek. Pokud typ chybí, komponenta použije pro neutrální
tón obecný štítek a pro stavový tón stavovou ikonu; u známého významu vždy
uveď konkrétní `kind`. Ikona má rozměr v `em` a nezvětšuje výšku řádku.
Přihlašovací jméno patří jako běžný tlumený text k identitě uživatele,
nikoli do štítku. Pokud už tvoří hlavní název, neopakuj je pod ním.

Datum, čas, osoba, učebna a počty jsou neutrální. Barva patří skutečnému stavu:
`warning` pro čekající či nevyřešený stav, `success` pro potvrzený výsledek,
`danger` pro zamítnutí či chybu a `info` pro informativní stav. Uzavření žádosti
s různými rozhodnutími není automaticky úspěch; zůstává neutrální stejně jako
stažení žádosti. Stejný stav musí mít stejný tón v seznamu, detailu i přehledu.
Neinteraktivní štítky
nepůsobí jako tlačítka. Odstín neoznačuje běžnou navigační akci: otevření
detailu používá neutrální vedlejší tlačítko.

## Jazyk rozhraní

Používej neutrální, stručnou a zdvořilou češtinu. Pole mají názvy údajů,
akce pojmenovávají výsledek a chyby nabízejí konkrétní nápravu. Rozlišuj
absenci (záznam), žádost o omluvení (podání) a omluvení (rozhodnutí).
Člověk má účet a může mít více rolí; modul je instalační jednotka agendy.
Názvy osob, tříd a uživatelem napsané texty se automaticky nepřekládají.

Přeložené části používají společný i18next runtime v `@bod/core`. Core vlastní
obecné texty; agenda registruje vlastní jmennou oblast a slovníky `cs`/`en`.
Texty vyhodnocuj při vykreslení, aby se změna jazyka projevila bez obnovení
a bez ztráty rozepsaného formuláře. Nepoužívej přeložené texty jako identifikátory.
Přístupné názvy, chyby, navigace a potvrzení se překládají společně s obsahem.

## Profilová fotografie

`Avatar` zobrazuje stejnou fotografii v profilu, desktopovém i sbaleném sidebaru
a mobilní hlavičce. Používá URL vrácenou API; při chybě načtení přejde na
iniciálu a novou URL zkusí znovu. Obrázek vyplňuje kruhový rám přes `object-fit: cover`.
Odstranění nabízej pouze pro `avatar_kind = uploaded`, v osobním profilu
i správě účtů. Generovaný obrázek není vlastní fotografie. Po odebrání vlastní
fotografie znovu načti URL a původ obrázku z API; nenastavuj prázdnou URL,
protože server obnovuje generovaný obrázek.

Výběr souboru nejprve otevře ořez. Uživatel nastaví polohu tažením nebo
šipkami a přiblížení sdíleným sliderem. Kruhový náhled odpovídá avataru;
na API se odešle čtvercový WebP nejvýše 512 px až po výslovném uložení.
Zrušení ponechá stávající fotografii, probíhající uložení blokuje zavření.
Dočasná URL se po zavření uvolní.

## Doplňující obsah

Rozbalování používej pouze pro nepovinnou poznámku, vysvětlení nebo méně časté
nastavení. Hlavní údaje a kroky úkolu zůstávají viditelné. Pro delší samostatné
téma použij stávající navigaci nebo detail záznamu.

Uvnitř `details` používej `DisclosureSummary`. Sdílený ovladač má čitelný
popisek vlevo a jemný indikátor plus/mínus vpravo, bez nativního trojúhelníku
a bez 3D konstrukce. Celý řádek je klikací, alespoň 44 px vysoký, s viditelným
fokusem; Enter a mezerník zachovávají nativní chování. Ikona je dekorativní,
stav rozbalení poskytuje samotné HTML. Nabídka akcí s vlastní ikonou není
rozbalovací sekce obsahu.

## Krátká oznámení

`toast` používá společný globální manager Base UI; volající agendy nepřidávají
vlastní kontejnery ani časovače. Zpráva obsahuje jednu dekorativní stavovou
ikonu, čitelný text a ploché textové „Zavřít“. Zavření není destruktivní akce
a nepoužívá 3D tlačítko ani další stavový symbol. Stejné ploché zavření
používá `Dialog showCancel` v informačních detailech; zrušení nebo zahození
formulářového úkolu zůstává vedlejší 3D akcí ve `FormActions`.

Oznámení jemně přicházejí a odcházejí, sousední položky plynule mění pozici.
Systémové i uživatelské omezení pohybu vypne přechody. Viditelné jsou nejvýše
tři zprávy; chyby zůstávají do zavření. Na úzké ploše nebo při zvětšení
textu se zavření přesune pod zprávu, aby nezužovalo její čitelný sloupec. Časovač běžné zprávy se během
interakce pozastaví. Klávesnice může použít F6 pro vstup do oznámení; na dotykové
obrazovce lze zprávu zavřít také tažením doprava. Respektují se bezpečné okraje.

### Výběr data a období

Pro datum používej `DatePicker`, pro interval `DateRangePicker`. Oba ovladače
sdílejí `Calendar` a `DatePickerField`, českou a anglickou lokalizaci, popup
Base UI a vzhled dropdownu. Kalendář používá DayPicker pro fokus a ovládání
šipkami. Nevytvářej lokální datumové ovladače ani nativní pole `date` a `month`.
Výběr týdne a měsíce je varianta `DatePicker selection`, nikoli další komponenta.

Výběr se nejprve ukáže uvnitř kalendáře. Teprve tlačítko Použít datum nebo
Použít období předá hodnotu formuláři či filtru. Druhý klik na konec rozsahu
popup nezavírá. Escape a křížek výběr zruší a vrátí fokus na původní ovladač.
Kalendář ukazuje jen dny vybraného měsíce. Šipky pro měsíc, volba roku a Dnes
patří dovnitř popupu; vedle spouštěče neopakuj šipky ani další tlačítko Dnes.
Hlavička a potvrzení zůstávají dostupné i v krátkém okně. Dny mají minimálně
44 px a na mobilu popup nepřetéká přes pracovní plochu.

Rozsahy používají celé kalendářní dny včetně posledního dne. Převod na výlučnou
horní hranici API zůstává v adaptéru agendy. Volba Bez konce je dostupná jen
tam, kde ji podporuje daný formulář, například členství ve skupině.

## Přiřazování rodičů

Správa rodinných vazeb používá jednu tabulku žáků s přiřazenými rodiči a jejich
kontakty. Výběr existujících rodičů se upravuje společně v jednom dialogu;
hledání nesmí rušit již vybrané účty. Odebrání vazby nemaže rodičovský účet
ani jeho vazby k dalším dětem. Samostatné zakládání účtů patří
do správy přístupů. Školní workflow hromadného nástupu může vytvořit účty
přes rozhraní jádra společně s třídami a rodinnými vazbami; v ručním
přiřazování rodičů se jednotlivé účty nezakládají. Školní zařazení žáka
se spravuje v evidenci tříd a skupin.

## První nastavení školy

Přehled správce nabízí další konkrétní krok podle skutečných uložených dat.
Počty a stav se odvozují z dostupných agend a oprávnění; navštívení stránky
neznamená dokončení úkolu. Chybějící přístup vede ke správě rolí, chybějící
školní rok k jeho založení. Přehled základních podkladů nenahrazuje úplnou
validaci rozvrhu ani úplnosti evidence.

Zakládání účtů je samostatný úkol s výběrem role, vložením seznamu z tabulky,
náhledem a stažením přihlašovacích údajů. Jednotlivé chyby pojmenují řádek;
neodesílej jen platnou část chybného seznamu. Nová sada nesmí přepsat dosud
zobrazená dočasná hesla. Formulář jednotlivce přijímá jméno i kontakt hned
při založení. Seznam účtů a seznam rolí začínají existujícími lidmi a rolemi;
formulář vytvoření či úpravy se otevírá na výslovnou akci.

Založení třídy navazuje přímo na hromadné přiřazení žáků. Třídní učitel i
vyučující úvazku se vybírají z učitelských účtů. Pro běžnou společnou výuku
nabídni skupinu celé třídy s členstvím odvozeným z evidence žáků; ruční výběr
jednotlivců patří výslovně sestavované skupině. Obory, zaměření, rozdělení
tříd a plány budov nejsou povinnými kroky každé školy.


### Hromadný nástup

Import školního seznamu má vložení tabulky, kontrolu náhledu a explicitní
potvrzení. Jeden řádek popisuje žáka, jeho třídu a nepovinného rodiče;
opakované osoby se identifikují výhradně přihlášením. Náhled rozlišuje
nový účet od nového přiřazení. Shodná příjmení nebo kontakty nesmějí samy
sloučit osoby a existující profily se nepřepisují.

Chyba blokuje potvrzení celého náhledu. Před zápisem se znovu ověří účty
a vazby; pokud se plán změnil, vyžaduje novou kontrolu. Ukládání ukazuje
průběh v patičce, chrání zavření a uchovává převzatá hesla i při částečné
chybě. Obnovený náhled obsahuje pouze zbývající kroky, bez slepého opakování
požadavků. Neznámý výsledek vytvoření účtu vyžaduje kontrolu účtu a případné
vydání nového hesla. Převzatá hesla neukládej do úložiště prohlížeče;
po jejich exportu nevyžaduj při dokončení další potvrzení stejného kroku.


## Sestavení výukové skupiny

Výběr konkrétních žáků používá stejné filtry a responzivní `DataTable` na
telefonu i desktopu. Filtr nemění předchozí výběr; souhrn zvlášť uvádí vybrané
osoby mimo filtr. Hromadný výběr pracuje s celým dostupným filtrovaným seznamem.
Třídy, zaměření a skupiny jsou v této tabulce textové hodnoty sloupců, nikoli
štítky. Změny samotného výběru používají ploché ovladače; vytvoření skupiny
je hlavní 3D akce.

Platnost členství je omezená vybraným školním rokem. Ovladač zobrazuje včetně
posledního dne; adaptér převádí konec na exkluzivní hranici API. Volba Bez konce
v tomto kontextu znamená konec školního roku a je tak vysvětlená přímo u pole.
Náhled osob, převzetí členů jiné skupiny, kontrola překryvů i zápis používají
stejný výsledný interval. Prázdný konec nesmí vyprázdnit náhled nebo zablokovat
platný výběr. Souběžné členství neznamená chybu samo o sobě; kolize vzniká až
při současné výuce. Neúplné podklady se nesmějí zobrazovat jako potvrzená disjunkce.

Skupina podle filtru používá serverový náhled před společným uložením skupiny
a členství. Výběr se vztahuje k prvnímu dni zvoleného období, zahrnuje všechny
stránky náhledu a nevytváří automaticky přepočítávané pravidlo. Změna podkladů
vyžaduje nový náhled; opakování nejasného výsledku zachovává identifikátor
původního potvrzení. Tento postup nevyžaduje přístup ke správě účtů. Filtry
osobních údajů respektují serverová pravidla školy a nedoplňují chybějící údaje
odhadem.


## Úvazky a náhled umístění

Úvazky začínají konkrétní výukou; souhrnný graf následuje až za seznamem.
Karta má předmět v nadpisu, skupinu, vyučujícího a případný požadovaný typ
učebny jako doplňující kontext ve společných štítcích. Týden cyklu a počet hodin
tvoří jeden celek; samotná dotace je číselná hodnota, nikoli štítek.
Zadaný počet hodin a chybějící dotace mají odlišný stav. Rozsah povolených
hodnot řídí API; nenabízej nepodporované hodnoty. Filtr neúplných dotací
rozlišuje chybějící údaj od zadané hodnoty. Uzamčený plán
vysvětli hned nahoře a nabídni přechod na plátno k vytvoření kopie.

Barva náhledu umístění vyjadřuje výsledek dostupných kontrol. Bez složení
skupin nesmí plátno označit místo jako plně ověřené. Neúplná kontrola má
varovný stav a vysvětlení také přímo v dialogu umístění. Chybějící data
nejsou důkaz kolize; známé kolize zůstávají blokující a úplný návrh před
publikací ověřuje server.


## Postup přípravy rozvrhu

Hlavní navigace rozlišuje Podklady, Sestavení rozvrhu a Kontrolu a zveřejnění.
Podklady vedou přímo na týdny výuky. Rok a plán se vybírají či vytvářejí
v horním kontextu. Podkategorie drží stálé pořadí týdnů výuky, skupin, úvazků,
zvonění, souběžné výuky a kalendáře. Původní odkaz na přehled otevře týdny
výuky; chybějící vstup při založení návrhu vede přímo na příslušný podklad.
Přítomnost záznamů není potvrzení úplnosti rozvrhu; tu ověřuje publikace.
Rozlišuj zadání výuky od návrhu jeho rozmístění a založení prázdného návrhu
od automatického generování celého rozvrhu. Stručný návod zůstává dostupný
v editoru.

Nový plán převezme vybraný školní rok. Běžné týdenní režimy nabídni přímo jako
stejnou výuku každý týden nebo střídání A/B. Kódy a pořadí týdnů se připraví
z této volby; uživatel následně ověří opakování a jeho začátek. Uložení má
explicitní pokračování ke skupinám. Souběžnou výuku nastavuj až nad úvazky,
nikoli uvnitř nastavení střídání týdnů. Pravidla a kalendářní výjimky jsou
samostatné podkategorie. Nevkládej mezi ně další přehledovou obrazovku.

Ruční umisťování ponechává plátnu celou šířku. Výběr výuky se otevírá přímo
nad plátnem ve společném širokém dialogu, na všech zařízeních stejně. Seznam
má hledání, filtr zbývajících hodin a počty dotací; nepoužívá úzký sidebar ani
další posouvání uvnitř dialogu. Vybraný předmět zůstává aktivní pro opakované
umístění a je uvedený u plátna; jeho změna a zrušení jsou přímo dostupné.


## Doporučení umístění rozvrhu

Doporučení otevírej v jednotném dialogu z nástrojů vybrané výuky nad rozvrhem. Zachovej
kontext předmětu, skupiny a týdne. Nabídni konkrétní den, hodinu a učebnu;
Čas, místnost a změna skóre jsou čitelné textové hodnoty. Štítek smí doplnit
stav návrhu, nikoli nahrazovat jeho výsledek. Důvody nálezů
překládej podle stabilních kódů API, datum a počet výskytů uveď zvlášť.

Známá tvrdá kolize nesmí nabídnout pokračování. Dostupná možnost otevírá
kontrolu umístění a sama nic neukládá. Bez nálezu v aktuálním návrhu není
záruka úplné publikovatelnosti. Uveď rozsah kontrol, neověřená pravidla a
prověřenou sadu; částečné hledání nevydávej za nejlepší globální výsledek.
Nepodporovaný společný blok vysvětli, nerozděluj jej na jednotlivé hodiny.


## Vstup do přípravy rozvrhu a chyby kontroly

Bez školního roku a existujícího plánu vysvětli chybějící vstup a nabídni
správci přechod k založení roku. Pro roli bez oprávnění uveď, kdo jí plán
připraví. Formulář neposílej s chybějící vazbou na rok. Výchozí název nového
plánu se odlišuje od již načtených plánů, při souběhu však rozhoduje API.

Uložení opakování týdnů připravuje běžný kalendář prostřednictvím stávajícího
serverového zápisu; ruční výjimky zachovává server. Klient nesmí tento krok
opakovat dalším skrytým přepočtem. Při chybě ponech rozepsané hodnoty pro opravu
nebo opakování. Rozsah a hodnoty formuláře musejí odpovídat dostupnému API,
nikoli zatím plánovaným vlastnostem.


Publikační obrazovka drží výběr varianty, výsledek kontroly a závěrečné akce
v jedné kartě. Po úspěchu jasně označí zveřejněný rozvrh a stav pouze ke čtení.
Neopakuj na již zveřejněné variantě podmínky, za kterých ji lze teprve zveřejnit.
Opakovaná kontrola zveřejněné varianty načítá diagnostiku, ne publikační předpoklady
pracovního návrhu.


### Umístění a přesun hodiny

Detail umístěné hodiny používá `DetailList` pro skupinu, učitele, týden,
konkrétní hodinu s časovým rozpětím a učebnu. Jde o hlavní hodnoty, nikoli
štítky. Zamčení je doplňující stav. Přesun a úprava zůstávají dostupné přes
`DialogActions` v patičce; méně časté zamčení a odstranění používají `RowActions`.
Po dobu zápisu zamčení nelze otevřít úpravu ani zahájit přesun. U zamčené
hodiny je odemčení přímá viditelná akce, nikoli jediná možnost skrytá v nabídce.

Při přesunu levý pracovní panel ukazuje identitu a původní termín vybrané
hodiny místo seznamu jiné výuky. Původní místo používá sdílený vybraný stav.
Rozvrh se mění až potvrzením náhledu; zrušení přesunu odstraní výběr a vrátí
běžný seznam. Časy v detailu a v náhledu formátuje jeden modulový `PlacementTerms`.
Výsledek náhledu má běžný `DetailHeader`, počet změn je text. Chyba náhledu
nabízí jednu společnou akci opakování přes `ErrorState`.


Dialog umístění drží den, konkrétní hodinu s časem, výuku a učebnu společně.
Kolizi lze opravit změnou času přímo v dialogu; nevyžaduje návrat na plátno.
Uložení nové hodiny, úprava údajů a přesun mají popisek odpovídající výsledku.
Známé kolize blokují uložení i odeslání formuláře klávesnicí. Chybějící údaje
o skupinách zůstávají varováním, nikoli potvrzením správnosti. Zamčený čas
je dostupný k úpravě po výslovném odemčení. Během zápisu je dialog zaneprázdněný.

Serverový náhled začíná skutečně přidanými, odebranými a změněnými hodinami.
Nezměněné záznamy nenafukují hlavní přehled; přesuny se párují podle identity,
nikoli odhadem. Úplný rozsah, metriky a platnost náhledu zůstávají dostupné
v podrobnostech. Blokující nálezy jsou viditelné s předmětem, skupinou a učitelem;
doplňující upozornění mají samostatný souhrn. Kolize s další výukou se nesmějí
skrýt jen proto, že ji aktuální plátno nezobrazuje.

Z náhledu ručního umístění lze zpět otevřít rozepsaný čas a učebnu. Při dalším
umisťování stejného předmětu se používá poslední zvolená učebna. Úprava existující
hodiny nenabízí změnu úvazku, kterou serverový příkaz nepodporuje.


### Vysvětlení kolizí rozvrhu

Lokální kontrola vrací typované nálezy s dotčenou hodinou a časovým slotem,
nikoli přeložené věty. Jeden modulový překladač vytváří popisky a vysvětlení
pro plátno, detail i formulář. Detail nálezu používá společný `RecordRow`: důvod
v nadpisu, předmět jako text a skupinu, vyučujícího a čas ve štítcích. Dlaždice
ukazuje krátký stav, úplné vysvětlení zůstává v detailu a přístupném popisu místa.
Stejný důvod u dvou odlišných hodin neslučuj do jedné neurčité zprávy.
Lokální nález nenahrazuje autoritativní kontrolu API před publikací.


### Výběr učebny při umístění

Seznam učeben řadí nejprve možnosti bez zjištěných překážek, pak ostatní.
Učebnu identifikuje kód a název, u volby uvádí kapacitu nebo konkrétní důvod
nevhodnosti. Pro řazení a kontrolu uloženého výběru platí stejné doménové funkce;
kapacita se počítá z nejvyššího současného členství, nikoli součtu žáků za rok.
Bez podkladů ke skupinám se kapacita nevydává za ověřenou. Obsazenost se týká
aktuálního návrhu, nikoli všech dalších verzí a provozních omezení školy.
Změna dne, hodiny nebo výuky přepočítá nabídku, ale nikdy sama nezmění vybranou
učebnu. Problematické možnosti zůstávají dostupné k prohlédnutí důvodu.


## Společné seznamy napříč agendami

Běžné seznamy učeben, žáků, typů a uložených vazeb používají jeden `Panel`
pro hlavičku, filtry, záznamy a stavy. Uvnitř seznamu používej `RecordRow`
a `ui-plain-list`; samostatná karta pro každý běžný záznam není potřeba.
Jedna hlavní akce řádku zůstává viditelná, další nabízí společný `RowActions`.
Otevření detailu má neutrální vedlejší styl; odstranění používá destruktivní
tón a potvrzení. Všechny původní operace musejí zůstat dostupné.

Nadpis předchází doplňujícím metadatům. Kód místnosti, typ, účet, období a stav
mohou doplnit identitu řádku štítkem. Vlastní hodnoty polí a kapacita v číselném
přehledu jsou text; tabulka nezobrazuje tentýž údaj jako štítek.
Fotografie i její náhrada používají `Avatar`, nikoli lokální kruh s iniciálami.

Filtry používají `ui-form-grid` s `data-layout="filters"`; agenda nekopíruje
jejich breakpointy ani rámečky. `DisclosureSummary` přebírá vzhled a fokus
ze společné komponenty bez lokální změny velikosti, paddingu a obrysu.
Modulové CSS zachovává vlastní geometrii plánů, grafů a pracovních ploch,
ale neimplementuje další podobu běžného seznamu nebo ovládání.


## Příprava přesunů mezi učebnami

Základní postup musí fungovat klikáním, dotykem i klávesnicí. Výchozí
zobrazení tvoří seznam budov a pater; mapa je volitelné zobrazení téhož
rozpracovaného plánu. Výběr učeben a cílového patra pouze připravuje změnu.
Umístění provede výslovná akce; samotná změna hodnoty dropdownu nic nepřesouvá.
Souběžně zachovej přidání, úpravu a odebrání oblastí, pravidla mezi budovami,
import, export a vrácení úpravy.

Výjimky mají jednu výchozí učebnu, výběr cílů a samostatné nastavení náročnosti.
Směr změny musí být zřejmý také při označení přesunu jako nenastaveného.
Nenastavená hodnota není nula. Změny zůstávají v přípravě do závěrečného uložení;
chyba při vícekrokovém zápisu nesmí tvrdit, že se žádná část neuložila.

Dialog používá jeden hlavní posuvný obsah, dostupné zavření v hlavičce
a závěrečné akce v patičce. Neuzavírej pracovní obsah do dalšího posouvání
s pevnou výškou pod několika ovládacími lištami. Krátká okna musejí stále
umožnit projít celý obsah i použít akce. `StepProgress compactOnNarrow` u
čistě informačního průvodce na úzké ploše vizuálně ponechá aktuální krok
a pořadí; celý seznam zůstává přístupný asistivním technologiím. Interaktivní
kroky zachovávají číslo i název každého kroku. Při `compactOnNarrow` se na
úzké ploše skládají do sloupců s číslem nad zalomitelným názvem, aby navigace
neodsouvala pracovní obsah. Pokud je prostor vzhledem k velikosti textu
příliš úzký, vracejí se do čitelných řádků. Bez této volby se skládají pod
sebe. Samotná čísla bez popisků nejsou dostatečná navigace.


Horizontální navigace sama nekreslí spodní oddělovač. Oddělení od obsahu
vlastní její kontejner: `PanelToolbar` má spodní linku jen tehdy, když za ním
ve stejné kartě následuje obsah. Samostatnou navigační kartu uzavírá její
vlastní obrys, další vnitřní linku nepřidávej.

## Kategorie evidence školy

Škola rozlišuje třídy a žáky, výukové skupiny a společné podklady. Výchozí
obrazovkou jsou třídy. Kategorie nejsou kroky průvodce: používají modulovou
navigaci a společnou `SubNavigation`, nikoli pořadí vyjadřující dokončení.
Složení kategorií, pořadí, popisky a původní aliasy vlastní jeden modulový
zdroj `school-navigation.ts`; neudržuj druhé seznamy v kompozici obrazovky.

Podkategorie mají stálé místo před kontextem školního roku a dalšími filtry.
Kontext tříd a skupin se načítá až uvnitř obsahu pod navigací. U rodičovských
kontaktů a společných číselníků jej nezobrazuj jako zdánlivý filtr. Správa
samotných školních roků nepotřebuje další výběr roku nad seznamem. Společný
`ResourceWorkspace` předá případnému poskytovateli kontextu skutečně vybranou
a povolenou evidenci, aby agenda nemusela podruhé vyhodnocovat URL a oprávnění.
Nadpis obrazovky a její navigační popisek musejí používat shodné názvosloví.

Kontrola před zveřejněním odděluje blokující nálezy a doplňující upozornění.
Stejný nález z publikace a diagnostiky nevykresluj dvakrát. U nálezu výuky
zobraz předmět, skupinu, učitele a týden; oprava vede na konkrétní umístění,
úvazek nebo nastavení varianty. Dlouhé seznamy stránkuj.


### Kontrola návrhu generátoru

Připravenost návrhu a dostupnost převzetí odvozuj ze stejného modulového
vyhodnocení. Náhled musí odpovídat aktuálnímu výsledku i revizi podkladů;
zastaralý návrh nesmí nabízet aktivní převzetí. Novější výsledek vyžaduje
obnovu náhledu, změna vstupních podkladů nové sestavení. Potvrzovací dialog
nenahrazuje tyto kontroly a server zůstává autoritativní.

Akce pro blokující chyby otevírá pouze chyby; preference a neověřené
podmínky mají vlastní přístup. Porovnání změn uvádí týden cyklu, den,
číslo hodiny, celé časové rozpětí a učebnu ze správného snímku. Také odebranou
hodinu lze otevřít v původním rozvrhu. Prázdné porovnání vysvětluje, že se
časy ani učebny nezměnily. Souhrn běhu a pokrytí dotace tvoří jeden přehled.


### Nálezy před zveřejněním

Kontrola odděluje nutné opravy, podmínky k posouzení a preference.
Nesčítej je do počtu chybných hodin ani do nesrozumitelného skóre.
Kategorie neobsahují součty různých jednotek. Jednotlivé problémy mají
společné skupiny pro publikační i diagnostické nálezy; počet uvnitř skupiny
znamená počet dostupných záznamů k prohlédnutí, nikoli počet různých hodin.
Stejnou situaci deduplikuj podle kódu a strukturovaného kontextu, nikoli
podle textu serverové zprávy. Shodné žákovské preference spoj podle stejného
kontextu, ukaž počet dotčených osob a zachovej jejich identity i součet penalizace.
Konkrétní nález uvádí výuku, čas a opakování v období. První skupina s více
nálezy je otevřená; další mají přímé rozbalení a vlastní stránkování.
Zastaralý výsledek nezobrazuj jako dokončenou kontrolu. Akce zveřejnění patří
na konec kontrolované karty a stále vyžaduje autoritativní kontrolu API.
