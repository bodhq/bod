# Design system

Tento dokument je normativní příručka pro uživatelské rozhraní bod. Určuje
vizuální jazyk, skladbu obrazovek, chování společných komponent a způsob, jak
postupně sjednocovat stávající stránky. Platí pro každou novou nebo upravovanou
část webu.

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

## Mapa dokumentace

- **Tato příručka** stanoví cílové chování a vzory.
- [Architektura](architecture.md#frontend) určuje hranice kódu a vlastníky komponent.
- [Směr produktu](roadmap.md) popisuje priority a hranice modulů.

## Značka a produktová paleta

**Nová generace školních systémů.** Navrženo pro lepší školu. Od studentů, pro
studenty. **#myslimenabudoucnost**

Název produktu píšeme `bod` malými písmeny. Motiv „Pevný bod školního dne“
propojuje logo, produkt a komunikační materiály.

| Značková role | Barva | Použití |
| --- | --- | --- |
| Lime | `#B9FF08` | Značka, hlavní akce, nejdůležitější aktivní stav |
| Ink | `#1A2400` | Značkový text a tmavé komunikační plochy |
| Paper | `#F8FFE5` | Světlé komunikační plochy |
| White | `#FFFFFF` | Neutrální plocha |
| Link | `#496600` | Čitelný akcent na světlém pozadí |

Produktové neutrály, stavové role a uživatelské akcenty jsou definované v
[`tokens.css`](../packages/core-web/src/ui/styles/tokens.css). Výběr akcentu uživatele
mění aktivní prvky aplikace, ne veřejnou značku. Nepoužívej základní lime jako
text na světlém pozadí; pro textový odkaz a fokus použij kontrastní token.

**Písmo:** Plus Jakarta Sans. Licencované soubory jsou v
[`apps/web/public/fonts`](../apps/web/public/fonts/). Volba systémového písma a
velikosti textu musí zůstat funkční. Logo zachovává poměr stran původního
[`logo.svg`](../apps/web/public/brand/logo.svg); jeho minimální šířka v UI je
40 px a ochranná zóna čtvrtina výšky loga.

## Tokeny

[`tokens.css`](../packages/core-web/src/ui/styles/tokens.css) je autoritativní
zdroj hodnot pro barvy, typografii, mezery, hustotu, geometrii, rozložení a
pohyb. Komponenty používají sémantické aliasy jako `--theme-surface-100`,
`--color-text-primary`, `--color-border`, `--radius-panel` a `--section-gap`.

| Kategorie | Základní škála | Pravidlo použití |
| --- | --- | --- |
| Mezery | 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 px | Vol token; vytvářej pravidelný rytmus |
| Hustota | kompaktní 40 px, standardní 44 px, prostorná 48 px | Hustota mění výšku běžného ovládání a rozestupy společně |
| Rozvržení | sidebar 232 px, sbalený 76 px, obsah 1440/1120 px | Používej aliasy a breakpointy, ne kopie šířek v modulech |
| Tvar | jemný, měkký, výrazný | Pole, tlačítka, panely a overlay odvozují poloměr od uživatelské volby |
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
        ├── jeden hlavní nadpis h1 (viditelný v obsahu nebo dostupný název)
        ├── krátký popis stránky, pokud vysvětluje úkol či kontext
        ├── filtr nebo výběr rozsahu, pokud ovlivňuje celý obsah
        └── sekce
            ├── nadpis h2 a účel sekce
            ├── související formulář, seznam nebo vizualizace
            └── akce, které mění právě tento obsah
```

### Sekce a karty

`Section` je výchozí karta nastavení nebo tematicky samostatného obsahu. Hlavička
je vždy stejná: nadpis vlevo, popis pod ním; vlastní obsah je vpravo na široké
obrazovce a pod hlavičkou na úzké. `Section` používá `Panel` jako jediný zdroj
povrchu, paddingu a radiusu.

`Panel` je obecný povrch bez předurčené dvousloupcové hlavičky. Použij jej pro
pracovní plochu, vizualizaci, seznam, záznam, skupinu voleb nebo vnořený obsah.
`PanelHeader` patří dovnitř panelu. Pro vnořený řádek v kartě nepoužívej další
plný panel bez důvodu: hierarchie povrchů musí zůstat čitelná.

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

## Komponenty a vlastnictví

| Potřeba | Vlastník | Odpovědnost |
| --- | --- | --- |
| Stránka a obsah modulu | `Page`, `ModuleLayout`, `PageHeader` | Šířka obsahu, horní navigace a hierarchie stránky |
| Seskupení souvisejícího obsahu | `Section`, `Panel`, `PanelHeader`, `ui-stack` | Povrch, nadpis a rozložení karet |
| Akce | `Button`, `ButtonLink`, `FormActions` | Typ, velikost, fokus, zakázaný a čekající stav |
| Formulář | `Field`, `Input`, `Textarea`, `Select`, `Checkbox`, `SwitchField` | Popisek, nápověda, chyba, fokus a ovládání |
| Konečná sada voleb | `ChoiceGroup` | Nativní rádia, výběr klávesnicí a stejný vizuální stav |
| Uložení | `SaveStatus`, `FormActions` | Neuloženo, ukládá se, uloženo a chyba |
| Dialog a potvrzení | `Dialog`, `RecordDialog`, `ConfirmProvider` | Fokus, zavření, potvrzení a návrat fokusu |
| Prázdný či chybový výsledek | `EmptyState`, `ErrorState` | Vysvětlení stavu a konkrétní další krok |
| Obecné evidence | `core/records` | Formuláře a katalog dodaný zapojenými agendami |
| Školní workflow | Příslušná agenda v `modules` | Doménový postup, data a oprávnění |

Před vytvořením komponenty vyhledej existující řešení v `core/ui` nebo
u vlastníka příslušné agendy. Obecné primitivum nesmí znát školní agendu, roli uživatele ani
API. Modulové CSS odpovídá za lokální grid a doménovou vizualizaci; nedefinuje
nový vzhled tlačítka, pole, výběru, karty, fokusu nebo validace.

### Akce

`Button` provádí akci, `ButtonLink` naviguje na jinou stránku se stejným
vzhledem ovládání. Oba používají společné styly `ui-button`; modul nevytváří
vlastní tlačítkové odkazy.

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

Používej sdílené `Field`, `Input`, `Textarea`, `Select` a `FormActions`.
Pro konečný počet voleb použij `ChoiceGroup`; dlouhý, otevřený nebo vyhledávaný
katalog potřebuje přístupný vyhledatelný výběr. Nativní `select` nepoužívej jako
výchozí ovládání vzhledu aplikace, pokud volba není dlouhá či datově dynamická.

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

## Navigace a pohyb

Globální navigace žije v postranním panelu. Horní lišta pracovního modulu nabízí
jeho podstránky a vyhrazené akce shellu. Na telefonu se podstránky mohou
vodorovně posouvat, ale globální a lokální navigace zůstávají vizuálně odlišné.
Aktivní položka nemění rozměr tak, aby sousední obsah poskočil. Sbalení sidebaru
je nastavení vzhledu, nikoli náhodné rychlé tlačítko.

Sticky hlavička nesmí překrýt cílový obsah při navigaci ani fokusování. Dialog
omezí vlastní obsahový scroll, nabídne zavření a potvrzení v nízkém okně a po
zavření vrátí fokus spouštěči. Kliknutí mimo dialog není jediný způsob zrušení.

## Pořadí sjednocení obrazovek

Dvě obrazovky nastavení účtu jsou vizuální základ. Při úpravě každé další
obrazovky nejdřív sjednoť její vnější strukturu a potom pokračuj po podstránkách.
Tato tabulka je pořadí implementace, ne prohlášení, že audit všech vnitřních
workflow je dokončen.

| Pořadí | Oblast | Referenční skladba / co ověřit |
| --- | --- | --- |
| 1 | Osobní údaje | `Section` pro fotografii, informace a volitelnou aktivní roli; všechna pole a uložení v kartě |
| 2 | Vzhled a přístupnost | `Section` pro každou skupinu voleb; sdílené volby, přepínače a akce |
| 3 | Zabezpečení | Sekce pro heslo a relace; hromadné odhlášení v kartě relací |
| 4 | Správa přístupů | Jedna hierarchie karty, panelu a záznamu napříč uživateli, rolemi a auditem |
| 5 | Přehled | Denní úkol jako první, moduly a sekundární souhrny jako jasně odlišené karty |
| 6 | Třídnice | Jednotný vzor záložek, hlaviček a stavů; pracovní seznamy zůstávají tabulkami, kde to pomáhá |
| 7 | Prostory | Shodná typografie a akce okolo mapy a učeben; mapu nestavět na formulářové kartě |
| 8 | Evidence školy | Stejný obal pro roky, třídy, žáky, skupiny, obory a předměty; pořadí školního roku je chronologické |
| 9 | Rozvrh | Jednotný obal pracovních panelů, kontroly publikace a editačních dialogů; zachovat prostorový plán |
| 10 | Přihlášení a sdílená workflow | Společné stavy validace, vstupů, dialogů, prázdných stavů a chyb |

Při změně stránky projdi všechny její podstránky, prázdné/loading/error stavy,
dialogy, mobilní rozložení, oprávněné i nepovolené akce. Když není stránka
prohlédnutá ve spuštěném prohlížeči, výsledek označ jako revizi zdrojového kódu,
ne jako vizuálně ověřený.

## Hotová kontrola změny

- [ ] Vnější struktura stránky odpovídá skladbě výše a má právě jeden hlavní
      nadpis.
- [ ] Nadpisy jsou v pořadí `h1` → `h2` → `h3`; žádný stupeň není zvolen kvůli
      výchozí velikosti.
- [ ] Karty používají `Section`/`Panel`; neexistují lokální kopie povrchu,
      rámečku, radiusu ani paddingu.
- [ ] Každá akce leží u obsahu, který mění; žádná nekontextová tlačítka nejsou
      volně mezi kartami.
- [ ] Pole mají popisky, propojenou nápovědu/chybu a společné stavy validace.
- [ ] Omezené množiny voleb používají sdílený vzor; interakce funguje bez myši.
- [ ] Rozložení funguje při 320 px a zvětšeném textu; široký obsah scrolluje jen
      ve vlastním pojmenovaném regionu.
- [ ] Ověřeny světlý/tmavý motiv, uživatelský akcent, fokus a stav bez barvy.
- [ ] Popis změny uvádí skutečně provedené ověření; trvalá pravidla zůstávají zde.

## Odkazy na standardy

- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) — normativní požadavky na přístupnost.
- [Carbon: spacing](https://www.carbondesignsystem.com/building-blocks/foundations/spacing/overview/) — příklad škálovatelných tokenů a rytmu mezer.
- [Carbon: typography](https://www.carbondesignsystem.com/building-blocks/foundations/typography/overview/) — typografické role a hierarchie produktového rozhraní.
- [Material Design 3: typography](https://m3.material.io/styles/typography/overview/) — role typografických tokenů.

Tyto design systémy jsou referenční zdroje, nikoli závislosti projektu. Implementace
bod zůstává ve vlastních tokenech a komponentách.

## Rozvrh: společná vizuální implementace

`modules/timetable/web/components/TimetableGrid` vlastní mřížku pro čtecí rozvrh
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

`TimetableLesson` vlastní hierarchii obsahu hodiny: skupina a učebna jsou
v jednom horním řádku, každá ve svém sloupci. Zkratka předmětu tvoří výrazný
střed s plným názvem pod ní. Obsah vyplňuje celou výšku buňky ve třech
částech: metadata nahoře, pružný střed a údaje vyučujícího dole. Příjmení vyučujícího má samostatný spodní řádek bez
lámání slov; celé jméno zůstává v detailu a přístupném názvu hodiny. Běžné atributy používají
`Badge variant="plain"`; tónované štítky patří změnám a stavům. Buňka nemá
vlastní kartu ani obrys a celá otevírá detail hodiny. Výběr, zamčení, změna či kolize používají
stejné stavy napříč rolemi. Oprávnění určují dostupné akce; žádná role si
nekreslí vlastní kartu nebo tabulku. Styly těchto dvou komponent jsou pouze
v `modules/timetable/web/grid.css`. Plánovací návrhy umístění zůstávají odpovědností
editoru, nikoli novou vizuální implementací rozvrhu.

Horní lišta rozvrhu obsahuje nástroje pohledu přes `ModuleToolbar`: navigaci týdnem (šipky, datum, návrat na dnešek), filtr
zobrazeného rozvrhu, týden/den. Editor do
stejné lišty přidává cyklus a své filtry. Nástroje mění pouze pohled; zápis,
publikování a další změny dat zůstávají u příslušného obsahu. `ModuleToolbar`
vykresluje ovládání do společné hlavičky, bez hledání elementů v DOM nebo
kopírování stavu formulářů do shellu.

Aktuální nebo vybranou položku neoznačuj dekorativním levým pruhem ani
jednostranným inset stínem. Použij stav společného ovládacího prvku, štítek
nebo obrys celého prvku. Platí i pro třídnici a přehled učitele.

## Štítky atributů

Čas, datum, třída/skupina, učebna, vyučující, role, kapacita a stav jsou
atributy: v kartách, seznamech a detailech je zobrazuj pomocí `Badge`, více
atributů seskup pomocí `BadgeGroup`. V jedné kartě nebo řádku záznamu musí
být všechny štítky pohromadě na jednom místě pod nadpisem; stav neodděluj
napravo od nadpisu ani další metadata nepřesouvej pod obsah. Skupina se může
na úzké ploše zalomit, ale zůstává jediným blokem. Neslepuj je čárkami ani oddělovacími
tečkami do jednoho řetězce. Nadpis a souvislý obsah (téma hodiny, důvod žádosti,
popis) zůstávají běžným textem. Vstupy a popisky os tabulky zůstávají vlastními
ovládacími a orientačními prvky.

Vzhled štítku určuje pouze sdílený `Badge`: výchozí varianta `soft` má oblý
tvar, jemný obrys a tónované pozadí. Varianta `plain` zachovává typografii,
barvu a volitelnou ikonu bez pozadí, obrysu a paddingu; používá se pro běžné
atributy v husté datové vizualizaci, například rozvrhu. Typ atributu lze jemně
rozlišit přes `kind`: `date` fialově, `time` tyrkysově, `group` mátově,
`room` oranžově a `person` růžově. Tyto role používají existující barevné tokeny
s odpovídajícím kontrastem pro světlý a tmavý motiv. Typ nenahrazuje čitelný
popisek ani stav; explicitní stavový `tone` má přednost. `success`,
`warning`, `danger` a `info` označují skutečný význam. Ikona je volitelná a
nesmí nahrazovat čitelný text. Neinteraktivní štítky nepůsobí jako tlačítka.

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
