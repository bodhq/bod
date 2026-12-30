---
title: Sdílené rozhraní
description: Jak sestavit obrazovku agendy ze společných komponent a ověřit její ovládání.
---

# Sdílené rozhraní

## Cíl pro stabilní rozložení

Napříč agendami upravujeme stránky, panely, nabídky a dialogy tak, aby načtení dat,
validace a přepnutí kroků zachovaly polohu ovládání. U průvodců používáme společný
`StepProgress` a při změně kroku předáváme `contentKey` do `Dialog`. Krátké akce
ponecháváme v přirozené výšce. Pro známé chyby pole použijeme `reserveErrors`.

Posuvný obsah uvnitř rámu používá `observeScrollEdges` nebo `useScrollEdges`.
Ověříme oba konce posuvu, vyprázdnění filtrovaného seznamu i fokus klávesnicí.
Rozostření pozadí řídí sdílené styly podle pravidel v `brand/docs/interface.md`.
Prověříme zúžené okno, delší překlady, zvětšené písmo a režim se zvýšeným kontrastem.

Webové agendy importují komponenty z [veřejného rozhraní `@bod/core`](../../../packages/core-web/src/index.ts).
Než vytvoříte vlastní ovládací prvek, projděte [knihovnu komponent](../../../packages/core-web/src/ui/).
Pravidla školní agendy, překlady a volání API zůstávají u vlastníka obrazovky.

## Ověření komponent

Spusťte `pnpm web:dev` a ve druhém terminálu
`pnpm --filter @bod/e2e exec playwright test visual-foundations.spec.ts --headed`.
Playwright načte skutečné ovladače s ukázkovými daty z `apps/web/tests/controls`.
Přes `openControls(page)` otevřete pole formuláře. Druhým argumentem můžete
vybrat panely (`/surfaces`), navigaci (`/navigation`) nebo záznamy (`/records`).
Vzorky používají poskytovatele a styly aplikace. Vstup nahrazuje Playwright
jen při konkrétním načtení stránky.

Při změně kategorie ponechte okolní rozložení v klidu. Změnu vyznačte
na aktivní volbě. Pro přechod do jiné sekce použijte `SectionLink`, pro
zobrazení obsahu na místě použijte `DisclosureSummary` uvnitř `details`.

V náhledu můžete dočasně změnit motiv, akcent, zaoblení,
hustotu a omezení pohybu. Vzorky se do produkčního sestavení nezahrnují.

Při úpravě společného prvku porovnejte jeho varianty vedle sebe.
Zkontrolujte i ovládání klávesnicí, dlouhé názvy a zobrazení na úzké
obrazovce. Nakonec změnu ověřte v agendě, kde se prvek používá.

## Kde hledat komponentu a její styly

Začněte názvem komponenty ve veřejném vstupu. Soubor může exportovat celou rodinu prvků. Třídu z JSX pak vyhledejte v `packages/core-web/src/ui/styles`. Adresáře odpovídají oblastem v `ui`. [Vstupní stylopis](../../../packages/core-web/src/styles.css) určuje pořadí načítání.

| Co upravujete                | Komponenta v `ui/`                                       | Styly v `ui/styles/`                                                                |
| ---------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Nadpis položky nebo panelu   | `layout/Panel.tsx` exportuje `ItemTitle` i `PanelHeader` | `layout/panel-header.css`, rozměry textového bloku v `layout/panel-header-copy.css` |
| Seznam a detail              | `layout/MasterDetail.tsx`, chování v `layout/hooks/`     | `layout/master-detail.css`                                                          |
| Nabídka s výběrem            | `forms/Select.tsx`                                       | `forms/select.css` a `forms/select-options.css`                                     |
| Tabulka a vodicí linky řádků | `layout/DataTable.tsx`                                   | `layout/data-table.css` a `layout/row-guides.css`                                   |

Před přidáním varianty vyhledejte i stávající použití. Například z kořene repozitáře spustíte `rg -n 'ItemTitle|ui-item-title' packages/core-web/src modules apps/web/src`.

Sdílejte prvky se stejným účelem a ovládáním. Kód pro měření plochy nebo návrat fokusu patří do háčku u komponenty. Pravidla pro formátování polí záznamu sdílí přehled i detail přes `records/components/RecordValueContent.tsx`. Základní komponenta `ValueText` tak nemusí znát strukturu záznamu.

U specifických vizualizací začněte ve stylopisu modulu. [Komunikace](../../../modules/communication/web/src/styles.css) rozděluje pravidla podle částí obrazovky. [Mřížka rozvrhu](../../../modules/timetable/web/src/grid/grid.css) odděluje týdenní tabulku, denní pohled, obsah hodin a editor.

## Vizuální hierarchie

