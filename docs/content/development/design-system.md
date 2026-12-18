---
title: Design systém
description: Společná vizuální pravidla, komponenty a přístupnost rozhraní bod.
---

# Design system

## Základ nové agendy

| Úloha | Sdílené řešení |
| --- | --- |
| Dokument nebo nastavení | `ModuleLayout`, `Section` a `Panel`. Nadpis a související akce patří do `PanelHeader`. |
| Široký přehled | `ModuleLayout variant="wide"` využije dostupný prostor a respektuje užší zobrazení zvolené v nastavení. |
| Souvislá pracovní plocha | `ModuleLayout` a `MasterDetail` s `variant="workspace"`, uvnitř `WorkspaceHeader` a `WorkspaceDocument`. Na telefonu přecházej mezi panelem a detailem. |
| Evidence a rozvrhy | Filtry patří do `PanelToolbar`. Použij `DataTable` nebo pojmenované plátno s vlastním posuvem. |
| Akce a volby | Akci vyjadřuje vrstvený `Button`. `NavigationButton` otevírá nabídku, `ChoiceGroup` mění hodnotu. Zachovej Plus Jakarta Sans, ikony Lucide a vlastní motiv přihlášení. |
| Stav dat | `AsyncContent` se skeletonem podle skutečného rozložení. Při obnově ponech data viditelná, při chybě nabídni opakování. |

Používej komponenty z `@bod/core`. Ověř ovládání klávesnicí, viditelný fokus,
návrat z dialogu, světlý a tmavý motiv, omezený pohyb i zvětšení textu na 200 %.
Začni na šířce 320 px a zachovej dotykové cíle alespoň 44 px. Na telefonu
je navigace v zásuvce, na tabletu v pruhu ikon a od 1024 px respektuje
uloženou volbu uživatele.

### Rychlá navigace

Na počítači zůstává Přehled pod hledáním. Vlastní posuv má až seznam
modulů. Na nízkém displeji s mnoha moduly může postranní panel vynechat
nadpisy skupin a zachovat všechny dostupné odkazy i velikost ovládacích prvků.

`Ctrl+K` nebo `Cmd+K` otevře hledání dostupných agend, účtu a akcí aktivní
stránky. Šipky mění výběr, Enter ho potvrdí a Escape vrátí fokus.
`NavList` a `ViewSwitcher` v navigaci `ModuleLayout` a odkazy v
`SubNavigation` se přidávají automaticky. Hledání záznamů zůstává v agendě.

Další akci registruj v komponentě, která zobrazuje její tlačítko.
Použij stejnou podmínku oprávnění, překlad a obslužnou funkci.

```tsx
usePageCommands(
  canWrite ? [{ id: "new-form", title: t("newForm"), run: onCreate }] : undefined,
);
```

Pro přechod na stránku použij `href` místo `run`. Odkaz tak zachová
potvrzení při odchodu s neuloženými změnami. Po opuštění stránky se její
akce odhlásí. Oprávnění musí dál kontrolovat cílová obrazovka i API.

## Pracovní postupy

Sdílené UI sjednocuje ovládání, nikoli pracovní postup všech agend.
Hlavní úloha patří přímo na stránku. Zprávy používají konverzace, historii
zpráv a trvalý editor odpovědi. Hodnocení používá předměty a klasifikační
knihu; úkoly zadání a odevzdání, formuláře vyplnění otázek a rezervace
výběr zdroje a termínu. Nepřeváděj tyto postupy na univerzální seznam
záznamů s řetězcem detailových a editačních dialogů.
Úkoly začínají pracovním přehledem podle skutečného stavu odevzdání žáka,
u učitele podle přípravy a zveřejnění zadání. Termín nenahrazuje stav práce;
neodevzdaný úkol po termínu nesmí zmizet z výchozího pohledu. Formuláře
ukazují náhled skutečných otázek a rozlišují příjemce od autora sběru.
Příjemce přechází přímo k otázkám; autor odděluje sběr odpovědí, náhled
a nastavení. Neslibuj počty odpovědí ani stav odevzdání, které API nevrátilo.
Otevření přejde na samostatný detail nebo formulář; nevytvářej druhý úzký
sidebar a prázdnou kartu „vyberte záznam“.
Výběr, filtr a hledání zůstávají v URL, aby se při návratu neztratily.
`ModuleLayout contentKey` při změně dokumentu vrací obsah nahoru a přesouvá
do něj fokus. Samotné filtrování klíč obsahu nemění.

`CommandForm` sdílí validované odeslání, patičku, stav zápisu, chybu
 a ochranu rozepsaných hodnot. `CommandDialog` je jeho volitelný obal
pro krátkou vedlejší úlohu, nikoli výchozí podoba hlavní práce.

### Kdy použít stránku, vloženou úpravu nebo dialog

O podobě rozhoduje účel úlohy, ne počet polí nebo místo tlačítka. Stejná
operace má stejný formulář a postup ze všech vstupních míst; kontext může
předvyplnit hodnoty, nikoli vytvořit další odlišný editor.

| Podoba | Použití | Příklad |
| --- | --- | --- |
| Hlavní plocha | Vytvoření samostatného záznamu, více kroků, delší příprava | Nový tým, kanál, úkol, formulář nebo rozvrh |
| Úprava na místě | Malá změna již viditelného obsahu | Upravit text zprávy |
| Kontextový panel | Procházení souvisejících informací bez přerušení hlavní práce | Účastníci, připnuté zprávy, vlákno |
| Dialog | Krátká vedlejší operace u otevřeného záznamu, která po potvrzení vrátí člověka zpět | Přidat účastníka, sdílet záznam, náhled přílohy |
| Potvrzovací dialog | Nevratný nebo rizikový zásah s pojmenovaným dopadem | Odstranit zprávu, odebrat účastníka |
| Nabídka / popover | Výběr akce nebo hodnoty, nikoli samostatný editor | Přidat ke zprávě, další akce zprávy |

Jedno pole samo o sobě není důvodem pro dialog: nový kanál je stále nový
záznam, zatímco přidání účastníka je změnou vazby existující konverzace.
Dialog nepoužívej jako náhradu pracovní plochy, průvodce nebo běžného
procházení obsahu. Nevkládej další detailový či editační dialog do otevřeného
dialogu; pro související práci ponech jeden srozumitelný kontext.
`CommandForm` a `CommandDialog` sdílejí validaci, odeslání a ochranu změn.
Pro mobil se mění rozložení a velikost, nikoli význam nebo kroky operace.

U otázek a formulářových voleb používej `ChoiceGroup showLabel`, pokud už
zadání není viditelné ve společném nadpisu. Samotný přístupný popisek není
viditelným zadáním otázky. Navigační volby
a přepínače pohledu mohou ponechat pouze přístupný popisek.
`CommandForm recoverable` používej pouze s idempotentním příkazem přes
`useDomainCommand` a kontrolou relace v adaptéru agendy. Po nejisté odpovědi
uchová původní callback, zamkne hodnoty a nabídne ověření opakováním stejného
příkazu se stejným `command_id`. Není to obecné opakování libovolného POST.
Přechod obrazovky a další vedlejší účinky patří do `onSaved`, nikoli do
`onSubmit`; chyba po potvrzeném zápisu nesmí vyvolat nový zápis. Zavření
nejistého výsledku vyžaduje potvrzení a nevydává se za zrušení serverové operace.
Příkaz bez serverové idempotence potřebuje vlastní ověření stavu a revize.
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

Termín zadávej přes `DateTimePicker`. Po výběru dne se ve stejném panelu
otevře čas ve školním pásmu. Zpět na datum se lze vrátit bez ztráty času.
U vyplněného termínu lze přejít rovnou na čas. Formulář dostane celý termín
až po potvrzení. Pro samotný čas použij `TimePicker`. Oba výběry nabízejí
minuty po pěti a přímé zadání přesné minuty. Celodenní událost používá
pouze `DatePicker`. Výlučný konec vysvětli u výběru.
V detailu zobrazuj soubory přes `RecordAttachments` přímo u obsahu, ke kterému
patří. V dlouhých seznamech používej `AttachmentButton`. Při výběru souborů
použij `AttachmentPicker`, u vlastního editoru zpráv `AttachmentQueue`.
Název, typ a velikost doplňuje v detailu datum připojení. Textové výtahy
a zkrácený obsah vždy označ. PDF zobrazuj lokálně až po otevření náhledu.
Nestahuj soukromé soubory do služeb třetích stran.

