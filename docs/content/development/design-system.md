---
title: Sdílené rozhraní
description: Jak sestavit obrazovku agendy ze společných komponent a ověřit její ovládání.
---

# Sdílené rozhraní

Webové agendy importují komponenty z [veřejného rozhraní `@bod/core`](../../../packages/core-web/src/index.ts).
Než vytvoříte vlastní ovládací prvek, projděte [knihovnu komponent](../../../packages/core-web/src/ui/).
Pravidla školní agendy, překlady a volání API zůstávají u vlastníka obrazovky.

## Rozložení

| Potřeba | Komponenty |
| --- | --- |
| Běžná stránka nebo nastavení | `ModuleLayout`, `Page`, `Section`, `Panel` a `PanelHeader` |
| Přehled s více sloupci | `ModuleLayout` s variantou `wide`, případně `ContentColumns` |
| Souvislá pracovní plocha | `MasterDetail` s variantou `workspace`, `WorkspaceHeader`, `WorkspaceDocument` |
| Filtrování a porovnání záznamů | `PanelToolbar`, `DataTable` s popiskem a stabilním klíčem řádku |
| Delší postup | `StepProgress` a samostatný obsah kroku |

Pro hlavní nadpis obrazovky použijte `<PanelHeader variant="page">` uvnitř
`Panel`. Název a hlavní akci v `actions` ponechte na místě i u prázdného seznamu.
Pod hlavičku patří `PanelToolbar` s hledáním a filtry. Pokud mají pole popisky
a sousedí s tlačítky, zarovnejte je pomocí `align="end"`. Pro oddíly ponechte
výchozí `PanelHeader`, pro jejich podnadpisy použijte `level="h3"`. Samostatný
nadpis položky bez akcí může použít `<h3 className="ui-item-title">`.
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

- `Button` provádí akci, `ButtonLink` otevírá hlavní úlohu, `NavigationLink` vede na související stránku a `NavigationButton` mění místní pohled.
- Pro velké plochy s přímou akcí použijte `Button` s `size="tile"`. Volitelný `accent` nastaví barvu jen pro tuto volbu. Význam vyjádřete také textem nebo ikonou.
- Po úspěšném odeslání výchozí akcí „Uložit“ zobrazí `CommandForm` potvrzení sám. Při vlastní akci se `submitLabel` zobrazuje výsledek příslušná obrazovka. Pro krátká oznámení použijte `toast` z `@bod/core`. Společný `Toaster` je zobrazí i v dialogu a na celé obrazovce.
- Pro pole použijte `Input`, `Select`, `Checkbox` nebo `ChoiceGroup`. Chybu spojte s příslušným polem. Při selhání uložení zachovejte rozepsaná data.
- Pro přechod na jiný den nebo týden použijte `DatePicker` s volbou `navigation`. Výběr se projeví ihned. Pokud v okolí chybí název dne, zapněte `showWeekday`. Ve formulářích ponechte výchozí potvrzení. Procházení měsíců nesmí měnit uloženou hodnotu.
- Začátek a konec jednoho období vybírejte společně. Pro dny použijte `DateRangePicker`, pro termín s časem `DateTimeRangePicker` a pro čas bez data `TimeRangePicker`. Po potvrzení aktualizujte obě hodnoty `{ from, to }` najednou. Samostatný termín ponechte v jednom poli.
- U rozsahu dní je poslední vybraný den součástí období. Pokud API očekává první den mimo období, převeďte ho až při čtení a ukládání. U polí evidence s `exclusiveEnd` převod zajišťuje formulář. Volitelný konec povolte přes `allowOpenEnd`, neměnný začátek přes `fixedStart`.
- Pro termín během jediného dne nastavte `singleDay`. Hodnoty data a času předávejte v místním čase školy ve formátu `YYYY-MM-DDTHH:mm`, samotný čas ve formátu `HH:mm`.
- `AsyncContent` rozlišuje první načtení, obnovu a chybu. Při obnově ponechte dostupný obsah čitelný. Při výpadku nabídněte opakování.
- Při výběru přílohy předejte `RecordSourceSelect` povolená ID, možnosti a případný dotaz přes `query`. Agenda zajišťuje oprávnění a sestaví popis.
- Název ovladače odvozujte z viditelného textu. Další kontext připojte přes `aria-describedby` nebo `aria-description`. Samostatné ikoně dejte lokalizovaný název.
- Pro bublinové nápovědy používejte `Tooltip`. Komponenty `Button`, `NavigationButton` a `Link` do něj předávají vlastnost `title` automaticky. Na HTML prvcích nativní `title` vynechte. U obrázků zachovejte alternativní text v `alt`.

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

## Volba způsobu otevření

Stejnou úlohu otevírejte ze všech míst stejně. Výběr hodnoty a nabídku
akcí umístěte do `Popover`, změnu jediného údaje přímo k hodnotě.
Pro náhled detailu vedle seznamu použijte `Dialog` s `placement="end"`
a `showCancel`. Potvrzení a krátké úpravy patří do běžného dialogu.
Nevkládejte další dialog do otevřeného dialogu.

Pro vytvoření záznamu, import a vícekrokovou práci použijte `TaskPage`.
Původní obrazovka zůstává připojená a zachovává filtry. Návrat na stránku
přes `onClose` chraňte pomocí `useDiscardChanges`, odchod z agendy pomocí
`useUnsavedChanges`. Pro návrat o krok použijte `FormActions.onBack`.
Při změně kroku změňte `contentKey`, aby se fokus přesunul na začátek
obsahu. Při psaní klíč neměňte.

`RecordDialog` otevírá tvorbu záznamu a formuláře s více než šesti poli
na stránce. Pro krátký příkaz nad existujícím záznamem slouží
`operation="action"`. Pro úpravu záznamu předejte `editing`.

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