- **Akcent** označuje vybranou agendu v hlavní navigaci, dnešní den a primární akci. Vždy kombinujte `--color-brand-base` s `--color-brand-text`, aby změna akcentu zachovala správnou barvu popisku. Pro drobné ikony na světlém podkladu využijte `--color-brand-accessible`.
- **Plocha** seskupuje související obsah. Pro souvislý seznam a tabulku používáme `--surface-raised` jednou kolem celé skupiny. Uvnitř stačí odstup nebo oddělení řádku podle uživatelských předvoleb. Pole používají `--surface-inset`.
- **Orientace** vychází z názvu stránky, nadpisu oddílu a názvu položky. Tyto úrovně odpovídají `PanelHeader variant="page"`, běžnému `PanelHeader` a `ItemTitle`. Pro odkaz z nadpisu do agendy použijte `SectionLink`. Pro přepínač úprav rozložení slouží `CustomizeButton`.
- **Sklo** v `BrandHeader` tvoří podklad kolem hodin. Zachovejte samostatnou volbu pro jeho skrytí. Vysoký kontrast a omezení průhlednosti sklo vypnou, omezení pohybu ponechá statický motiv. U tabulek a formulářů ponechte klidné pozadí.

## Rozložení

| Potřeba                        | Komponenty                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------ |
| Běžná stránka nebo nastavení   | `ModuleLayout`, `Page`, `Section`, `Panel` a `PanelHeader`                     |
| Přehled s více sloupci         | `ModuleLayout` s variantou `wide`, případně `ContentColumns`                   |
| Souvislá pracovní plocha       | `MasterDetail` s variantou `workspace`, `WorkspaceHeader`                      |
| Filtrování a porovnání záznamů | `PanelToolbar`, `DataTable` s popiskem a stabilním klíčem řádku                |
| Delší postup                   | `StepProgress` a samostatný obsah kroku                                        |

Pro hlavní nadpis obrazovky použijte `<PanelHeader variant="page">` uvnitř
`Panel`. Název a hlavní akci v `actions` ponechte na místě i u prázdného seznamu.
Pod hlavičku patří `PanelToolbar` s hledáním a filtry. Pokud mají pole popisky
a sousedí s tlačítky, zarovnejte je pomocí `align="end"`. Pro oddíly ponechte
výchozí `PanelHeader`, pro jejich podnadpisy použijte `level="h3"`. Samostatný
nadpis položky bez akcí patří do `ItemTitle`. Pro název skupiny řádků, třeba
patra budovy nebo skupiny kontaktů, použijte `<ItemTitle group>`. Obě varianty
používají úroveň `h3` pod nadpisem oddílu.
Vizuální hierarchii určuje účel nadpisu bez ohledu na počet obalových prvků.
`ModuleLayout` již poskytuje hlavní nadpis dokumentu pro čtečky.

Navigaci, účet a vyhledávání zajišťuje hostitel. Registrujte obrazovku přes
`modulePage` s dynamickým importem. Oprávnění vyhodnocujte při registraci
i při zobrazení akcí. Kontrolu přístupu na serveru to nenahrazuje.

Pro odkazy mezi stránkami použijte vodorovný `NavList`, pro přepínání obsahu
na stejné stránce `ViewSwitcher`. Pojmenujte každou sadu voleb a určete
aktivní položku. V prostoru užším než 40 rem se nabídka rozbalí tlačítkem
s aktuální volbou. Klávesou Escape ji zavřete a vrátíte se na tlačítko.

U volně přístupných kroků předejte do `StepProgress` obsluhu `onChange`.
Pole `completed` vyplňte jen tehdy, když lze dokončení každého kroku ověřit.
Pro stálou navigaci nad pracovní plochou lze použít `density="compact"`.
Pořadí kroků zůstane viditelné a slovní údaj o pozici dostupný čtečkám.

V rámci jedné úlohy používejte nejvýše dvě úrovně navigace. Například pod
fází přípravy v `StepProgress` patří týdny výuky a kalendář vedle sebe do
jedné `SubNavigation`. Každý cíl má vlastní adresu a právě jeden je aktivní.

## Ovládání a zpětná vazba

Ke každé opakovaně použitelné komponentě napište přímo nad její definici,
kdy ji použít a kdy zvolit jiný prvek. U ovladačů popište volbu varianty,
šířku, chování na telefonu a ovládání klávesnicí.

Šířku tlačítek v liště určuje obsah. Celý řádek vyhraďte například hlavní
akci v úzkém formuláři. Pro zúžení seznamu použijte `ChoiceGroup` s
`variant="filter"`. Filtry a kategorie se běžně přizpůsobí popisku.
`stretch` zapněte pouze u rovnocenných voleb, které mají vyplnit vlastní řádek.
Pro přechod na jinou obrazovku použijte odkaz.