Učitelská klasifikační kniha podporuje přímý zápis v buňce: žák, výuka a datum
vycházejí z kontextu tabulky. Běžné přidání nesmí vyžadovat samostatnou stránku.
Datové sloupce nejsou identitou společné práce; takovou vazbu musí dodat API.
Při zápisu se kontext nemění a chyba zachová rozepsanou hodnotu.
Při propojení úkolu a hodnocení rozlišuj aktuální odevzdání a neměnný
pokus. Výběr pokusu ukazuje jeho vlastní text, datum, verzi zadání a přílohy;
aktuální zpětná vazba se nesmí vydávat za zpětnou vazbu ke staršímu pokusu.
Vazba známky je samostatná operace, která nic nezveřejňuje. Odpojení má
povinný důvod a zachovává koncept. Zveřejněná známka odpojení nenabízí.
Při úpravě vazby zamkni výběr pokusu, aby se neztratil rozpracovaný příkaz.

Hodnocení rodiny vždy patří konkrétnímu dítěti. Výběr dítěte má přednost před
filtrem předmětu a data; známky sourozenců neslučuj do stejné karty předmětu.
Každý výsledek zobraz jednou s datem a zpětnou vazbou. Detail obsahuje žáka,
výuku, hodnocené období a stav jako pojmenované textové hodnoty.
`CommandForm submitTone` předává sémantický tón společným `FormActions`;
potvrzení stažení hodnocení používá destruktivní tón a konkrétní sloveso.
`Dialog contentKey` označuje změnu kroku nebo otevřeného dokumentu uvnitř
stejného dialogu. Při změně vrátí obsah nahoru a přesune fokus na nadpis;
běžné načítání ani úprava pole klíč nemění.
`DetailList layout="columns"` zobrazuje kompaktní popsané hodnoty vedle sebe,
s popiskem nad hodnotou; na úzké ploše je skládá pod sebe. Použij jej pro
krátké údaje řádku, například IP a poslední aktivitu relace, bez vnořené karty.
`ResourceManager detailContent` doplňuje do společného detailu obsah vlastníka
agendy. Zachovává standardní shrnutí, akce a editor; nevytvářej druhý obecný
detail jen kvůli doménové kontrole. Doplňkový obsah uvnitř dialogu nepřebaluj
do další karty.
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
V historii zpráv používej `RecordAttachments embedded`. Detail otevírej ve
společném prohlížeči a zachovej polohu čtené zprávy při načtení obrázků.
Ve výsledcích vyhledávání dej do náhledu akci pro návrat ke zdroji.
U vlastních zpráv patří úpravy příloh do nabídky zprávy přes `AttachmentDialog`.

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

Favicon má společný SVG zdroj, PNG variantu, ICO a ikonu pro přidání na plochu.
Adresy ikon obsahují hash SVG, aby změna zdroje obnovila cache prohlížeče;
při změně SVG obnov i rastrové exporty. Dokumentace sdílí veřejné soubory aplikace,
web je přebírá přes `brand:sync`.

### Sklo při přihlášení

`GlassBackdrop` v přihlášení, aktivaci účtu a obnově hesla vychází
z úvodního průjezdu kamery mezi osmi skleněnými vrstvami v teaseru.
Jeden čtvercový výřez skla vychází na šířku z levého dolního rohu.
Na výšku se otočí do pravého horního rohu nad formulářem. Zbytek plochy
zůstává volný. Tyrkysové a limetkové odlesky si zachovávají sytost.
Směrem k okrajům se sklo plynule ztrácí v barvě pozadí. Karta je
uprostřed obrazovky. Podpis ani umístění skla ji neposouvají.

V mobilním Safari na výšku pokračuje sklo pod horní lištu. Dole navazuje
barva stránky bez přidaného prostoru. Posouvá se jen obsah formuláře,
pokud se nevejde na obrazovku. Při zvětšení nebo otevření klávesnice musí
zůstat dostupná všechna pole. Stejné rozložení platí při načítání stránky.

Kamera stojí. Při otevření se jednou pozvolna změní odlesk a vykreslování
se zastaví. Pozadí nereaguje na kurzor ani dotyk. Při omezení
pohybu a bez WebGL zůstává první snímek. Ve vynucených barvách pozadí skryj.

Při úpravě [shaderu](../../../packages/core-web/src/ui/brand/glass-shader.ts)
obnov [snímky skla](../../../apps/web/public/brand/) pro oba motivy.
Vykresli je s `time = 0`. Obě orientace sdílejí stejný soubor.
Po prvním vykreslení plátna musí statický snímek zmizet, aby se hrany
při pohybu nezdvojovaly.

### Sklo v aplikaci

Barevné odlesky patří přihlášení. Rychlá navigace, seznamy možností,
kompaktní nabídky a náhledy profilu používají neutrální povrch
`--surface-floating` a rozostření `--filter-floating`. Text pod nimi nesmí
být čitelný. Při zvýšeném kontrastu, omezení průhlednosti a v prohlížečích
bez spolehlivého rozostření použij neprůhlednou plochu. Pracovní plochy,
kalendář, formuláře a detaily zůstávají neprůhledné v obou motivech.

### Checkbox

`Checkbox` zachovává nativní vstup, asociaci popisku, formulářové chování,
ref a ovládání mezerníkem. Vzhled čtverečku, značky a mezistavu je společný
v jádře; nespoléhej na kresbu konkrétního prohlížeče. Výběr používá hlavní
barvu a její kontrastní popředí, prázdný stav stejný povrch a hranici jako
ostatní pole. Zaoblení se odvozuje od nastavení, ale čtvereček se nemění
na rádio. Popisek je součástí klikací plochy nejméně 44 px a zalamuje dlouhá
slova. Samostatný vstup musí mít přístupný název a dostatečný cíl v obalu.
Fokus, zakázaný stav, neplatná hodnota, částečný výběr, omezený pohyb
a systémový kontrast mají sdílené styly. Ve formuláři nepřepisuj jejich
barvy ani nevytvářej druhou implementaci.

### Přihlášení a obnova přístupu

Jazyk a motiv tvoří první řadu uvnitř karty přihlášení i obnovy přístupu.
Použij `LanguageChoice compact` a vedle něj `ThemeToggle`. V profilu a nastavení
školy použij běžný `LanguageChoice`. Ovladač zobrazuje jen aktuální jazyk,
v nabídce má každý jazyk vlastní název a atribut `lang`. Delší seznamy
automaticky přebírají hledání ze sdíleného `Select`.
Následuje nadpis, formulář a související navigace. Přihlášení
má jednu hlavní 3D akci; druhý faktor se nabídne automaticky až po serverovém ověření hesla,
obnova hesla je textová navigace přes celou šířku formuláře s dotykovou plochou nejméně 44 px.
Výzva ke kódu není chybou hesla. Fokus přejde do pole kódu; návrat
k přihlašovacím údajům vymaže heslo a vrátí fokus na účet.
Podpis s logem zarovnaným na účaří zůstává pod kartou. Na krátké obrazovce musí zůstat
dostupný celý formulář včetně jazykového ovládání.
Pozadí, paleta a vzhled ovládacích prvků vycházejí ze společných zdrojů.

### Společná identita webu, dokumentace a aplikace

Všechny tři povrchy používají stejné logo, písmo a značkové tokeny. Dokumentace
importuje tokeny přímo; veřejný web přebírá jejich kopii a společné styly tlačítek
příkazem `npm run brand:sync -- ../bod` ze svého repozitáře. Generované kopie
neupravuj ručně.

Samostatný titul přihlášení a obnovy účtu používá `--bod-type-page`.
V aplikaci má každá hlavička panelu velikost `--bod-type-section` a proklad
`--bod-tracking-heading`. Zvýrazněné údaje ve vizualizaci, například zkratky
předmětů v rozvrhu, používají `--bod-type-emphasis`. Změna velikosti nadpisu
tak neovlivní rozměry mřížky. Pro podpis v textu použij `<Logo inline />`.
Velké nadpisy
veřejného webu a úvodní stránky dokumentace používají
`--bod-tracking-display`. Marketingový nadpis může být výraznější; pracovní
obrazovka zachovává kompaktní a čitelnou hierarchii.

Pracovní podklady, text a rámečky používají achromatické neutrály. Tabulka
ukazuje výchozí akcent lime v přesné barvě značky `#B9FF08`. Uživatel může
akcent aplikace změnit v nastavení vzhledu.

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
kontrastnější obrys než obsahové plochy.

### Kdy použít akcent

