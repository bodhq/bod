---
title: Co je bod
description: Školní systém složený z jádra a agend, které si škola skutečně zvolí.
---

bod spojuje školní agendy do jednoho prostředí. Škola instaluje společné jádro
a vybírá moduly podle toho, co chce používat. Jeden účet může mít více rolí;
oprávnění určují dostupné údaje i povolené změny.

## Co patří do jádra

Přihlášení, účty, role, oprávnění, audit a společné ovládací prvky jsou součástí
jádra. Nemusíte kvůli nim instalovat školní agendu. API běží jako jeden proces,
data ukládá do PostgreSQL a web obsluhuje Caddy.

## Dostupné agendy

| Agenda | Identifikátor | Co pokrývá |
| --- | --- | --- |
| Evidence školy | `school` | Školní roky, osoby, třídy, skupiny a předměty |
| Prostory | `rooms` | Místnosti, jejich umístění a návaznosti |
| Rozvrh | `timetable` | Přípravu, publikování a prohlížení výuky |
| Třídnice | `classbook` | Zápisy hodin, docházku a žádosti o omluvení absence |

Školní matrika a legislativní výstupy nejsou součástí těchto agend.

## Vyberte si další krok

- **Správce školy:** pokračujte [instalací](../operations/deployment.md#online-instalace).
- **Vývojář:** připravte si [lokální prostředí](../development/setup.md).
- **Autor rozšíření:** nejprve projděte [hranice jádra a agend](../development/architecture.md#vlastnictví),
  potom [postup vytvoření agendy](../development/modules.md).