- `Button` je hlavní pracovní akce. V jedné úloze ji použijte nejvýše jednou. Pro vedlejší pracovní krok, export nebo otevření editoru vedle hlavní volby použijte šedé 3D tlačítko `Button variant="secondary"`. V opakovaných řádcích upřednostněte vedlejší akce. Pokud má pracovní krok vlastní adresu, zachovejte odkaz přes `ButtonLink` a zvolte jeho variantu podle stejné hierarchie.
- `NavigationLink` vede na související stránku. Plochý `NavigationButton size="default"` slouží pro místní navigaci, zobrazení historie a změnu pohledu. Pro rozbalení předejte `aria-expanded`. Pro výběr použijte `SelectionButton`, pro návrat `BackButton`, pro zrušení formuláře `CancelButton`. Při zahození změn předejte `dirty` a ponechte potvrzení podle následků akce.
- Příklad ve zprávě o uzamčení spojuje vedlejší akci „Přejít k rozvrhu“ a hlavní „Vytvořit upravitelnou kopii“. Při nedostupnosti kopírování první tlačítko zůstane vedlejší. Tón `danger` vyhraďte rizikové operaci. Pro odesílání použijte `isLoading`.
- Pro velké plochy s přímou akcí použijte `Button` s `size="tile"`. Volitelný `accent` nastaví barvu jen pro tuto volbu. Význam vyjádřete také textem nebo ikonou.
- Krátký stav jednoho záznamu zobrazte přes `<Badge kind="status">` v `RecordRow.badge`, v `DetailHeader.status` nebo v poli pro stav. Význam určujte z dat domény. Použijte `neutral` pro běžnou fázi, `info` pro změnu, `success` pro splnění, `warning` pro pozornost a `danger` pro chybu či blokaci. V hustém sloupci zvolte `variant="plain"`. Každý štítek automaticky vykreslí před textem jednu ikonu podle druhu a stavu. Vložte pouze lokalizovaný text srozumitelný i bez barvy a ikony. Atribut `title` přidávejte jen pro doplňující vysvětlení.
- Nezávislé štítky seskupte pomocí `BadgeGroup`. Pro roli použijte `kind="role"`, pro zámek `kind="locked"`. Datum, počet i jméno patří do metadat mimo štítek. Štítkem nenahrazujte tlačítko ani filtr.
- Pro trvalý stav určující další postup použijte `InlineNotice` z `@bod/core` jednou před dotčeným obsahem. Pole `title` a `description` vysvětlí důsledek a další krok. Do `actions` vložte dostupné akce. Varianta `locked` značí omezení úprav, `ready` připravenost a výchozí `info` informaci. Chybu načtení obsluhuje `ErrorState`.
- Po úspěšném odeslání výchozí akcí „Uložit“ zobrazí `CommandForm` potvrzení sám. Při vlastní akci se `submitLabel` zobrazuje výsledek příslušná obrazovka. Pro krátká oznámení použijte `toast` z `@bod/core`. Společný `Toaster` je zobrazí i v dialogu a na celé obrazovce.
- Nad více volbami používejte `GroupCheckbox`. Hodnoty `checked` a `some` odvoďte ze stejné množiny dostupných výsledků. Při změně zachovejte vybrané položky mimo filtr. Pro dávkové akce použijte `SelectionBar` s počtem vybraných, názvem akce pro zrušení a hlavní akcí. V seznamu vložte `Checkbox` s popiskem do `RecordRow.title` a nezávislé akce do `actions`.
- Pro pole použijte `Input`, `Select`, `Checkbox` nebo `ChoiceGroup`. Chybu spojte s příslušným polem. Při selhání uložení zachovejte rozepsaná data.
- Pro přechod na jiný den nebo týden použijte `DatePicker` s volbou `navigation`. Výběr se projeví ihned. Pokud v okolí chybí název dne, zapněte `showWeekday`. Ve formulářích ponechte výchozí potvrzení. Procházení měsíců nesmí měnit uloženou hodnotu.
- Začátek a konec jednoho období vybírejte společně. Pro dny použijte `DateRangePicker`, pro termín s časem `DateTimeRangePicker` a pro čas bez data `TimeRangePicker`. Po potvrzení aktualizujte obě hodnoty `{ from, to }` najednou. Samostatný termín ponechte v jednom poli.
- U rozsahu dní je poslední vybraný den součástí období. Pokud API očekává první den mimo období, převeďte ho až při čtení a ukládání. U polí evidence s `exclusiveEnd` převod zajišťuje formulář. Volitelný konec povolte přes `allowOpenEnd`, neměnný začátek přes `fixedStart`.
- Pro termín během jediného dne nastavte `singleDay`. Hodnoty data a času předávejte v místním čase školy ve formátu `YYYY-MM-DDTHH:mm`, samotný čas ve formátu `HH:mm`.
- `AsyncContent` rozlišuje první načtení, obnovu a chybu. Při obnově ponechte dostupný obsah čitelný. Při výpadku nabídněte opakování.
- Při výběru přílohy předejte `RecordSourceSelect` povolená ID, možnosti a případný dotaz přes `query`. Agenda zajišťuje oprávnění a sestaví popis.
- Název ovladače odvozujte z viditelného textu. Další kontext připojte přes `aria-describedby` nebo `aria-description`. Samostatné ikoně dejte lokalizovaný název.
- Pro bublinové nápovědy používejte `Tooltip`. Komponenty `Button`, `NavigationButton` a `Link` do něj předávají vlastnost `title` automaticky. Na HTML prvcích nativní `title` vynechte. U obrázků zachovejte alternativní text v `alt`.

