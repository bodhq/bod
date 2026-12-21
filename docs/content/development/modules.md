---
title: První vlastní agenda
description: Jak začít rozšíření, které respektuje vlastnictví jádra a jde samostatně distribuovat.
---

Agenda obsahuje manifest a Python balíček. Pokud zatím poskytuje jen API,
nastavte v manifestu `web.enabled` na `false`.
Před distribucí se sestaví, ověří a zařadí do release katalogu.

## Nejdřív určete vlastníka

Agenda řeší samostatnou školní oblast. Přihlášení, účet, audit nebo obecné
UI patří do jádra. Školní rok a skupiny patří do evidence školy.
Závislost přidejte tehdy, když její data nebo veřejný kontrakt opravdu potřebujete.

## Struktura

```text
modules/library/
  README.md
  module.json
  api/
    pyproject.toml
    bod_library/
      __init__.py
      migrations.py
      models.py
      router.py
      schemas.py
      service.py
      loans.py
      routes/
        __init__.py
        loans.py
  web/
    package.json
    src/
      entry.tsx
      module.ts
      public.ts
      styles.css
      i18n/
        index.ts
        common.ts
        loans.ts
      workspace/views/
        LibraryView.tsx
        LibraryLoadingView.tsx
      loans/
        api.ts
        hooks/useLoans.ts
        views/LoansView.tsx
```

Při založení agendy začněte vstupními soubory, slovníkem a obrazovkami
v `workspace/views`. Další oblasti přidávejte podle potřeby.
[Pravidla členění zdrojů](architecture.md#organizace-zdrojů-agendy) ukazují,
kam patří datové hooky, komponenty a překlady. Menším příkladem je
[kalendář](../../../modules/calendar/web/src/).

V `README.md` popište účel, dostupná rozhraní, přímé závislosti a oprávnění.
Uveďte příklad dotazu včetně povinných parametrů a odkazy do zdrojového kódu.
Příklady najdete v [přehledu agend](../../../modules/README.md).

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
Vstupní funkce používá společné `load_plugin(__name__, "bod-library", __file__)`.
V instalovaném balíčku čte přibalený manifest, při lokálním vývoji manifest
v kořeni agendy. Seznam `routers` v manifestu pro uvedený příklad obsahuje
`["router", "routes.loans"]`. Pořadí v seznamu určuje pořadí registrace
ve FastAPI. Každý uvedený soubor exportuje objekt `router`.

Podívejte se na [funkční vstup prostorů](../../../modules/rooms/api/bod_rooms/__init__.py).
Migrace agendy patří do jejího balíčku; nemažou tabulky při pouhém odebrání
modulu z runtime.

## Frontendový vstup

`module.ts` importuje `./i18n` a exportuje definici s identitou, navigací,
načítací obrazovkou a pravidly přístupu. V `entry.tsx` importujte
`./styles.css`, doplňte stránky a exportujte výsledný objekt typu
`FrontendModule` z `@bod/core`.
`public.ts` exportuje rozhraní, které smějí používat ostatní agendy.
Veřejný export v `web/package.json` nastavte na `".": "./src/public.ts"`.
Sestavení od něj odvodí umístění všech tří federovaných vstupů.

Sdílené UI a runtime poskytuje jádro. Jiné agendy nepřebírají interní soubory
modulu a agenda neimportuje hostitelskou `application`.
Referencí je [frontendový vstup prostorů](../../../modules/rooms/web/src/entry.tsx).

Pro volitelné propojení agend přidejte do veřejného vstupu rozšíření
rozhraní `ModuleExtensions` podle [příkladu úkolů](../../../modules/assignments/web/src/public.ts).
Poskytovatel uvede v `entry.tsx` vedle `extensions` i `extensionVersion: 1`.
Při zapojení do distribuce přiřaďte klíč poskytovateli podle
[pravidel hostitele](architecture.md). V místě použití ošetřete i případ,
kdy `useExtension` vrátí `undefined`.

## Ověření a distribuce

Nejdříve ověřte typy, hranice importů a konkrétní chování podle
[testovací příručky](testing.md). Samostatný balíček připraví existující nástroj:

```sh
scripts/run uv run --all-packages python -m scripts.packages build library --arch arm64
```

Příkaz předpokládá, že je agenda zapojená do uv/pnpm workspace a má potřebné
manifesty. Nevydávejte odlišný obsah pod stejnou verzí. Celý postup publikace,
platformních variant a release katalogu popisuje [CI a vydávání](releases.md).

## Komunitní datové profily

### Implementovaný kontrakt 1

Vestavěný [profil osob](../../../modules/school/api/bod_school/import_profiles.py)
popisuje formát CSV, mapování hlaviček, stabilní zdroj, verzi kontraktu,
identifikátor a revizi profilu. Vyžaduje jádro `0.2.1`, agendu `school`
a oprávnění `school.manage` a `people.manage`. Žádná oprávnění nepřidává.
Vlastníkem schématu a migrací zůstává agenda školy. Profil nemá SQL ani
spustitelné výrazy. Server udržuje vlastní mapování, klient předává pouze
výběr verze, schválený otisk a data.

[Knihovna modulů](../operations/deployment.md#knihovna-modulů-ve-škole)
získá popis přes `GET /api/v1/school/imports/profiles`. Web podporuje
`school-person-csv` v revizi 1. Pro jeden import zachová vybranou revizi
a otisk. Volání `POST /api/v1/school/imports/profile-previews` připraví
náhled. Samostatné potvrzení následně pracuje s revizí tohoto náhledu.

Před vytvořením náhledu se ověří oprávnění, známá verze kontraktu, kompatibilita
jádra a otisk profilu včetně požadovaných práv. Nový otisk musí správce
výslovně vybrat. Automatické převzetí nového otisku klientem by obešlo účel
tohoto kroku. Kontrola otisku sama o sobě neověřuje původ balíčku.

### Návrh pro externí pluginy

Adaptéry jednotlivých systémů mají žít mimo tento repozitář. Před návrhem
adaptéru potřebujeme anonymizovanou ukázku, verzi formátu, kódování a popis
změn mezi dvěma exporty. Pro přijímací řízení musí obsahovat stabilní ID
uchazeče, přihlášky, školy, oboru a kola. U školní evidence potřebujeme
oddělené identifikátory osoby, rodičovské vazby, třídy, školního roku a období
platnosti. Zahrňte shodná jména, sourozence, změnu třídy a zrušenou vazbu.

Budoucí správce rozšíření má před aktivací ověřit podpis vydavatele vůči
schválenému klíči školy, otisk obsahu a verzi kontraktu. Uloží rozhodnutí
správce pro školu, vydavatele, verzi a přesný rozsah oprávnění. Přidání práva
nebo změna vydavatele zastaví aktualizaci do nového schválení. Nepodporovaná
verze či nevyřešená závislost zastaví instalaci před migrací.

Nedůvěryhodný kód se nesmí importovat do procesu API. Případný převodník
poběží v odděleném procesu bez přístupu k databázi, síti a klíčům školy.
Dostane pouze schválený vstup, časový a paměťový limit. Jádro znovu ověří
datový výstup a předá jej existujícímu náhledu agendy. Odebrání zakáže nový
import, zruší oprávnění pluginu a odstraní jeho pracovní soubory. Importované
osoby a historii agendy zachová. Instalátor, úložiště podpisů a izolované
spouštění externího kódu jsou zatím návrh.
