---
title: Agendy a závislosti
description: Co se stáhne při instalaci modulu a jak bezpečně měnit sestavu školy.
---

Modul je instalační jednotka školní agendy. Obsahuje její Python balíček,
frontend a manifest. Nevytváří další API server ani vlastní databázi.

## Proč se někdy přidají další agendy

Učebny potřebují evidenci školy, rozvrh potřebuje učebny a třídnice potřebuje
rozvrh. Instalátor dopočítá skutečné závislosti.

| Zadaný výběr | Výsledná sestava |
| --- | --- |
| `none` | Pouze jádro |
| `school` | Jádro a evidence školy |
| `rooms` | Jádro, evidence školy a prostory |
| `timetable` | Jádro, evidence školy, prostory a rozvrh |
| `classbook` | Jádro a všechny čtyři současné agendy |

```sh
bod install --modules rooms
```

Tento příkaz nestahuje balíčky rozvrhu a třídnice. Stejné závislosti platí
také pro [offline export](../operations/deployment.md#offline-instalace).

## Zjistit a rozšířit sestavu

```sh
bod modules list
bod modules info rooms
bod modules add timetable
```

Správce používá katalog instalovaného vydání. Přidání agendy neznamená
nový kontejnerový obraz celé aplikace. Nezměněné obrazy a již stažené blob
objekty znovu využije Docker a ORAS.

## Odebrat agendu

Nejdřív si zobrazte plán:

```sh
bod modules remove timetable --dry-run
```

Pokud rozvrh používá třídnice, samostatné odebrání rozvrhu se odmítne.
Výslovné `--cascade` zahrne také závislé agendy. Před aktivací nové sestavy
vznikne záloha.

Odebrání agendy zachovává její školní záznamy a historii migrací. Její stránky
a endpointy se přestanou načítat. Při opětovném přidání lze pokračovat
s původními údaji. Nepotřebné závislosti se automaticky neodebírají.

Podrobnosti a hranice mazání dat najdete ve [správě instalace](../operations/deployment.md#správa-instalace).