## Výběr ze seznamu a detail

Pro seznam vedle detailu použijte `MasterDetail`. Navigaci sestavte ze
`SelectionList` s popiskem a řádků `PaneItem`. Pro vlastní obsah řádku použijte
`li` a uvnitř `SelectionButton variant="list"`. Další akce patří vedle tlačítka,
aby zůstaly samostatně dosažitelné. Pro načítání se stejným rozložením slouží
`AsyncList layout="selection"`. K porovnání údajů ve sloupcích použijte `DataTable`.

Na úzké obrazovce se po otevření detailu přesune fokus na prvek s
`data-pane-focus`, obvykle na tlačítko návratu. Vlastní spouštěč detailu označte
`data-pane-trigger`. Při návratu dostane fokus původní řádek, pokud je stále
dostupný. Jinak má přednost dostupný prvek označený `data-pane-focus`
a poté první dostupný spouštěč.

## Rozložení polí a filtrů

Pro související pole použijte `FormGrid`. Pole se vejdou nejvýše do dvou sloupců.
Počet sloupců určuje šířka dostupná uvnitř formuláře. Pro řadu nezávislých filtrů
použijte `<FormGrid layout="filters">`. Pro společný popisek nebo zakázání
celé skupiny předejte `as="fieldset"` a vložte `legend`. Ponechte pole přímo
v mřížce, aby se vstupy zarovnaly i při delším popisku nebo chybě pod polem.

Do `PanelToolbar align="end"` vložte skupinu polí a související akce.
Varianta `compact` zmenší mezery mezi ovladači, jejich dotyková plocha zůstává stejná.

## Typografie, ikony a pohyb

Základní stupnice je v `ui/styles/tokens.css`. Soubor `ui/styles/foundations.css`
odvozuje velikost úvodního nadpisu, ikon a mobilní rozestupy. Nadpisu zvolte
roli podle účelu a úroveň HTML podle struktury dokumentu. Běžná stránka používá
variantu `page`, výrazný úvod `intro`. Delší názvy nechte zalomit.

Čtvercové ikony Lucide 16, 18, 20 a 24 se přizpůsobují velikosti textu.
V ovladači použijte `--icon-control` a pro jeho cíl `--control-size`.
U nabídky zachovejte hranu i odsazení zahrnuté v `--radius-menu`.
Přechody používají délky `--bod-motion-*` a křivky `--bod-easing-*`.
Ověřte opakované otevření během zavírání i omezení pohybu z účtu a systému.

## Rozestupy a Tailwind

Pro svislé rozestupy mezi sekcemi použijte `Stack`. V jedné sekci se hodí
`spacing="compact"`, u souvisejících ovladačů `spacing="related"` a u názvu
s krátkou hodnotou `spacing="label"`. Pokud už obsah obaluje panel, stačí
`<Panel stack>` nebo `<Panel stack="compact">`. Nevkládejte další obal jen kvůli mezerám.

```tsx
<Panel stack>
  <PanelHeader title={title} />
  <Stack spacing="related">
    <Inline spread>
      <ItemTitle>{name}</ItemTitle>
      <ValueText tone={tone}>{status}</ValueText>
    </Inline>
    <SupportingText>{description}</SupportingText>
  </Stack>
</Panel>
```