| Účel | Vzhled a komponenta |
| --- | --- |
| Přejít jinam, změnit pohled, otevřít detail nebo filtrovat | Neutrální plocha, text a obrys. Použij `NavList`, `NavigationButton`, `ViewSwitcher`, `ChoiceGroup variant="filter"` nebo `SelectionButton variant="quiet"`. Platí i pro aktivní konverzaci a otevřenou nabídku. |
| Zadat hodnotu, vybrat objekt k úpravě nebo potvrdit volbu v poli | Jemné tónování `--selection-background`, `--selection-text` a `--selection-border`. Použij výchozí `ChoiceGroup`, `SelectionButton` nebo `Select`. V rozvrhu sem patří vybraná hodina při přesunu. |
| Provést hlavní akci nebo zapnout přepínač | Plný akcent `--color-primary` s popředím `--color-primary-foreground`. Vedlejší akce jsou neutrální. |
| Zvýraznit odkaz v textu, aktuální krok, probíhající hodinu nebo průběh operace | Použij `ui-link` s podtržením, `StepProgress` nebo příslušnou vizualizaci. Pro text a tenké ukazatele použij `--color-primary-accessible`. |
| Ukázat najetí nebo fokus | Najetí používá neutrální `--theme-surface-hover`. Klávesnicový fokus používá `--color-ring` i v neutrální navigaci. |
| Sdělit stav | Význam určuje stavová barva. Například nepřečtené zprávy používají `--status-info`, úspěch `--status-success`. |

Barvu výběru určuje sdílená komponenta. Ikona přebírá barvu popisku.
V agendách zachovej stejné role i po změně rozložení pro malý displej.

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
| Rozvržení | sidebar od 232 px podle velikosti textu, sbalený 76 px, obsah 1440/1120 px | Používej aliasy a breakpointy, ne kopie šířek v modulech |
| Tvar | bez zaoblení, výrazné (výchozí), plné | Pole, tlačítka, panely a overlay odvozují poloměr od uživatelské volby |
| Typografie | stránka, sekce, tělo, ovládání, drobný text | Používej role a `rem`; respektuj zvětšení textu |
| Pohyb | `--bod-motion-*` a `--bod-easing-*` | Pohyb navazuje na změnu stavu a respektuje omezení animací |

Pozadí používá `--theme-surface-0`, panel `--theme-surface-100`, druhá úroveň
`--theme-surface-200` a překryv `--surface-elevated`. Pro najetí použij
`--theme-surface-hover`, pro výběr `--selection-*`, pro fokus `--color-ring`
a pro nedostupný povrch `--surface-disabled`. Stavové barvy
`--status-success`, `--status-warning`, `--status-destructive` a `--status-info`
vždy doplň významem v textu. Text a rozestupy se řídí rolemi `--bod-type-*`
a škálou `--bod-space-*`. Vrstva překryvu se volí podle `--layer-*`.

### Časování a přechody

| Token za předponou `--bod-motion-` | Čas | Použití |
| --- | --- | --- |
| `instant` | 85 ms | najetí na ovladač a odeznění předchozího výběru |
| `fast` | 140 ms | zvýraznění nové volby, barva a krytí |
| `control` | 180 ms | přepínač a volba v navigaci |
| `surface` | 220 ms | dialog, rozbalení sekce, přechod na detail |
| `sidebar` | 260 ms | společná změna šířky navigace a obsahu |
| `spatial` | 320 ms | příjezd zásuvky od okraje |

U záložek, voleb i řádků seznamu nech zvýraznění prolnout přímo na původním
a novém prvku. Pozadí při přepnutí zůstává uvnitř obou prvků. Ikona modulu
mění barvu současně se svým podkladem kvůli kontrastu. Společné časování
určuje `motion.css`. `useActiveNavigation` posouvá řadu jen o vzdálenost
potřebnou k odkrytí vybrané položky. Viditelná položka zůstává pod kurzorem.

U nabídky stačí krátké prolnutí s posunem o polovinu nejmenší mezery
od spouštěče. Text při otevření nemění velikost. V rychlé navigaci
a seznamech možností určuje aktivní řádek `data-highlighted`. Při ovládání
šipkami nesmí kurzor zvýrazňovat další řádek. U dotykového ovládání se
po zvednutí prstu zachová pouze skutečný výběr.

Pro jednorázový pohyb použij `playMotion`.
Při prvním zobrazení nespouštěj přechod stránky. Vstup a výstup používají
křivky `enter` a `exit`. Pružina tlačítek v `button-interactions.ts` pohybuje
čelní vrstvou i obsahem nad pevnou hranou. Zachovej zdvih a hloubku v `em`.
Pohyb nesmí zdržovat navigaci ani podmiňovat dostupnost akce.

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
    ├── volitelná horní lišta s podstránkami aktuální agendy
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
Horní lišta agendy obsahuje pouze navigační záložky. Prázdná lišta se skryje.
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
`PanelHeader` patří přímo do panelu. Panel s vnitřním odsazením a hlavičkou
automaticky skládá obsah pod sebe s mezerou `--section-gap`. Vlastní rozložení
panelu má přednost. Pro vnořený řádek v kartě nepoužívej další plný panel bez
důvodu, aby hierarchie povrchů zůstala čitelná.

Filtry, související seznam a jeho akce tvoří jeden obsahový celek uvnitř
společného panelu. Načítání, prázdný výběr a chyba zůstávají ve stejném panelu;
přechod mezi stavy nemění rámování stránky. Samostatnou kartu přidej pro
samostatný úkol, ne pro každý stav seznamu. Výběrové akce patří k seznamu,
ne do oddělené plovoucí karty.

Seznamy běžných záznamů používají `RecordRow` a `ui-plain-list`: nadpis,
skupina metadat a související akce mají společnou typografii a odsazení.
Pokud celý řádek otevírá jediné místo, předej `open={{ href, label }}`
pro odkaz nebo `open={{ onClick, label }}` pro místní detail. Přístupný
název spojuje lokalizovanou akci s názvem záznamu. Do takového řádku
vkládej jen čtecí obsah. Řádek s dalšími ovladači používá `actions`.
Pro těsně související obsah v přehledu má `ui-stack` volbu `data-compact`,
která zkrátí mezery na polovinu a ponechá vnější odsazení panelu.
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

### Šířka pracovní plochy a pořadí podkategorií

Šířku, okraje a odsazení určuje `ModuleLayout`. Běžné stránky a nastavení
používají výchozí režim. Široké přehledy, tvorba rozvrhu a suplování používají
`wide` a respektují uživatelovu volbu šířky. Souvislé pracovní plochy zpráv
a prohlížení rozvrhu používají `workspace`. Stejný režim zachovej při načítání.
V agendě nepřepisuj šířku stránky, její odsazení ani rámeček panelů.

V horní liště jsou hlavní záložky agendy. Pod nimi dodržuj pořadí
**nadpis sekce, podkategorie, filtry, obsah**. Nadpis pojmenovává společnou
sekci, například Třídy a žáci. Název konkrétního seznamu patří k jeho řádkům.
Samostatná `SubNavigation` vykreslí nadpis z `label` a odkazy v jednom
panelu. V existujícím panelu ji vlož přímo pod `PanelHeader` nebo
`StepProgress`. Při jediném dostupném cíli se podkategorie skryjí.
Stejné pořadí platí pro místní přepínač pohledů v detailu záznamu.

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

Správa přístupů zůstává v horní navigaci nastavení. Účty, role a záznamy
změn jsou podkategorie správy přístupů podle oprávnění. Každý seznam sdružuje
nadpis, hledání, filtry, řádky a stránkování v jednom `Panel`.

V historii pojmenuj akci tak, aby jí uživatel rozuměl i bez technických údajů.
Modul může přes `access.audit-titles` přiřadit kódům událostí překlady
typu `MessageReference`. U ostatních událostí se použije název evidence a operace.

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
| Zahájení úkolu z přehledu nebo prázdného stavu | `ButtonLink` | 3D výzva k akci se sémantikou odkazu |
| Návrat, alternativní cesta, přechod na související záznam | `NavigationLink` pro adresu, `NavigationButton size="default"` pro místní změnu pohledu | Plochý ovladač s textem a shodnou plochou pro kliknutí |
| Přechod z hlavičky přehledu do celé agendy | `SectionLink` | Textový odkaz se šipkou vpravo |
| Otevření konkrétního záznamu | `RecordRow open` | Jeden cíl přes celý řádek, šipka a viditelný fokus |
| Výběr jedné hodnoty nebo záznamu | `ChoiceGroup`, pro dlouhý seznam `Select` | Plochá volba s trvalým označením; nativní rádio a ovládání šipkami |
| Výběr manipulovatelného prvku plátna | `SelectionButton` | Plochý stisknutý stav; zachovává přetahování a klávesnicový fokus, sdílí vzhled s `ChoiceGroup` |
| Nezávislý filtr nebo výběr více položek | `Checkbox` | Zaškrtnutý stav, například víkend nebo jen vybraní žáci |
| Okamžité zapnutí preference | `Switch` / `SwitchField` | Stabilní přepínač; například omezení animací |
| Přechod mezi sekcemi | `NavLink`, `ViewSwitcher`, textový odkaz | Plochá navigace, aktivní položka zachovává rozměry |
| Stránkování, posun dne, zoom plátna, úchyty, zavření oznámení a ovládání shellu | `NavigationButton` | Plochý ovladač; `icon` pro samotnou ikonu, `default` pro text |

