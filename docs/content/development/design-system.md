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

## Ovládání a zpětná vazba

- `Button` provádí akci, `ButtonLink` otevírá hlavní úlohu, `NavigationLink` vede na související stránku a `NavigationButton` mění místní pohled.
- Pro pole použijte `Input`, `Select`, `Checkbox` nebo `ChoiceGroup`. Chybu spojte s příslušným polem. Při selhání uložení zachovejte rozepsaná data.
- `AsyncContent` rozlišuje první načtení, obnovu a chybu. Při obnově ponechte dostupný obsah čitelný. Při výpadku nabídněte opakování.
- Při výběru přílohy předejte `RecordSourceSelect` povolená ID, možnosti a případný dotaz přes `query`. Agenda zajišťuje oprávnění a sestaví popis.
- Název ovladače odvozujte z viditelného textu. Další kontext připojte přes `aria-describedby` nebo `aria-description`. Samostatné ikoně dejte lokalizovaný název.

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