- **Kompozice obrazovky.** Krátké hodnoty na jednom řádku skládá `Inline`. Při nedostatku místa se zalomí. Pro skupinu akcí použijte `PanelToolbar`, pro dvojici polí `FormGrid` a pro doprovodný text `SupportingText`. Stavové hlášení i nadále potřebuje odpovídající roli.
- **Tailwind 4.** Jednoduché vlastnosti uvnitř společného prvku zapisujte jako úplné názvy utilit. Odstupy a barvy odvozujte od tokenů z `ui/styles/tokens.css`. Varianty vybírejte z hotových řetězců, aby je sestavení našlo. Nepřepisujte v agendě vzhled tlačítka nebo panelu utilitami.
- **CSS.** Závislosti na dostupném prostoru, hustotě, stavu ovládání, motivu a přístupnosti patří ke komponentě v příslušné oblasti `ui/styles`. Geometrii výukové mřížky vlastní rozvrh. Jednu vlastnost daného stavu definujte na jednom místě.
- **Samostatné sestavení.** Jádro načítá téma a základní styly jednou. Modul, který používá vlastní utility, musí zahrnout svůj zdroj přes `@source` a odkaz na téma přes `@reference`, viz [vstup rozvrhu](../../../modules/timetable/web/src/styles.css). Modul složený jen ze společných komponent nepotřebuje vlastní kopii Tailwindu.

## Navigace na telefonu

Když má `ModuleLayout` jednu navigaci s aktivní položkou, přesune její ovladač do horní lišty. Odkazy zůstávají u obsahu. Po otevření přejde fokus do seznamu, Escape jej vrátí na tlačítko. Při více navigacích ponechte každé vlastní název. Pro místní přepnutí dat používejte `ChoiceGroup`. Pro rozbalení v toku stránky s návratem fokusu slouží `useDisclosureDismiss`.

## Výběr postupu

Před úpravou projděte použití `ActionList` a `layout="methods"` v ostatních
agendách. Změny společného vzhledu ověřte u obou způsobů volby.

Když volba rovnou otevře další krok, použijte `ActionList` s obsluhou
`onSelect`. Každá položka má stabilní `value`, ikonu, krátký název a popis
výsledku. U nedostupné akce vysvětlete v popisu důvod a nastavte `disabled`.
Šipku pro přechod přidává komponenta.

Když uživatel vybírá způsob zpracování a spustí ho až samostatným tlačítkem,
použijte `ChoiceGroup` s `layout="methods"`. Stejné rozložení řádku doplní
zatržítko u vybrané hodnoty. Šipkami na klávesnici lze změnit volbu
bez spuštění operace. Oběma komponentám předejte lokalizovaný `label`.

## Kategorie v nabídce

V komponentě `Select` seskupte související položky pomocí `<optgroup label={categoryName}>`.
Pokud už procházíte jeden seznam z API, stačí na `option` nastavit
`data-category={categoryName}`. U opakovaně používaných záznamů určete kategorii
v definici zdroje pomocí `getCategory`. Používejte názvy z dat nebo z lokalizace.

Jakmile mají položky alespoň dvě různé pojmenované kategorie, nabídka zobrazí
filtry a oddíly s počtem výsledků. Hledání zohledňuje název kategorie i položky
a nerozlišuje diakritiku. Obecné volby bez kategorie se zobrazí na začátku
přehledu „Vše“. Pokud se název kategorie opakuje v každé položce, předejte
přes `data-short-label` kratší text pro řádek v oddílu. Po výběru zůstane
v poli celý název. U časových řad zachovejte pořadí bez seskupení.

## První načtení obrazovky

Dokud není známý cílový pohled, použijte `LoadingState` bez volby rozložení.
Variantu `layout="list"` použijte jen tam, kde bude skutečně seznam záznamů.

Načítací i hotový pohled skládají stejné komponenty záhlaví, navigace a obsahu.
Výběr záložky, oprávnění a období odvoďte na jednom místě. Například kalendář
zobrazí vybraný měsíc hned a přes `Skeleton` nahradí jen chybějící údaje.
Pokud se načítá pouze část stránky, zachovejte funkční ovladače mimo
neaktivní obsah `placeholder`. Při obnově ponechte dostupná data na místě.

Při pomalém načítání porovnejte polohu ovladačů při vstupu přímým odkazem,
po načtení modulu a po načtení dat. Zkontrolujte také návrat na stránku
s daty v mezipaměti.

## Průběžné načítání seznamu

Za poslední řádek vložte `<LoadMore {...query.continuation} />` do stejné
posuvné oblasti jako seznam. V seznamu `ul` ho obalte prvkem `li`.
U vyhledávacího pole předejte `continuation` přímo komponentě `Select`.
Další dávka se začne načítat před koncem seznamu. Tlačítko umožňuje
pokračovat klávesnicí a zopakovat neúspěšný požadavek.

Pro místní data použijte `MoreRows` a zobrazte
`rows.slice(0, offset + pageSize)`. Při přidání řádků zachovejte pozici
posuvu i výběr. Hromadné akce musí popsat, zda zahrnují načtené položky,
ruční výběr nebo všechny výsledky filtru.

## Aktivní pole

