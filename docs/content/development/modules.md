---
title: První vlastní agenda
description: Jak začít rozšíření, které respektuje vlastnictví jádra a jde samostatně distribuovat.
---

Agenda se skládá z manifestu, Python balíčku a frontendového balíčku.
Před distribucí se sestaví, ověří a zařadí do release katalogu.

## Nejdřív určete vlastníka

Agenda řeší samostatnou školní oblast. Přihlášení, účet, audit nebo obecné
UI patří do jádra. Školní rok a skupiny patří do evidence školy.
Závislost přidejte tehdy, když její data nebo veřejný kontrakt opravdu potřebujete.

## Struktura

```text
modules/library/
  module.json
  api/
    pyproject.toml
    bod_library/
      __init__.py
      models.py
      router.py
  web/
    package.json
    src/
      entry.tsx
      module.ts
      public.ts
      views/
```

Jde o orientační strukturu. Soubory přidávejte podle skutečné odpovědnosti,
ne podle počtu adresářů v jiné agendě. Aktuálním menším příkladem jsou
[prostory](../../../modules/rooms/).

## Manifest

Manifest určuje identitu, závislosti, vlastněné tabulky, routery a oprávnění.
Identifikátor musí odpovídat názvu adresáře. Tabulku ani oprávnění nesmějí
vlastnit dvě agendy. Úplný příklad najdete v [manifestu prostorů](../../../modules/rooms/module.json).

## Backendový vstup

Standardní Python wheel registruje funkci ve skupině `bod.modules`:

```toml
[project.entry-points."bod.modules"]
library = "bod_library:plugin"
```

Funkce vrací `Plugin` z `bod_module_kit` s namespace, verzí a manifestem.
Podívejte se na [funkční vstup prostorů](../../../modules/rooms/api/bod_rooms/__init__.py).
Migrace agendy patří do jejího balíčku; nemažou tabulky při pouhém odebrání
modulu z runtime.

## Frontendový vstup

`entry.tsx` exportuje objekt odpovídající `FrontendModule` z `@bod/core`.
Definice obsahuje identitu, stránky, navigaci a pravidla přístupu.
`public.ts` exportuje rozhraní, které smějí používat ostatní agendy.
Veřejný export v `web/package.json` nastavte na `".": "./src/public.ts"`.
Sestavení od něj odvodí umístění všech tří federovaných vstupů.

Sdílené UI a runtime poskytuje jádro. Jiné agendy nepřebírají interní soubory
modulu a agenda neimportuje hostitelskou `application`.
Referencí je [frontendový vstup prostorů](../../../modules/rooms/web/src/entry.tsx).

## Ověření a distribuce

Nejdříve ověřte typy, hranice importů a konkrétní chování podle
[testovací příručky](testing.md). Samostatný balíček připraví existující nástroj:

```sh
scripts/run uv run --all-packages python -m scripts.packages build library --arch arm64
```

Příkaz předpokládá, že je agenda zapojená do uv/pnpm workspace a má potřebné
manifesty. Nevydávejte odlišný obsah pod stejnou verzí. Celý postup publikace,
platformních variant a release katalogu popisuje [CI a vydávání](releases.md).