Pro motiv, barvu, hustotu, šířku, písmo a rohy používej ploché volby.
Samostatné preference ovládají přepínače. Obnovení všech voleb vzhledu
a přístupnosti patří do poslední sekce stránky. Použij vedlejší 3D tlačítko
s varovným tónem. Ve výchozím stavu ho deaktivuj. Před obnovením vysvětli
rozsah změny v potvrzovacím dialogu.

Pro výběr aktivní role, hodiny v deníku a úvazku v zásobníku použij `ChoiceGroup`.
Ikona a krátký popisek tvoří společně vycentrovanou skupinu se stálou mezerou;
text se neroztahuje mezi ikonu a okraj. Plnou šířku využívá pouze bohatý obsah
předaný přes `content`; svislý seznam používá `layout="list"`.
Výběr akcentové barvy používá `layout="grid"`: nejvýše čtyři stejně široké
sloupce, které se podle dostupného místa a velikosti textu zredukují.
Poslední položka zachovává šířku buňky a neroztahuje se přes zbylý řádek.
Výchozí `SelectionButton` patří jednotlivým manipulovatelným prvkům plátna,
například přetahované učebně. Pro řádek seznamu, který vybírá otevřený detail,
použij `SelectionButton variant="quiet"`. V klidu je průhledný, při výběru má
neutrální obrys a `aria-pressed`. Položce představující hodnotu v nabídce
patří `variant="row"` s akcentem na vybrané hodnotě. Mezi řádky použij
`ui-selection-list`.
Pro běžnou množinu hodnot použij rádio nebo checkbox. Plátno si může kreslit
doménovou vizualizaci, ale nesmí přebarvovat společný vybraný stav ani přidávat
vlastní 3D konstrukci.

V jedné současně dostupné skupině akcí je nejvýše jeden `primary`. V seznamu
záznamů mají detail, úprava a odstranění prioritu `secondary`; vytvoření patří
do hlavičky a může být `primary`. V potvrzovacím dialogu je potvrzení `primary`
a zrušení `secondary`. Barva vyjadřuje význam, nikoli prioritu: červené
odstranění v řádku nemusí soupeřit s hlavní akcí stránky. Běžné uložení zůstává
značkové, schválení a podpis používají `success`, riziková změna `warning`,
detail `info`, odstranění a zamítnutí `danger`.

### Akce

Na přihlášení je odeslání formuláře hlavní 3D akce. Odkazy na aktivaci,
obnovu hesla a návrat k přihlášení jsou ploché. Stejně vypadá přechod
na zadání kódu. Samotné potvrzení aktivace je opět hlavní 3D akce.
Totéž platí pro návraty z detailu, stránkování a zrušení filtru v modulech.
Zahození úprav patří do `CancelButton`, protože mění rozpracovaná data.

`Button` a `ButtonLink` sdílejí styly `ui-button`. Pro plochou navigaci
Používej `NavigationLink` a `NavigationButton` bez přímého nastavení tříd.
Tlačítko `ButtonLink` použij pro jednu jasnou další činnost v kartě nebo
prázdném stavu. Plochý `NavigationLink` použij pro alternativní cestu,
detail záznamu, související obrazovku a nastavení účtu. Ve formuláři ponech
jedno hlavní 3D tlačítko pro odeslání. Odkaz na aktivaci účtu, obnovu hesla
nebo návrat k přihlášení zůstává plochý. `NavigationButton` otevírá místní
pohled nebo maže filtr. `Button` provádí změnu dat. Destruktivní akci dej
varovný tón a popiš její dopad.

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

U krátkého formuláře použij `FormFeedback` na místě úvodní nápovědy.
Při chybě se změní sdělení a zvýrazní se příslušná pole. Připoj je ke
sdělení přes `aria-describedby`. Nápověda drží místo i při zalomení,
delší chybu nech celou přečíst. Při opravě hodnoty odstraň neplatnou chybu.

U ukládání předávej konkrétní chybu do `SaveStatus` ve `FormActions`.
Stejnou zprávu neopakuj v samostatné kartě. Text tlačítka během odesílání
ponech stejný, aby při zobrazení indikátoru zůstaly jeho rozměry zachované.

Rám dialogu se neposouvá; používá `overflow: clip`. Posuvný obsah vlastní
`.dialog-content` a případná dlouhá patička vlastní samostatné posouvání.
Fokus ani přechod ke kroku nesmí odsunout hlavičku a závěrečné akce mimo rám.
Průvodce předává změnu kroku přes `Dialog.contentKey`, který obnoví fokus
a začátek vnitřního obsahu. `overflow: hidden` by umožnilo i programatické
posunutí rámu, například při zaměření prvku; rozdíl popisuje
[CSS overflow](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overflow).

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
Mezi sousedními položkami s vlastním zvýrazněním ponech alespoň
`--bod-space-1` (4 px). Pro seznam voleb použij `ui-selection-list`, pro akce
`ActionMenu`. V ohraničené nabídce nebo liště dodrž stejný odstup i od okraje.
V pevných mřížkách kalendáře a emoji odsaď jen pozadí zvýraznění, aby zůstala
zachovaná dotyková plocha 44 × 44 px a souvislý výběr období.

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
přes ověřování relace i načítání katalogu. Funkce `applyAppearance` nastaví
před prvním vykreslením i při změnách v účtu stejné atributy vzhledu,
včetně šířky navigace, hustoty a velikosti textu. Katalog a relace se načítají souběžně, stejně
jako samostatné frontendové vstupy modulů.