Pro vstup textu použijte `Input`, pro samostatné hledání `Input type="search"`.
Textové pole při psaní a výběrové pole s otevřenou nabídkou sdílejí
zvýraznění v `forms/input.css`. U výběru ho řídí `aria-expanded`, protože
fokus se může přesunout do nabídky. Filtr uvnitř nabídky tvoří její záhlaví.
Vybranou položku označuje zatržítko, podklad sleduje pohyb po seznamu.

## Volba způsobu otevření

Stejnou úlohu otevírejte ze všech míst stejně. Pro výběr hodnoty použijte
`Select`, pro seznam akcí `ActionDropdown`. Vlastní obsah, třeba vyhledávání
s filtry, patří do `Popover`. Předejte jeho vlastnosti spouštěči
`NavigationButton` a u textového tlačítka s nabídkou použijte `menuChevron`.
Směr šipky řídí `aria-expanded`. U větví stromu ponechte vlastní indikátor.

Výšku polí a tlačítek určuje hustota rozhraní. Delší text může ovladač
zvýšit. V modulu nepřidávejte pevnou výšku ani posun nabídky. Nabídka
se při nedostatku místa může otevřít nad tlačítkem a dlouhý obsah se
posouvá uvnitř. Po zavření klávesou Escape vraťte fokus na spouštěč.

Vytvoření, úpravu, detail, odpověď i hromadnou akci otevřete v popupu.
Samostatná stránka patří agendě nebo její hlavní záložce. Platí to i pro
přímé odkazy, klávesové příkazy, prázdné seznamy a mobilní zobrazení.
Krátký náhled používá `DetailPopover`, práce s daty `Dialog`. Vždy zajistěte
viditelné zavření. Délka obsahu určuje výšku, šířku volte podle rozložení.
Víc kroků stejného úkolu patří do jednoho dialogu.

Pro import, hromadné plánování a průvodce s vlastní navigací použijte
`TaskPage`, který otevírá sdílený dialog velikosti `workspace`.
Původní obrazovka zůstává připojená a zachovává filtry. Návrat na stránku
přes `onClose` chraňte pomocí `useDiscardChanges`, odchod z agendy pomocí
`useUnsavedChanges`. Pro návrat o krok použijte `FormActions.onBack`.
Při změně kroku změňte `contentKey`, aby se fokus přesunul na začátek
obsahu. Při psaní klíč neměňte.

Pro vytvoření i úpravu jednoho záznamu použijte `RecordDialog`.
Počet polí určuje šířku dialogu. Při úpravě předejte `editing`.
Vlastní formulář pro jeden záznam používá `CommandForm`. Dialog je výchozí.
`presentation="inline"` patří do otevřeného dialogu nebo stálé pracovní plochy.
Ponechte seznam, jeho filtry i spouštěč připojené. Načítání a chybu
s možností opakování zobrazte uvnitř dialogu pomocí `placeholder`.
Po zrušení vraťte fokus na spouštěč. Pokud uložení otevírá detail,
pojmenujte tento další krok v hlavní akci.

## Formulář v dialogu

V komponentě `Dialog` použijte `FormActions`. Pokud jsou tlačítka mimo
formulář, předejte v `form` jeho ID. Pro průběh ukládání a chybu celé
operace slouží `SaveStatus` ve vlastnosti `status`. Chybu konkrétního
pole předejte přes `error` přímo tomuto poli.

Při změně obsahu krátkého dialogu změňte `contentKey`.
Dialog vrátí fokus na nadpis a zobrazí začátek obsahu. Během psaní
a při chybě ponechte klíč stejný. Po odmítnutí se fokus z odesílacího
tlačítka přesune na první dostupné neplatné pole nebo na chybové hlášení.
Pokud už uživatel upravuje jiné pole, zůstane v něm.

Při nedostatku místa se nadpis, obsah a akce posouvají společně.
Nevkládejte kolem formuláře další posuvnou plochu. Ověřte také návrat
z náhledu změn a opakované uložení po chybě.

## Styly a kontrola

Hodnoty pro obě témata, hustotu, zaoblení a pohyb definuje
[tokens.css](../../../packages/core-web/src/ui/styles/tokens.css).
Styly agendy řeší rozložení a vlastní vizualizace. Společné prvky upravujte v jádře.

Ověřte dlouhé názvy, šířku od 320 px, dotykové cíle 44 px, obě témata,
omezený pohyb a text zvětšený na 200 %. Hlavní stránka nesmí vyžadovat
vodorovné posouvání. V dialogu ověřte Tab v obou směrech, Escape a návrat
fokusu. Vyzkoušejte první načtení, prázdný seznam, chybu i obnovení.

Další postup popisují [architektura](architecture.md), [vývoj modulů](modules.md)
a [testování](testing.md).

## Kontrola skládání rozhraní

