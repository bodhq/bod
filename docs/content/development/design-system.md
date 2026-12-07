---
title: Design systém
description: Společná vizuální pravidla, komponenty a přístupnost rozhraní bod.
---

# Design system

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
`FormActions dirty` zbarví akci zahození změn červeně a výchozí popisek změní
na „Zahodit změny“. Ukládací akce zachovává běžný akcent. Potvrzení zahození
používá `destructive: true`. Samostatná věta o neuloženém stavu se nevypisuje;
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
Pro konečný počet přehledných voleb použij `ChoiceGroup`. Datový katalog používá
`Select`: jedna komponenta core zajišťuje vlastní nabídku nad neostylovanými
primitivy [Base UI](https://base-ui.com/react/components/select). Seznamy nad deset
položek automaticky poskytují vyhledávání přes Combobox; `searchable` dovoluje
vzorec určit explicitně. Vyhledávání pouze filtruje nabídku, nemění uloženou
hodnotu ani nepovoluje vlastní text mimo katalog.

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
      fields={[{ key: "status", render: (item) => <Badge>{item.status}</Badge> }]}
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

Dialog má pevnou hlavičku a samostatně posuvný `dialog-content`. Informační
detail používá jedno zavření v hlavičce, bez prázdné spodní lišty. Formulářové
`FormActions` a ručně složené `DialogActions` se vykreslují do společné pevné
patičky mimo posuvný obsah. Nativní odesílací tlačítko v patičce musí mít
atribut `form` odkazující na stabilní ID formuláře; zachová se tím validace
i odeslání klávesnicí. Mimo dialog tyto komponenty zůstávají v původním místě. Nadpis přijímá programový fokus při otevření detailu,
ale nekreslí rámeček jako ovládací prvek; fokus tlačítek a polí zůstává viditelný.
Editační dialog zaměří první dostupné ovládání, potvrzení bezpečnou vedlejší akci.

Sticky hlavička nesmí překrýt cílový obsah při navigaci ani fokusování. Dialog
omezí vlastní obsahový scroll, nabídne zavření a potvrzení v nízkém okně a po
zavření vrátí fokus spouštěči. Kliknutí mimo dialog není jediný způsob zrušení.

`Popover` používá nativní vrstvu popover pro neblokující nabídku účtu. Escape
zavře nejprve tuto nabídku; teprve další Escape zavře případný nadřazený dialog.
Zavření zachovává smysluplný fokus. Mobilní a sbalený sidebar ponechávají
popisky uvnitř nabídky čitelné.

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

`TimetableLesson` vlastní hierarchii obsahu hodiny: nejprve předmět se střídmou
zkratkou a plným názvem, pod ním jedna skupina atributů. Skupina a učebna
jsou vedle sebe; příjmení vyučujícího a případný stav následují pod nimi.
Metadata začínají na stejné úrovni i v řádcích se změnou výuky. Celé jméno
zůstává v detailu a přístupném názvu hodiny. Běžné atributy používají
`Badge variant="plain"`; tónované štítky patří změnám a stavům. Buňka nemá
vlastní kartu ani obrys a celá otevírá detail hodiny. Výběr, zamčení, změna či kolize používají
stejné stavy napříč rolemi. Oprávnění určují dostupné akce; žádná role si
nekreslí vlastní kartu nebo tabulku. Styly těchto dvou komponent jsou pouze
v `modules/timetable/web/grid.css`. Plánovací návrhy umístění zůstávají odpovědností
editoru, nikoli novou vizuální implementací rozvrhu.

Karta rozvrhu obsahuje nástroje pohledu přes `PanelToolbar`: společný výběr
týdne s kalendářem, filtr zobrazeného rozvrhu a přepínač týden/den. Vedle
kalendáře neopakuj šipky ani návrat na dnešek. V denním pohledu neopakuj
vybraný den samostatnou hlavičkou pod výběrem dnů. Hodiny školy zobrazuj pouze
během výuky nebo přestávky, nikoli na cyklickém plánovacím plátně.

Příprava používá jednu sadu společných záložek místo navigace fází a dalších
vnořených kroků. Při existujícím plánu se příprava otevře rovnou na plátně; výslovný výběr
části v URL má přednost. Výběr návrhu je dostupný přímo, méně častá změna školního
roku a plánu má vlastní kontextový dialog. Akce návrhu, souhrn a filtry sdílejí
jednu kartu. Vedlejší akce používají `RowActions`, hlavní kontrola zůstává
viditelná. Zásobník výuky a inspektor nesmějí při běžné desktopové šířce
zbytečně vytlačit týdenní mřížku do denního zobrazení; třetí sloupec patří
pouze opravdu široké ploše. Inspektor se objeví při výběru výuky nebo hodiny.

Nástroje zůstávají vedle dat, která ovládají; horní navigace neobsahuje
ovládání času ani filtry. Zápis, publikování a další změny dat patří
k příslušnému obsahu.

Aktuální nebo vybranou položku neoznačuj dekorativním levým pruhem ani
jednostranným inset stínem. Použij stav společného ovládacího prvku, štítek
nebo obrys celého prvku. Platí i pro třídnici a přehled učitele.

## Porovnatelné záznamy

Pro záznamy, které uživatel porovnává napříč řádky, používej společnou
`DataTable`. Hlavičky a hodnoty mají stejné sloupce a akce společný prostor.
Na úzké ploše se stejný DOM přeskupí pod sebe s viditelnými popisky; nepřidávej
druhou mobilní kopii dat. Stavové údaje používají `Badge`, důvody a poznámky
zůstávají textem. Písmo, povrch a odsazení vlastní společné UI.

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
nadpisem ve větném zápisu. Důvody a vyjádření jsou text. Běžná metadata mohou
používat `Badge variant="plain"`; obrysové stavové štítky nech u identity nebo
rozhodnutí, aby neměla všechna data stejnou vizuální váhu. Auditní datum a čas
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

## Omluvenky

Třídní učitel má samostatný přehled Absence žáků, včetně hodin bez podané
žádosti. Výchozí období pokrývá posledních 30 dní, aby začátek měsíce neschoval
nedořešené hodiny z předchozího měsíce. Přehled odděluje nevyřešenou absenci,
čekající omluvenku, zamítnutou žádost a výslovně neomluvenou absenci.
Stáří záznamu ani zamítnutí žádosti samo nepřepíná absenci na neomluvenou.
Školní lhůty se neodvozují z pevně zadaného počtu dní v klientovi.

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

Jednotlivý štítek je vždy jednořádkový, včetně varianty `plain`. Na další
řádek se může přesunout celý štítek uvnitř `BadgeGroup`, nikdy část jeho textu.
Pokud se nevejde ani samostatně, použije výpustku; celý text zůstává v DOM
a textové štítky mají úplný popisek také v `title`. Delší vysvětlení přesuň
mimo štítek. Kombinovaný název odkazovaného záznamu, například předmět, třída
a termín výuky, je čitelný text identity a může se zalomit mimo štítek.

Vzhled štítku určuje pouze sdílený `Badge`: výchozí varianta `soft` má oblý
tvar, jemný obrys a tónované pozadí. Varianta `plain` zachovává typografii,
barvu a volitelnou ikonu bez pozadí, obrysu a paddingu; používá se pro běžné
atributy v husté datové vizualizaci, například rozvrhu. `kind` označuje typ
údaje (`date`, `time`, `group`, `room`, `person`), ale nepřidává další barvu.
Datum, čas, osoba, učebna a počty jsou neutrální. Barva patří skutečnému stavu:
`warning` pro čekající či nevyřešený stav, `success` pro potvrzený výsledek,
`danger` pro zamítnutí či chybu a `info` pro informativní stav. Uzavření žádosti
s různými rozhodnutími není automaticky úspěch; zůstává neutrální stejně jako
stažení žádosti. Stejný stav musí mít stejný tón v seznamu, detailu i přehledu.
Ikona je volitelná a nesmí nahrazovat čitelný text. Neinteraktivní štítky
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
