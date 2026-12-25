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

## Ovládání a zpětná vazba

- `Button` provádí akci, `ButtonLink` otevírá hlavní úlohu, `NavigationLink` vede na související stránku a `NavigationButton` mění místní pohled.
- Pro velké plochy s přímou akcí použijte `Button` s `size="tile"`. Volitelný `accent` nastaví barvu jen pro tuto volbu. Význam vyjádřete také textem nebo ikonou.
- Po úspěšném odeslání výchozí akcí „Uložit“ zobrazí `CommandForm` potvrzení sám. Při vlastní akci se `submitLabel` zobrazuje výsledek příslušná obrazovka. Pro krátká oznámení použijte `toast` z `@bod/core`. Společný `Toaster` je zobrazí i v dialogu a na celé obrazovce.
- Pro pole použijte `Input`, `Select`, `Checkbox` nebo `ChoiceGroup`. Chybu spojte s příslušným polem. Při selhání uložení zachovejte rozepsaná data.
- Začátek a konec jednoho období vybírejte společně. Pro dny použijte `DateRangePicker`, pro termín s časem `DateTimeRangePicker` a pro čas bez data `TimeRangePicker`. Po potvrzení aktualizujte obě hodnoty `{ from, to }` najednou. Samostatný termín ponechte v jednom poli.
- U rozsahu dní je poslední vybraný den součástí období. Pokud API očekává první den mimo období, převeďte ho až při čtení a ukládání. U polí evidence s `exclusiveEnd` převod zajišťuje formulář. Volitelný konec povolte přes `allowOpenEnd`, neměnný začátek přes `fixedStart`.
- Pro termín během jediného dne nastavte `singleDay`. Hodnoty data a času předávejte v místním čase školy ve formátu `YYYY-MM-DDTHH:mm`, samotný čas ve formátu `HH:mm`.
- `AsyncContent` rozlišuje první načtení, obnovu a chybu. Při obnově ponechte dostupný obsah čitelný. Při výpadku nabídněte opakování.
- Při výběru přílohy předejte `RecordSourceSelect` povolená ID, možnosti a případný dotaz přes `query`. Agenda zajišťuje oprávnění a sestaví popis.
- Název ovladače odvozujte z viditelného textu. Další kontext připojte přes `aria-describedby` nebo `aria-description`. Samostatné ikoně dejte lokalizovaný název.
- Pro bublinové nápovědy používejte `Tooltip`. Komponenty `Button`, `NavigationButton` a `Link` do něj předávají vlastnost `title` automaticky. Na HTML prvcích nativní `title` vynechte. U obrázků zachovejte alternativní text v `alt`.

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

## Formulář v dialogu

V komponentě `Dialog` použijte `FormActions`. Pokud jsou tlačítka mimo
formulář, předejte v `form` jeho ID. Pro průběh ukládání a chybu celé
operace slouží `SaveStatus` ve vlastnosti `status`. Chybu konkrétního
pole předejte přes `error` přímo tomuto poli.

Při přechodu mezi kroky změňte `contentKey`, například z `edit` na `review`.
Dialog vrátí fokus na nadpis a zobrazí začátek nového kroku. Během psaní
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