Z kořene repozitáře spusťte `pnpm audit:ui`. Příkaz čte TSX hostitele, jádra a registrovaných agend v pracovním stromu. Stejná pravidla kontrolují webové testy v `tests/web/architecture`.

- Nativní `input`, `textarea` a `select` patří do `packages/core-web/src/ui/forms`. Použijte odpovídající sdílený ovladač. Pro výběr souborů otevřete `FileInput` z pojmenovaného tlačítka. Předejte `accept` a `onFiles`. Prázdný výběr nic neodesílá. Ověření obsahu a zpracování chyby zůstává u příjemce.
- Při shodném JSX podstromu alespoň pěti prvků ve dvou souborech kontrola vypíše místa a selže. Porovnává výstup tiskárny TypeScriptu bez komentářů. Menší úryvky, duplicity uvnitř souboru, dynamická volání a podobné chování v různých hookách vyžadují revizi.
- Druhý výpis ukazuje podobné stromy podle značek, pořadí a názvů vlastností. Hodnoty výrazů mohou být odlišné. Výpis slouží k posouzení. Rozhodněte podle toho, zda se mají společně měnit i fokus, čekání, oprávnění a zotavení po chybě.
- Paletu pro světlý a tmavý motiv propojuje s rolemi `tokens.css`. Ve stylech sdílených ovladačů používejte role podle účelu. V prohlížeči ověřuje `theme-contract.spec.ts` páry rolí a `control-geometry.spec.ts` výsledné ovladače.

Při opakování uvnitř agendy začněte místní komponentou. Do jádra přeneste pouze obecné chování bez znalosti školní agendy. Závislosti mají vést od obrazovky přes rozvržení a složené ovladače ke konkrétním primitivům. Každý nový sdílený prvek popište přímo u exportu včetně situace, ve které je vhodný.

## Kontrola stylů

Spusťte `pnpm lint:css` pro stručný výsledek nebo `pnpm audit:css` pro všechny dvojice souborů a řádků. Kontrola pracuje s CSS v pracovním stromu včetně nových souborů, které Git neignoruje. Patří také do `pnpm lint` a CI. Ve VS Code doporučené rozšíření Stylelint kontroluje otevřený soubor. Formátování a duplicity vlastností uvnitř bloku zajišťuje Biome. Porovnání souborů spouštějte z kořene repozitáře.

- Stylelint zastaví kontrolu při opakovaném selektoru ve stejném kontextu, duplicitním importu nebo nadbytečných hodnotách zkratky. Ve stylech aplikace a agend kontroluje také přímé číselné odsazení a mezery v pixelech a vybrané zápisy barev mimo paletu. Výčet vlastností a formátů určuje `stylelint.config.mjs`.
- PostCSS porovnává bloky alespoň čtyř deklarací ve stejném kontextu vrstev, podmínek a zanoření. Přesná kopie zachovává pořadí a důležitost deklarací. Podobný blok sdílí nejméně pět různých deklarací a alespoň 80 % délky většího bloku. Klíčové snímky se neporovnávají.
- K ruční revizi patří pevné poloměry mimo rozsah pravidel Stylelintu, úpravy vzhledu sdílených ovladačů v agendách a samostatné třídy bez nalezené textové reference. Třídy mohou vznikat dynamicky nebo pocházet ze šablony. Před odstraněním ověřte vykreslený obsah a všechny stavy.

Před sloučením pravidel zkontrolujte pořadí v kaskádě, motivy a zobrazení na úzké obrazovce. Automatické sjednocení podobných bloků se neprovádí. Pravidla ověříte příkazem `node --test tests/tooling/css.test.mjs`.

## Jak zabránit návratu vizuální chyby

- Pevné hodnoty poloměrů v px, rem a em hlídá Stylelint ve stylech aplikace, jádra a agend. Poloměr odvoďte z proměnných v `tokens.css`. Nulování, dědění a kruhy v procentech zůstávají dostupné.
- Vztahy mezi prvky měřte po vykreslení. V `tests/e2e/visual/visual-rules.spec.ts` porovnáváme střed každého vnějšího rohu seznamu se zvýrazněním krajního řádku, shodu plochy odkazu se zvýrazněním a výšku sousedů s popiskem i bez něj. U kroků kontrolujeme polohu značky vedle názvu i při složení nad název.
- Při doplnění pravidla připravte fiktivní příklad se skutečnými komponentami. Chybějící příklad musí test zastavit. Ověřte i porušenou variantu v izolaci. Pokud chybu nelze vyjádřit jednoznačnou podmínkou, přiložte k revizi ukázku před změnou a po ní se stejnými daty.