`Skeleton` je adaptér nad [react-loading-skeleton](https://github.com/dvtng/react-loading-skeleton).
Přebírá typografii svého okolí; varianty `text`, `title`, `badge`, `control`
a `block` používají společné tokeny. Varianta `avatar` má stejné kruhové
rozměry jako `Avatar`. Komponenta vlastní načítací i hotovou
podobu, takže změna jejího rozložení platí pro oba stavy. Skeleton se zobrazí
hned, bez další fáze s prázdným obsahem. Pohyb respektuje systémové i účtové
omezení animací. U husté mřížky nastav na načítanou oblast
`data-skeleton-group={pending || undefined}`. Celá oblast se objeví jedním
přechodem a každá buňka si zachová své rozměry.

Při obnově ponech dostupná data viditelná. Pro krátký návrat ke stejnému
seznamu lze použít `recentListOptions`, pokud klíč dotazu zahrnuje celý
rozsah dat i filtry a změny záznamů seznam zneplatní. U živých výsledků
a citlivých detailů urči čerstvost podle dané agendy.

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

### Když se obsah nenačte

Chybu jedné části zobraz přes `ErrorState` přímo u dotčených dat. Ponech
ostatní části stránky i rozepsané hodnoty dostupné. K vysvětlení přidej
`onRetry`, pokud lze operaci bezpečně zopakovat. Zobraz jen přeloženou
příčinu. Technický výpis z načítání modulu do rozhraní nepatří.

Pokud chybí celá stránka, použij `RecoveryPage` přímo v hlavní ploše.
Stavy `load` a `render` nabízejí opakování. Pro neznámou adresu použij
`not-found`, pro chybějící oprávnění `forbidden`. Oba nabídnou přehled
a dostupnou rychlou navigaci. Ověření účtu před vstupem do aplikace
patří do `AuthFrame`.

### Načítání agend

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

## Kontextové nabídky

Pravé tlačítko a klávesy Shift+F10 nebo Menu zpřístupní akce konkrétního
záznamu. `RowActions` u řádků a záhlaví používá stejné akce jako viditelná
tlačítka. Vlastní povrch označ pomocí `{...contextSurface}` a jeho nabídku
pomocí `<ActionDropdown contextual lazy>`. Na jeden povrch patří jediná
takto označená nabídka. Vnořený záznam obsluhuje vlastní akce.

Zachovej viditelnou cestu pro dotyk a stejné kontroly oprávnění. Nabídka
se otevře u kurzoru nebo u prvku s fokusem. Escape vrátí fokus a posun
okolní stránky nabídku zavře.

Kliknutí uvnitř označeného textu přidá do nabídky akcí kopírování výběru.
Výběr v jiném záznamu nabídku neovlivní. U webových odkazů nabídni
kopírování adresy a otevření v nové kartě. Mimo záznamy použij nabídku
stránky s rychlou navigací. Vstupní pole, média a stahování ponech
prohlížeči. Shift s pravým tlačítkem zachová nabídku prohlížeče.

## Navigace a pohyb

Globální navigace žije v postranním panelu. Horní lišta pracovního modulu nabízí
jeho podstránky a vlastní pracovní nástroje. Prázdná lišta nezabírá místo.
Na telefonu má shell vlastní stálou hlavičku s názvem aktuální agendy, vstupem
do menu a účtu. Záložky na telefonu a tabletu tvoří jeden posuvný řádek;
aktivní záložka se odhalí při změně sekce i šířky. Rozsáhlá agenda člení evidence do pojmenovaných kategorií přes
`ResourceWorkspace navigationGroups`. Kategorie zůstávají v horní navigaci;
jejich konkrétní podstránky používají společnou `SubNavigation` na začátku
obsahu. Nastavení i Třídnice používají pro hlavní podstránky `NavList`.
Správa přístupů a správa třídnice používají pod nadpisem sekce `SubNavigation`.
Pokud hlavní navigaci dodává rodičovská obrazovka, evidence
nesmí registrovat další řadu do horní lišty. Navigace mezi URL jsou odkazy;
`ViewSwitcher` je určený místnímu přepnutí zobrazení, ne náhradě odkazové
navigace. Výběr stavu omluvenky je filtr a zůstává `ChoiceGroup`, nevytváří
další úroveň navigace.

Postranní navigace v obou šířkách, horní záložky, podkategorie i místní
přepínače pohledů sdílejí neutrální podklad a jemný obrys celé aktivní položky.
Ikona přebírá barvu textu a při výběru zachovává tloušťku tahu. Stejný vzhled
mají filtry a volby rozsahu zobrazení přes `ChoiceGroup variant="filter"`.
Při nedostatku místa se posouvají v jednom řádku a vybraná volba zůstává vidět.
Volby měnící ukládané údaje zachovávají výchozí akcent nebo stavovou barvu.
`SubNavigation` využije stávající panel nebo vytvoří jeden panel s nadpisem sekce.
`ViewSwitcher` v detailu záznamu patří do panelu se záhlavím záznamu.
Všechny tři úrovně zachovávají nastavení uživatele.
Při šířce navigace pod 49 rem se záložky posouvají uvnitř vlastní řady.
Rozhoduje prostor pro záložky i při zvětšení písma. Druhá úroveň se nevkládá do hlavní horní
lišty ani se na mobilu neslučuje do seznamu všech evidencí. Seskupení definuje agenda. Každá kategorie deklaruje vlastní stálou ikonu;
nepřebírá ikonu právě vybrané podkategorie. Ikona pojmenovává význam, nikoli
aktuální výběr. V jedné navigační řadě mají odlišné cíle rozlišitelné symboly.
Stejný cíl zachovává stejnou ikonu v horní navigaci i v nabídce účtu;
metadata účtu poskytuje společný `useAccountNavigation`. Globální a
lokální navigace zůstávají vizuálně odlišné. Záložky zachovávají stejnou tloušťku
písma před výběrem i po něm.
Aktivní položka nemění rozměr tak, aby sousední obsah poskočil. V hlavičce
sidebaru je ovladač sbalení vlevo a logo vpravo. Při sbalení se logo skryje.
V širokém sidebaru sdílí účet a zvonek jeden spodní řádek. Ve sbaleném pruhu
je zvonek těsně nad účtem. V obou případech přímo otevře náhled oznámení.
Telefon má stejný náhled v globální hlavičce. Sbalení lze nastavit také ve
vzhledu účtu. Volba se ukládá společně s ostatními preferencemi. Ikony při
přechodu zachovávají vodorovnou pozici a popisky mizí bez zalamování. Profilový
ovladač ve spodní části otevírá nabídku účtu, nastavení motivu a odhlášení.
Používá vzhled navigace bez pružinového stisku. Tablet automaticky využívá pruh
ikon bez přepsání desktopové preference. Telefon má menu přes celou šířku,
s úplnými popisky a přímým vstupem do účtu bez vnořené nabídky. Menu má jednu
posuvnou oblast; zavření zůstává dosažitelné i na krátkém displeji. Všechny
režimy respektují bezpečné okraje displeje. Menu přijíždí zleva. Zavření ihned uvolní
modalitu a vrátí fokus. Během výstupního přechodu je obsah neaktivní.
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
Používej ho také pro přípravu zadání, aktivit a školních formulářů:
obsah, podmínky doručení a závěrečná kontrola jsou samostatné úlohy.
Krátké úpravy jednoho údaje nepotřebují průvodce. Podkategorie uvnitř
kroku používají `SubNavigation`. `ViewSwitcher` zůstává pro alternativní pohledy.

Zapnutí dvoufázového ověření vede od hesla přes propojení aplikace k uložení
záložních kódů. QR kód vykresli v prohlížeči. Ruční zadání klíče nabídni jako
alternativu ve stejném kroku. Po aktivaci se zobrazí záložní kódy v `AuthFrame`,
protože server ukončí přihlášení na všech zařízeních.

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

Formulářové průvodce skládá `CommandForm steps`. Agenda dodává název,
platnost a obsah kroku; společná komponenta vlastní přechody, návrat,
fokus, patičku a ochranu rozepsaných hodnot. Přechod neukládá na server.
Příkaz se odešle až po kontrole v posledním kroku. Závěrečný souhrn ukazuje
skutečné zadané hodnoty a odlišuje koncept od následného zveřejnění.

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

`modules/timetable/web/src/grid/components/TimetableGrid.tsx` vlastní mřížku pro čtecí rozvrh
všech rolí i editor rozvrháře. Dny jsou v řádcích, hodiny podle zvonění ve
sloupcích; číslo hodiny se nikdy neodvozuje z dostupných hodin uživatele.
Prázdné hodiny zůstávají viditelné. Buňky mají přirozenou výšku podle obsahu, bez čtvercových dlaždic
a přepínání hustoty. Týdenní tabulka vyplní dostupnou šířku bez vodorovného
posouvání. Čtecí rozvrh využije také zbývající výšku pracovní plochy: volný
prostor se rozdělí mezi řádky. Delší obsah posouvá stránku, nikoli vnitřní
oblast rozvrhu s vlastní omezenou výškou. Pokud se všechny sloupce nevejdou v čitelné šířce (také při zvětšení
textu), stejná data se automaticky zobrazí jako seznam hodin vybraného dne,
včetně volných oken. Výběr dnů se zalamuje bez vodorovného posouvání. Obě zobrazení používají
stejný renderer obsahu buňky. Denní pohled ukazuje číslo a čas hodiny vlevo,
v úzkém prostoru nad hodinou. Pod plným názvem předmětu následuje skupina,
příjmení učitele a vpravo učebna. Volná hodina má úsporný řádek, celý volný
den jediný popisek. Výběr dne používá krátké názvy s datem.

`TimetableLesson` v týdenním přehledu centruje zkratku předmětu nad příjmením
a řádkem se skupinou a učebnou. Hodiny jednoho dne tvoří souvislý řádek.
V týdenní mřížce pokračuje podklad volných hodin pod zaoblenými konci
výukových bloků. Svislá linka odděluje jen sousední obsazené hodiny.
V editoru zůstává každé volné místo samostatným cílem pro umístění hodiny.
`TimetableCell` v editoru i ve zveřejněném rozvrhu rozhoduje, zda lze sdílet
nadpis. Vyžaduje shodu identifikátorů předmětu v jediném časovém poli.
Každá skupina si zachovává vlastní ovládání a detail. Pro různé předměty,
změny, zrušení, upozornění, uzamčení nebo odlišnou platnost ukaž každou
hodinu celou. V denním pohledu patří čas do společného sloupce, dvojice
skupin pod společným názvem vedle sebe, pokud to šířka dovolí.
Neopakuj jméno vybraného učitele ani číslo vybrané
učebny. Plný název předmětu patří do denního pohledu a do detailu hodiny.
Metadata začínají na stejné úrovni i v řádcích se změnou výuky. Celé jméno
zůstává v detailu a přístupném názvu hodiny. Běžné atributy používají
`ValueText`; tónované štítky mohou doplnit stav konkrétní hodiny. Buňka nemá
vlastní kartu ani obrys a celá otevírá detail hodiny. Výběr, zamčení, změna či kolize používají
stejné stavy napříč rolemi. Oprávnění určují dostupné akce; žádná role si
nekreslí vlastní kartu nebo tabulku. Styly těchto dvou komponent jsou pouze
v `modules/timetable/web/src/grid/grid.css`. Plánovací návrhy umístění zůstávají odpovědností
editoru, nikoli novou vizuální implementací rozvrhu.

Čtecí rozvrh využívá celou pracovní plochu. `ScheduleToolbar` spojuje posun
o den či týden, návrat na dnešek, přímou volbu data a přepnutí mezi skutečnou
výukou a zveřejněnou šablonou. Výběr rozvrhu vychází z přístupných hodin.
Oblíbené a poslední volby uchovávej pro každý účet zvlášť jako identifikátory.
Zvýraznění shod zachová všechny pozice. Při načítání nového období nikdy
nezobrazuj hodiny předchozího období pod novým datem.

Page Up a Page Down posouvají období, Alt+T vrací dnešek a Alt+S otevírá
dostupný výběr rozvrhu. Šipky mezi hodinami přesouvají fokus. Zkratky nesmí
přebírat ovládání formulářů a otevřených nabídek. Hodiny školy zobrazuj pouze
během výuky nebo přestávky ve skutečném rozvrhu.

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
Ruční editor používá stejné rozložení hodin jako zveřejněný rozvrh.
Na úzkých obrazovkách přepínej plátno a výuku k umístění pod společným
výběrem třídy. Výběr úvazku vrátí uživatele přímo k volbě času.
Nezmenšuj písmo ani nezalamuj kódy, aby se údaje vešly do dvou řádků. Osu dnů
lze zkrátit lokalizovanou zkratkou při zachování plného přístupného názvu.
Obsazená buňka nemá další řádek s tlačítkem plus. Bez zvolené výuky otevře
hodina detail; po zvolení výuky otevře kliknutí na cíl náhled umístění.
Plátno smí růst podle hodin. Mřížka se posouvá se stránkou a nemá vlastní
posuvník. Na široké obrazovce zůstávají nástroje výuky dostupné vedle ní.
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
Náhled a tisk sdílejí jediný renderer. Do okna nejprve vměstnej celou
stránku, měřítko pro čtení nemění měřítko tisku. Název vybrané třídy
v hodinách neopakuj, označení podskupiny zachovej. Tiskový dokument používá světlé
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

`DetailHeader` odděluje identitu od stavu a vedlejších metadat. V `DetailList`
je menší popisek vždy nad hodnotou. Údaje oddělují rozestupy, linka patří
mezi celé sekce. Při šířce obsahu od 27 rem se vedle sebe vejdou dvě pole.
Pro krátké dvojice jako třída a učebna použij `layout="pairs"`, který obě
pole skládá pod sebe až pod 15 rem. Poznámku, adresu nebo dlouhé jméno
rozlož přes oba sloupce pomocí `fullWidth`. Jednotlivé údaje neobaluj kartami.

Detail výuky, omluvenky a obecného záznamu používá stejné `DetailList` a
`DetailSection`; v dialogu nevytvářej další karty jen pro každý nadpis.
Krátké detaily u spouštěče používají `Popover size="detail"`. Pokud hodnota
otevírá související rozvrh, odkazuj přímo z ní. Datum a čas patří pod název
hodiny, stav zápisu stojí vedle nich, pokud se vejde.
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
Člověk může mít více školních rolí a fungovat i bez přihlašovacího účtu.
Školní vazby používají `person_id`, matrika vlastní ID záznamu a přihlášení
i zprávy ID účtu. Při výběru člověka ze seznamu účtů označ pole
`referenceKey: "person_id"`. Chybějící ID osoby nikdy nenahrazuj ID účtu.
Názvy osob, tříd a uživatelem napsané texty se automaticky nepřekládají.

Přeložené části používají společný i18next runtime v `@bod/core`. Core vlastní
obecné texty; agenda registruje vlastní jmennou oblast a slovníky `cs`/`en`.
Texty vyhodnocuj při vykreslení, aby se změna jazyka projevila bez obnovení
a bez ztráty rozepsaného formuláře. Nepoužívej přeložené texty jako identifikátory.
Přístupné názvy, chyby, navigace a potvrzení se překládají společně s obsahem.

## Identita a profilová fotografie

Řádek osoby používá `ProfilePreview`, rozšířená karta `ProfileCard`.
Samostatný náhled osoby otevírej v `Popover size="profile"`. Vysoká karta
má uprostřed fotku a pod ní jméno. V nízkém okně se fotka a jméno vejdou
vedle sebe. Hlavní akce patří do `actions`, související rychlé akce drž
pohromadě v `page-actions`. Ikonám vždy přidej přístupný název a popisek.
Uživatelské jméno předávej jako `username`, roli jako `detail`.
Zobrazuj pouze údaje, které uživatel smí číst. Kontakty ze správy přístupů
nepatří do běžného chatu. `AccountMessageAction` nabízí soukromou zprávu
přes rozšíření komunikace. Bez modulu, oprávnění nebo u vlastního účtu akci skryje.
Po otevření konverzace tímto tlačítkem přesuň kurzor do pole zprávy.
V hlavičce soukromé konverzace tvoří jméno a avatar jedno tlačítko.
Na úzké obrazovce musí zůstat jméno dostupné i po skrytí avataru.

`ProfilePreview` skládá avatar, jméno a dostupný doplňující údaj v náhledech
osob. Náhled účtu, příjemce i účastníka používá stejnou typografii a nechává
delší údaje zalomit. V sidebaru má jméno i role po jednom řádku, aby účet
držel výšku při změně šířky. Celý text je v nabídce účtu, tooltipu a
přístupném názvu tlačítka. Ve sbaleném sidebaru zůstává vidět avatar.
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

## Zápis do klasifikační knihy

Řádek představuje žáka, sloupec den hodnocení. Datum zápisu určuje
první sloupec. Starší známky zůstávají dostupné. Více známek ze stejného
dne patří do stejné buňky. Na úzké ploše jsou data u hodnot daného žáka.

Pro krátkou úpravu v tabulce použij `DataTable` s `rowDetail`. Formulář
se otevře pod příslušným řádkem přes dostupnou šířku, takže se nezmění
šířky sloupců. Husté matice mohou použít `compact`. Velikost dotykových
cílů zůstává stejná. Rychlý zápis známky ukládá koncept. Tlačítko pro
pokračování uvádí jméno dalšího žáka. Podrobné hodnocení má vlastní postup.

Váha je vidět u známky i v detailu. Samostatný zápis začíná s váhou 1.
Při pokračování na dalšího žáka zůstává stejná váha až do ukončení série.
U společného zadání přebírají známky jeho váhu a datum. Standardní
škála 1 až 5 má číselný převod. Pokud převod chybí, detail vysvětlí
nezapočítání do průměru. Oprava staršího záznamu vyžaduje výslovný výběr
a důvod. Vážený průměr a zahrnuté známky zobrazuje klient podle odpovědi API.

## Pracovní plocha komunikace

Soukromou zprávu začni vyhledáním člověka a otevřením konverzace, bez
formuláře s typem konverzace a potvrzení příjemce. Stejný adresář lidí
je dostupný z hlavního hledání i nové konverzace. Existující soukromý chat
vrací server; frontend nesmí vytvářet vlastní odhad deduplikace podle jmen.
Skupinový chat má samostatný formulář pro název a členy. Kartu osoby otevře
aktivace avataru u zprávy, řádku účastníka nebo ikony v adresáři. Sdílí
`ProfileCard` a přímý vstup do zpráv. Zobrazuje jen údaje dostupné pro
daný kontext, například roli v týmu a datum přidání. Vedlejší akce otevře
hledání s předvybraným autorem. Klávesnice a dotyk používají stejný postup
jako myš.

Konverzace používají `MasterDetail`. Adresář a historie mají stejný povrch
a společnou hranu. Místo pro akce řádku je rezervované i bez najetí myši.
Psaní do hledání filtruje chaty a osoby. Enter nebo lupa vedle pole hledá
stejný výraz v obsahu zpráv. Při psaní se poloha filtrů nemění.

Krátká historie začíná u editoru zpráv. Účastníci, připnuté zprávy, soubory
a nastavení jsou v postranním panelu dostupném z hlavičky chatu.
Ve výchozím stavu je zavřený. Na široké ploše se sloupce přizpůsobí
jedním přepočtem, aby se text během animace opakovaně nezalamoval.
Na úzké ploše panel přijíždí zprava pomocí `--bod-motion-sidebar`
a `--bod-easing-sidebar`. Dočasně nahradí historii a zachová viditelný
návrat. Skrytý panel ani překrytá historie nepřijímají fokus.
Vlákno a hledání využívají stejný prostor. Nabídky vyhraď méně časté správě,
nikoli běžné navigaci, která se na obrazovku vejde. Akce jednotlivé zprávy
zůstávají dostupné klávesnicí i dotykem a nemění rozměry historie.

Pravidlo karet se nevztahuje na celou souvislou pracovní plochu. Chat,
editor či jiná plocha s vlastní navigací a dlouhou prací potřebuje navázat
na shell bez vnější karty, zaoblených rohů, odsazení a omezení šířky stránky.
Pro tento případ použij `ModuleLayout variant="workspace"` a
`MasterDetail variant="workspace" fill`. Běžný přehled nebo nastavení
zůstává stránkou s kartami; tato výjimka neznamená odstranit karty všude.

Pracovní plocha odděluje sloupce hranami, ne mezerami mezi kartami.
Používej `WorkspaceHeader` pro zarovnané hlavičky, pevně dostupné akce
a dlouhý název s výpustkou a celým textem v atributu title. Uvnitř použij
`Panel surface="plain" padded={false}` jako sémantický panel a odsazuj
jeho vlastní obsah. Samostatnou úlohu, například vytvoření týmu, vlož
do `WorkspaceDocument`: posouvá svůj obsah a zachová čitelnou šířku
formuláře. Navigace ani rozměry pracovní plochy při přechodu na formulář
neskáčou. Hlavní historie, navigace a dlouhý formulář mají vlastní posouvání;
ovládání se nesmí ztratit za hranou obrazovky. Vzhled těchto variant vlastní
core, agenda pouze rozmísťuje svůj obsah.

Vedlejší vlákno se zobrazí současně s historií jen při dostatečné skutečné
šířce obsahu. Nestačí kontrolovat viewport: prostor mění sidebar, velikost
textu i navigace agendy. Při nedostatku místa vlákno nahradí historii
a zachová návrat. Dlouhá jména, soubory a akce nesmějí zvětšit šířku sloupce.

Hlavička konverzace obsahuje název a její ovládání. Neopakuje popis typu
konverzace ani návod k odesílání u každého editoru. Editor může používat
přístupný název místo viditelného štítku, když jeho účel vysvětluje kontext
a placeholder. Přílohy zůstávají u editoru, odeslání na jeho konci.
Správa týmu patří do jeho nabídky; vytvoření kanálu zůstává u seznamu kanálů.
Výběr týmu a návrat do seznamu jsou přímo dostupné v navigaci, nikdy skryté
v nabídce správy. Soubor, fotka a oprávněný školní záznam používají jednu
nabídku „Přidat ke zprávě“ u editoru. Běžné přílohy a doplňující akce uvnitř
zprávy mají ploché ovladače; nepoužívej zde další 3D CTA.

Hledání zpráv není samostatnou kategorií. Lupa u historie otevře hledání
v konkrétní konverzaci; lupa u seznamu hledá napříč zprávami. Výsledky se
otevřou vedle historie, na úzké ploše ji dočasně nahradí. Otevření výsledku
zobrazí serverový kontext zprávy a hledání zavře.

Pro odkazy v uživatelském textu použij sdílený `InlineText` nebo
`TextContent linkify`. Podporují explicitní HTTP/HTTPS adresy, zachovávají
interpunkci mimo odkaz a nepřevádějí HTML na DOM. Vzhled `ui-link` používá
společný kontrastní token a podtržení; nepřebarvuj odkazy v CSS agendy.

Soukromé chaty, skupiny a kanály používají `MessageBubble` s `variant="plain"`
ve společném sloupci. Ikony rychlých akcí na úzké ploše patří do řádku
s autorem, aby měl text pod ním celou šířku. Odpověď může
uvnitř ukázat krátkou citaci původní zprávy jako přímo volitelný řádek.
Při úpravě bublinu nahradí víceřádkový editor přes dostupnou šířku historie;
velikost původní zprávy ani prostor rezervovaný pro rychlé akce ho neomezují.
U navazujících zpráv stejného autora ve stejné minutě neopakuj viditelný čas
ani prázdný řádek hlavičky. Nová minuta, autor nebo den čas znovu zobrazí.
Každá zpráva si zachová vlastní sémantické time/dateTime a čas v tooltipu;
označení úpravy nebo připnutí se tím nesmí schovat.

Pro rychlé akce zprávy použij vodorovný `ActionMenu` s volbou `compact`.
Velikost ikonových tlačítek i výšku řádku s časem řídí `--bod-layout-inline-action`.
S myší začíná na 32 px, na dotykových a kombinovaných zařízeních zůstává 44 px.
Navazující zprávy stejného autora nepotřebují další mezeru mezi řádky.
Odstup ponech při změně autora a mezi přílohami.

Reakce pod zprávou používají `ReactionButton` s klikací plochou alespoň 44 px.
Stisk a potvrzení animují jen symbol. Počet i vlastní výběr pocházejí
z API. Další stisk aktivní reakci odebere. Při odstranění posledního výskytu
se fokus vrací na výběr reakcí u stejné zprávy.

Výběr reakcí je přímo u zprávy i na dotykové obrazovce. Široká lišta navíc
nabízí palec a srdce jedním kliknutím. Jeden `Popover` obsahuje pět rychlých
reakcí a vyhledávání ve sdíleném `EmojiPicker`. Rychlé volby jsou vždy na
okraji u spouštěče. Šipky přepínají volby, Tab přejde na hledání a Escape
výběr zavře. Hledání při otevření nevyvolá softwarovou klávesnici.

`EmojiPicker` podporuje znaky dostupné v systému zařízení.
Používá neostylovanou virtualizovanou mřížku [Frimousse](https://frimousse.liveblocks.io/),
vzhled ovládání vlastní core. Data Emojibase a české názvy CLDR jsou součástí
sestavení a načtou se až při otevření plného výběru. Výběr nesmí za běhu
stahovat data z externího CDN. Hledání podporuje české i anglické výrazy,
diakritiku i její vynechání; varianty odstínu pleti, složené emoji a vlajky
zůstávají celými Unicode řetězci. Nejde o nahrávání vlastních obrázkových emoji.

Odpověď a výběr reakce patří mezi rychlé akce zprávy. Nabídka úprav používá
`ActionDropdown` a `MenuAction`: kompaktní
řádky s ikonou a textem vlevo, odstranění je červené a poslední. Jde o skupinu
skutečných tlačítek ovladatelných Tabem, nikoli neúplnou implementaci ARIA menu.
Stejná komponenta obsluhuje přílohy, správu týmu, nabídky plánů i sekundární
akce záznamů přes `RowActions`. Vlastní sestava `Popover` a běžných tlačítek
pro akční nabídku není povolená; rozměry, odsazení, pohyb a stavy vlastní
sdílené UI. `ActionMenu` samo slouží také jako viditelná lišta akcí.
Výběr hodnoty používá `Select`, datum sdílený kalendář a širší panel účtu
či oznámení `Popover`; jejich odlišný obsah není akční nabídkou.
Lišta akcí má vlastní místo u pravého okraje zprávy. Při najetí mění jen
krytí, aby tlačítka pod kurzorem necestovala. Přílohy mají k dispozici
celou šířku pod lištou.

V soukromém a skupinovém chatu akce Odpovědět přidá citaci k rozepsané
zprávě v hlavním poli. Související odpovědi lze prohlížet v panelu. Psaní
z tohoto panelu vždy vrací uživatele do chatu.

V kanálu má hlavní příspěvek vlastní pole. Diskuse pod ním používá
samostatné pole a vlastní koncept. Vlákno ukazuje původní příspěvek
a navazující zprávy. Identifikátor původní zprávy patří do URL,
aby obnovení stránky a historie prohlížeče zachovaly otevřený kontext.
Na úzké ploše nahrazuje hlavní konverzaci a nabízí návrat; na široké ploše
se otevře vedle ní. Přechod do jiné konverzace vyčistí předchozí kontext.
Kanál v běžném pohledu ukazuje kořenové zprávy s přechodem k odpovědím.
Samotné odpovědi se v něm neopakují jako další příspěvky. Při nepřečtených
odpovědích ve vlákně vyžaduje označení celého kanálu za přečtený výslovnou
akci. Hledání a připnuté zprávy zachovávají kontext jednotlivé zprávy.

Založení týmu používá společný `CommandForm` s kroky Základ, Členové
a Kontrola. První kanál navazuje na vytvořený tým na hlavní pracovní ploše.
Jednoduché pojmenování kanálu dalšího průvodce nepotřebuje.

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
patří dovnitř popupu. U formulářů je vedle spouštěče neopakuj. V rozvrhu
slouží samostatná navigace k přímému posunu celého zobrazeného období.
Hlavička a potvrzení zůstávají dostupné i v krátkém okně. Dny mají minimálně
44 px a na mobilu popup nepřetéká přes pracovní plochu.

Rozsahy používají celé kalendářní dny včetně posledního dne. Převod na výlučnou
horní hranici API zůstává v adaptéru agendy. Volba Bez konce je dostupná jen
tam, kde ji podporuje daný formulář, například členství ve skupině.

## Přiřazování rodičů

Správa rodinných vazeb používá jednu tabulku žáků s přiřazenými rodiči a jejich
kontakty. S oprávněním k matrice zobrazuje i žáky bez přihlášení.
Před potvrzením ukaž také dopad na přístup rodiče k údajům dítěte.
Výběr existujících rodičů se upravuje společně v jednom dialogu,
hledání nesmí rušit již vybrané účty. Odebrání vazby nemaže rodičovský účet
ani jeho vazby k dalším dětem. Samostatné zakládání účtů patří
do správy přístupů. Školní workflow hromadného nástupu může vytvořit účty
přes rozhraní jádra společně s třídami a rodinnými vazbami; v ručním
přiřazování rodičů se jednotlivé účty nezakládají. Školní zařazení žáka
se spravuje v evidenci tříd a skupin.

## Domovský přehled

Přehled skládá dostupné podklady podle instalovaných agend, role a oprávnění.
Žák, rodič a učitel mají shodně uspořádaný den výuky s časem, předmětem
a učebnou. Právě probíhající hodina je zvýrazněná ve stejném seznamu. Po
skončení výuky se ukáže nejbližší další den, který je známý z rozvrhu.
Druhý sloupec nese termíny, docházku nebo omluvenky podle role. Na úzké
ploše se sloupce seřadí pod sebe. Termíny vedou přímo na úkol či formulář,
omluvenka na konkrétní žádost a zápis na příslušnou hodinu v deníku.
Termíny z účtu rodiče se uvádějí odděleně od údajů zvoleného dítěte.
Bez denních podkladů a úkolů postačí jediný seznam dostupných agend.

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

Přetažení odemčené hodiny a výběr cíle klávesnicí používají stejné kontroly
kolizí a navázaných hodin. Puštění hodiny na plátno samo změnu neukládá.
Při přesunu levý pracovní panel ukazuje identitu a původní termín vybrané
hodiny místo seznamu jiné výuky. Původní místo používá sdílený vybraný stav.
Rozvrh se mění až potvrzením náhledu; zrušení přesunu odstraní výběr a vrátí
běžný seznam. Časy v detailu a v náhledu formátuje jeden modulový `PlacementTerms`.
Výsledek náhledu má běžný `DetailHeader`, počet změn je text. Chyba náhledu
nabízí jednu společnou akci opakování přes `ErrorState`.


Pokud uživatel pracuje se dvěma záznamy, které má před sebou, vybírá je
přímo na pracovní ploše. První výběr zůstává vidět při hledání druhého.
Dvojice dlouhých seznamů by uživatele nutila hledat stejnou informaci znovu.
Výměnu hodin lze začít na plátně, v detailu hodiny i přetažením na jinou hodinu.
Přetažení na volné místo je přesun. U souběžné výuky rozhoduje konkrétní
cílová skupina. Obě hodiny si při výměně ponechají týden cyklu a učebnu.
Navázané bloky se ověřují v jednom náhledu. Po zamítnutí lze vybrat jinou
druhou hodinu. Výběr je dostupný i dotykem a klávesnicí.

Den a čas vybírej přes společný modulový `PlacementTime`. Používá `ChoiceGroup`
pro dny i pro hodiny podle skutečného zvonění. Při porovnávání variant
ukaž uložené snímky přímo. Pro jediný snímek stačí datum a akce pro uložení
dalšího. U rozdílů rozlišuj změny výuky, pravidel a ostatních podkladů.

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

Časy přesunů evidují minuty a sekundy pro konkrétní směr. Uživatel vždy
vidí výchozí učebnu, cíl i dostupný čas v opačném směru. Při hromadném
doplnění lze vybrat jen chybějící časy. Každý směr se ukládá samostatně.
Odkaz z rozvrhu nebo rezervací nabízí rozšíření `rooms.transfer-link`
jen uživatelům s přístupem ke správě učeben.

Plán cest pracuje s relativní náročností. Editor používá celou plochu
stránky. U výjimek jsou cíle a nastavení náročnosti vedle sebe, na úzké
ploše se skládají pod sebe. Před kontrolou uživatel aplikuje změnu
nebo výběr zruší. Neuzavírej pracovní obsah do dalšího posouvání
s pevnou výškou pod několika ovládacími lištami. Krátká okna musejí stále
umožnit projít celý obsah i použít akce. `StepProgress compactOnNarrow` u
čistě informačního průvodce na úzké ploše vizuálně ponechá aktuální krok
a pořadí; celý seznam zůstává přístupný asistivním technologiím. Interaktivní
kroky zachovávají číslo i název každého kroku. Při `compactOnNarrow` se na
úzké ploše skládají do sloupců s číslem nad zalomitelným názvem, aby navigace
neodsouvala pracovní obsah. Pokud je prostor vzhledem k velikosti textu
příliš úzký, vracejí se do čitelných řádků. Bez této volby se skládají pod
sebe. Samotná čísla bez popisků nejsou dostatečná navigace.

## Výběr více položek

`SelectionPicker` pracuje s identifikátory a popisky povolených položek.
Volání API a oprávnění zůstávají v příslušném modulu. Hledání, stránkování
a změna skupiny zachovávají výběr. Hromadná akce se vztahuje na všechny
výsledky filtru napříč stránkami. Příjemce formuláře lze hromadně označit
až po výběru třídy nebo skupiny. Při kontrole výběru zůstanou i odškrtnuté
řádky na místě, aby šlo změnu snadno vrátit.


Horizontální navigace sama nekreslí spodní oddělovač. Oddělení od obsahu
vlastní její kontejner: `PanelToolbar` má spodní linku jen tehdy, když za ním
ve stejné kartě následuje obsah. Samostatnou navigační kartu uzavírá její
vlastní obrys, další vnitřní linku nepřidávej.

## Kategorie evidence školy

V jedné horní liště jsou podle oprávnění třídy, lidé, výukové skupiny,
podklady a správa školy. Výchozí obrazovkou jsou třídy.
Pod Lidé patří žáci v matrice, rodiny, adresář osob a vydané přístupy.
Z karty osoby odkazuj přímo na související záznamy dostupné uživateli.
Přihlašovací údaje a oprávnění účtu se spravují v nastavení přístupů.
Podkategorie vybrané sekce patří do společné `SubNavigation` pod nadpisem sekce.
Složení kategorií, pořadí, popisky a původní aliasy vlastní jeden modulový
zdroj `school-navigation.ts`.

Školní rok patří mezi filtry v kartě tříd, skupin nebo dělení. U rodičovských
kontaktů, společných číselníků a správy školních roků se tento filtr
nezobrazuje. Společný `useResourceSelection` vyhodnocuje dostupnou evidenci
podle URL a oprávnění a zachovává stávající odkazy.
Nadpis obrazovky a její navigační popisek musejí používat shodné názvosloví.

Kontrola před zveřejněním odděluje blokující nálezy a doplňující upozornění.
Stejný nález z publikace a diagnostiky nevykresluj dvakrát. U nálezu výuky
zobraz předmět, skupinu, učitele a týden; oprava vede na konkrétní umístění,
úvazek nebo nastavení varianty. Dlouhé seznamy stránkuj.


### Kontrola návrhu generátoru

U průběhu zobrazuj dobu běhu, počty hodin a vývoj nejlepšího ověřeného
návrhu. Graf porovnává jen návrhy se stejnou dotací, počtem umístěných hodin
a počtem chybějících učeben. Procento vyjadřuje pokles penalizace proti
prvnímu srovnatelnému návrhu. Meze modelu patří do technických podrobností.

U přesunů, oken a pozdních konců rozlišuj dotčené žáky a vyučující. Z řádku
vede přímá akce na odpovídající nálezy. Přesuny se stejnou dvojicí hodin
spoj a směr urči podle zvonění. Při neúplných údajích zachovej původní nálezy.
Obě hodiny otevři přímo v odpovídajícím dni rozvrhu. Návrat zachová filtr,
stránku i zaměření otevřené hodiny. Rozvrhy s chybějícími hodinami nebo
učebnami neporovnávej podle dopadu na výuku a vysvětli proč.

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
