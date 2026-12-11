---
title: Benchmark generátoru
description: Opakovatelné vstupy, ověřený referenční rozvrh a měření sestavení.
---

# Benchmark generátoru

Benchmark odděluje správnost zadání, nalezení prvního úplného rozvrhu a následné
zlepšování. Čas prvního řešení není důkazem optimality. Časový limit bez výsledku
není důkazem neřešitelnosti.

## Příprava vzorku

`scripts/prepare_timetable_benchmark.py` připravuje lokální vzorek technického
lycea se třemi třídami. Vychází z existujících účtů, skupin a úvazků pro první
a druhý ročník. Dotace ověřuje proti [učebnímu plánu 2026](https://www.spseplzen.cz/wp-content/uploads/2026/11/ucebni-plan-TL_2026.pdf).
Učitelé, rozdělení žáků, budovy a časy přesunů jsou syntetická data.

Nastav `SOURCE_VERSION` na UUID zdrojové varianty. Nejdřív spusť přípravu bez
zápisu; `--apply` vytvoří samostatný plán s prázdným plátnem a doplní společné
prostorové podklady. Existující varianty a jejich výsledky zachovává. Příprava
vyžaduje místní databázi, její zálohu a žádné aktivní generování.

```sh
scripts/run uv run --all-packages python scripts/prepare_timetable_benchmark.py \
  --source "$SOURCE_VERSION"

scripts/run uv run --all-packages python scripts/prepare_timetable_benchmark.py \
  --source "$SOURCE_VERSION" --apply --output "$FIXTURE_FILE"
```

Vzorek obsahuje 32, 32 a 33 hodin týdně na žáka, včetně souběžných cvičení IKT.
Součet učitelských hodin zahrnuje jednotlivé skupiny. Příprava kontroluje
kapacitu a typ dostupných učeben i dotace žáků. Výsledek stále potřebuje úplné
sestavení a doménovou kontrolu.

## Větší syntetický případ

Ze vzorku a jeho úplného ověřeného výsledku lze vytvořit větší vstup:

```sh
python scripts/timetable_benchmark.py scale \
  --input "$FIXTURE_FILE" --solution "$SOLUTION_FILE" \
  --copies 14 --output "$CASE_DIRECTORY"
```

Čtrnáct kopií tvoří 42 tříd a 1 848 učitelských hodin. Jde o zátěž nad osnovami
prvních dvou ročníků. Učitelé se sdílejí napříč třídami, kapacity a typy učeben
zůstávají závazné. Obměny časů zachovávají bloky a obědovou pauzu. Výstupní
referenční rozvrh ověř doménovou kontrolou před použitím případu pro porovnávání.

- `inputs.json` obsahuje zmrazené podklady a prázdné plátno.
- `reference.json` obsahuje oddělený známý rozvrh pro kontrolu řešitelnosti.
- `summary.input_hash` určuje přesnou sadu vstupů.

## Měření

```sh
scripts/run uv run --all-packages python scripts/timetable_benchmark.py run \
  "$CASE_DIRECTORY" --seconds 300 --first-feasible
```

Pro měření zlepšování vynech `--first-feasible`. Příkaz čte pouze `inputs.json`,
referenční rozvrh solveru nepředává a do databáze nezapisuje. Každý běh ukládá
do samostatné podsložky `runs` parametry, fáze ve výstupu, čas prvního úplného
řešení, konečný stav a případný výsledek. Souhrn zaznamenává hash vstupu i kódu
a verze Pythonu a OR-Tools.

Při porovnávání zachovej stejný vstup, prostředí a rozpočet. Proveď více běhů
na klidném počítači. Ověř celý vrácený rozvrh; samotná hodnota penalizace
nenahrazuje kontrolu kolizí, skupin, učeben, bloků a přestávek.