Pro rychlé ověření spusťte `pnpm lint:css` a `pnpm --filter @bod/e2e exec playwright test visual-rules.spec.ts`. Webové CI spouští Chromium a sedm sad také ve WebKitu. Při změně rozložení vždy ověřte také srozumitelnost a pořadí akcí na cílové obrazovce.

### Kontrola základních hodnot

Stylelint v CSS komponent zachytí nenulové hodnoty v px u mezer, odsazení, polohy, velikosti písma, výšky řádku a prostrkání. U přechodů kontroluje pevné časy a použití `all`. Velká písmena určujte v překladu, `text-transform: capitalize` kontrolou neprojde. Pravidla se nevztahují na všechny jednotky ani na styl zadaný přímo v JSX.

`visual-tokens.spec.ts` porovnává vypočtené hodnoty s nezávislou stupnicí. Při šířkách 320, 400 a 1280 px střídá hustotu a zaoblení. Měří také skutečný vstup. Zvlášť ověřuje časování a vypnutí přechodů tlačítka včetně jeho vrstev podle systému i nastavení aplikace. Při selhání zkontrolujte nejprve zdroj odchylky. Referenční hodnoty měňte jen při vědomé změně pravidla.

Sady `visual-school` a `visual-workspace` načítají přes Playwright izolované stavy komponent s fiktivními daty. U nového scénáře popište výchozí stav, uživatelský krok a měřitelný výsledek. Před měřením klidové polohy počkejte na konkrétní rozložení nebo dokončení vstupní animace. Při kontrole skoků během pohybu měřte i průběh přechodu.

Pro zopakování části CI ve WebKitu použijte `pnpm --filter @bod/e2e exec playwright install webkit` a potom `BOD_WEBKIT_UI=1 pnpm --filter @bod/e2e exec playwright test --project=webkit-ui --reporter=line`. Výpis uvádí i očekávané a skutečné hodnoty.

### Kontrola okrajů

V sadě `settings-layout` měříme odsazení ovladače otevřené i sbalené navigace a porovnáváme ho s poloměry rohů a osou kategorií. Sada `visual-rules` kontroluje výšku šipek vůči poli data při změně hustoty.

Na lokální demo škole projde `demo-edges` vstupní obrazovky dostupné v navigaci a oznámení v pěti šířkách. Ve Zprávách otevře účastníky skupiny „Organizace projektového dne“. Použijte český demo účet správce nebo učitele s touto skupinou. Proměnnou `BOD_DEMO_STORAGE_STATE` nastavte na absolutní cestu k soukromému souboru Playwright storageState mimo repozitář. Bez ní se tato sada přeskočí. Pro spuštěný vývojový web nastavte `PLAYWRIGHT_BASE_URL` na jeho adresu a spusťte `PLAYWRIGHT_SKIP_WEBSERVER=1 BOD_WEBKIT_UI=1 pnpm --filter @bod/e2e exec playwright test demo-edges --reporter=line`.

### Porovnání snímků

`visual-pixels.spec.ts` snímá sadu ovladačů, ploch, záznamů a navigace ve třech šířkách. Při pevném čase a omezeném pohybu musí každý motiv po návratu vykreslit stejné pixely. Test při rozdílu vypíše počet pixelů a souřadnice obdélníku nebo změnu rozměrů. Obrázky porovnává v paměti. Trvalou změnu společnou všem přepnutím taková kontrola sama neodhalí.

Pro porovnání dvou revizí spusťte druhý místní web s ověřenou verzí na jiném portu. Například `BOD_UI_REFERENCE=http://localhost:3001 BOD_WEBKIT_UI=1 pnpm --filter @bod/e2e exec playwright test visual-pixels --reporter=line` porovná oba weby ve stejném prohlížeči a se stejnými písmy. Používejte pouze syntetické příklady. Záměrnou změnu posuďte na obou verzích před přijetím nové předlohy.

Při porovnání revizí se vedle celé stránky měří také výřez příkladu se stejným textem. Když se text změní, test oznámí změnu obsahu. U shodného textu porovná rozměry a pixely. Změna šířky rodiče může změnit i výřez. Před schválením proto zkontrolujte také okolí prvku. Odchylky se sbírají pro všechny šířky a motivy v jednom běhu.

Pro soukromou místní diagnostiku přidejte `BOD_E2E_DIAGNOSTICS=1` a vynechte `--reporter=line`. V HTML výsledcích Playwrightu pak najdete dvojice snímků vedle sebe. V CI se obrázky nepřikládají. Nepřenášejte diagnostický adresář do repozitáře.

V `visual-school.spec.ts` porovnáváme pracovní plochu rozvrhu po návratu z denního a týdenního pohledu v obou motivech. Syntetický rozvrh se dvěma hodinovými úseky má stálé datum a čas. Test vyžaduje stejný výsledek po návratu v každém prohlížeči samostatně.
