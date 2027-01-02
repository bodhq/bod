---
title: Agendy a závislosti
description: Co se stáhne při instalaci modulu a jak bezpečně měnit sestavu školy.
---

Modul je instalační jednotka školní agendy. Obsahuje její Python balíček,
manifest a podle dostupnosti také webové rozhraní. Využívá společný server
a databázi školy.

## Knihovna v nastavení školy

V nastavení systému otevřete knihovnu a vyberte nainstalovanou agendu.
Uvidíte její verzi, požadované agendy i ty, které ji využívají. Pokud se
agenda nespustila, knihovna ukáže, ve které části načítání nastala chyba.
Když například Rozvrhu chybí Učebny a jsou v katalogu školy, můžete přejít
rovnou na jejich detail. Po opravě obnovte web.

V nabídce importních profilů se zobrazí také důvod, proč nelze konkrétní
revizi schválit. Při změně požadovaných oprávnění nebo sloupců importu
zkontrolujte, zda má škola odpovídající verzi webu a serveru.

## Co znamená nabídka Komunita

V knihovně otevřete **Komunita**. Školní web používá kopii přehledu
z [registru modulů](https://registry.bodhq.cz/), kterou dostal při sestavení.
Při prohlížení seznamu neposílá registru údaje školy. Odkaz na registr
otevře externí web. Číslo revize označuje verzi přehledu, nikoli verzi jádra.

Plánovaný modul zatím nemá vydání. U vydaného modulu porovnejte požadovanou
verzi jádra, závislosti a oprávnění. Staženou verzi nepřebírejte. Zobrazení
modulu v přehledu nic neinstaluje. Po převzetí balíčku správcem zkontrolujte
v části **Agendy**, co je ve škole skutečně dostupné.

## Jak poznat dostupnost webu

Tabulka níže popisuje zdrojové soubory v této větvi. Před instalací
porovnejte poznámky ke konkrétnímu vydání s jeho katalogem `release.json`.
Pokud má agenda v `modules` nastavení `web.enabled` rovné `false`, balíček
neobsahuje její webové rozhraní. Samotná přítomnost agendy ve výpisu
`bod modules list` nestačí. Ani značka v Gitu sama o sobě nezaručuje,
že je instalátor veřejně dostupný.

Ve zdrojích pod značkou [v0.2.1](https://github.com/bodhq/bod/tree/v0.2.1/modules)
mají webové rozhraní jen evidence školy, učebny, rozvrh a třídnice.
V kandidátu `0.2.2` (pre-release) mají API i webové rozhraní všech deset agend;
hlavním ověřovaným rozsahem pilotu a první stabilní verze je jádro, evidence školy,
učebny, rozvrh (včetně suplování) a třídnice, zatímco zbývajících šest agend je
zahrnuto jako náhled k postupnému dotažení.

Pro první vyzkoušení použijte [spuštění ze zdrojů](../development/setup.md).

## Proč se někdy přidají další agendy

Učebny potřebují evidenci školy, rozvrh potřebuje učebny a třídnice potřebuje
rozvrh. Instalátor dopočítá skutečné závislosti.

| Zadaný výběr    | Výsledná sestava                         | `v0.2.1`  | Kandidát `0.2.2`          |
| --------------- | ---------------------------------------- | --------- | ------------------------- |
| `none`          | Pouze jádro                              | Web a API | Jádro (hlavní rozsah)     |
| `school`        | Jádro a evidence školy                   | Web a API | Web a API (hlavní rozsah) |
| `rooms`         | Jádro, evidence školy a prostory         | Web a API | Web a API (hlavní rozsah) |
| `timetable`     | Jádro, evidence školy, prostory a rozvrh | Web a API | Web a API (hlavní rozsah) |
| `classbook`     | Jádro, škola, učebny, rozvrh a třídnice  | Web a API | Web a API (hlavní rozsah) |
| `communication` | Jádro, škola a komunikace                | Pouze API | Web a API (náhled)        |
| `grading`       | Jádro, škola a hodnocení                 | Pouze API | Web a API (náhled)        |
| `assignments`   | Jádro, škola a úkoly                     | Pouze API | Web a API (náhled)        |
| `calendar`      | Jádro, škola a školní kalendář           | Pouze API | Web a API (náhled)        |
| `forms`         | Jádro, škola a formuláře                 | Pouze API | Web a API (náhled)        |
| `reservations`  | Jádro, škola, učebny a rezervace         | Pouze API | Web a API (náhled)        |

Dostupnost konkrétní agendy ověřte v katalogu svého vydání. Nové agendy
nepřidělují oprávnění stávajícím rolím automaticky. Správce je nastaví
ve správě přístupu. Správa agendy a právo provádět její běžné operace
jsou samostatná oprávnění; podle pracovního místa mohou být potřeba obě.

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
