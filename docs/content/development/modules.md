---
title: První vlastní agenda
description: Jak začít rozšíření, které respektuje vlastnictví jádra a jde samostatně distribuovat.
---

Agenda obsahuje manifest a Python balíček. Pokud zatím poskytuje jen API,
nastavte v manifestu `web.enabled` na `false`.
Před distribucí se sestaví, ověří a zařadí do release katalogu.

## Vyzkoušejte první modul lokálně

Pro vlastní agendu použijte [bodx](https://github.com/bodhq/bodx).
Potřebujete Git, Python 3.12, uv a verze Node.js a pnpm uvedené
v [návodu pro lokální vývoj](./setup.md). Pro náhled vyberte revizi
bodu s exportem `@bod/core/preview-v1`. Ověřená vývojová revize je
`67e32c57`. Samotné číslo jádra 0.2.1 nestačí k určení podpory náhledu.

V prázdném pracovním adresáři spusťte následující příkazy.

```sh
git clone https://github.com/bodhq/bod.git bod
git -C bod checkout --detach 67e32c57ad23908424bc88d3c67fd529e3a454da
(cd bod && pnpm install --frozen-lockfile && pnpm gen:client)
git clone https://github.com/bodhq/bodx.git bodx
cd bodx
git checkout --detach 379d176f2f9ebdad02bef7aeff2e0d3da5893e74
uv sync --locked
uv run --locked bodx init ../library --title Knihovna --title-en Library --requires school --against ../bod
uv run --locked bodx check ../library --against ../bod
uv run --locked bodx dev ../library --against ../bod
```

Zdroje vlastní agendy jsou v adresáři `library` vedle obou klonů.
Kontrola vypíše pořadí `school, library`. Na adrese `http://127.0.0.1:4175`
je výchozí účet bez práv. Otevřete **Vývojový náhled** a u **Oprávnění modulu**
vyberte **Všechna deklarovaná**. Po přidělení `library.read` uvidíte prázdnou
Knihovnu. Účet i data jsou simulované. Před předáním škole doplňte licenci,
ověřte serverová oprávnění a otestujte modul proti přesné cílové sestavě.
Pro místní vývoj nepotřebujete záznam ve veřejném registru.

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

## Komunitní moduly

Školní agenda, integrace i převod dat mohou používat stejný manifest
`module.json`. Identitu, závislosti, vlastnictví tabulek a oprávnění kontroluje
[společný balíček bod-module-kit](../../../packages/module-kit/bod_module_kit/__init__.py).
Původ modulu a jeho účel jsou samostatné údaje.

V knihovně školy rozlišujte tři různé informace.

| Zdroj                                                                             | Co z něj zjistíte                                            |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| [Plány](../../../apps/web/src/application/module-library/plans.json)              | Zamýšlený rozsah integrace a podmínky, které zbývá ověřit    |
| [Přehled vydání](../../../apps/web/src/application/module-library/community.json) | Zveřejněné verze, požadované jádro a případné stažení vydání |
| API školy                                                                         | Agendy dostupné v konkrétní instalaci                        |

Přehled vydání je součástí sestavení webu. K jeho zobrazení škola
nepotřebuje připojení k externímu katalogu. Záznam v přehledu nespouští
kód modulu, nepřiděluje oprávnění ani neprovádí instalaci. Příkaz `bod`
pro správu školy používá [katalog instalačních balíčků](releases.md)
konkrétního vydání systému.

### Převzetí přehledu vydání

[Community catalog](../../../.github/workflows/community-catalog.yml) porovná
jednou týdně na výchozí větvi nebo při ručním spuštění na zvolené větvi
školní přehled s verzí z hlavní větve [registru](https://github.com/bodhq/registry).
Čte pouze veřejný index. V souhrnu běhu je zdrojová revize a seznam změn.
Při rozdílu vznikne artefakt s `community.patch`. Po kontrole zdroje a obsahu
použijte na stejné revizi bodu `git apply --check community.patch` a
`git apply community.patch`. Změnu zařaďte k revizi jako běžný pull request.
Úloha nemá práva k zápisu. Školní prohlížeč registr nekontaktuje.

V kořeni bodu ověřte formát místního přehledu. Máte-li nový soubor
`public.json`, ověřte před zápisem jeho původ a revizi. Následující příkazy
postupně zkontrolují místní data, zobrazí změny bez zápisu, převezmou novou
revizi a porovnají výsledek se zdrojem. Před použitím `--write` zkontrolujte
v náhledu vydavatele, verze a stažení z nabídky. Náhled ověřuje stejná
pravidla historie jako zápis. Totožnost vydavatele musíte ověřit zvlášť.

```sh
pnpm catalog:check
pnpm catalog:check /cesta/k/public.json --preview
pnpm catalog:check /cesta/k/public.json --write
pnpm catalog:check /cesta/k/public.json
```

[Validátor přehledu](../../../apps/web/src/application/module-library/community-index.ts)
kontroluje formát, jedinečnost vydání a soulad revize se stavem vydání.
[Při zápisu](../../../apps/web/config/community-index.ts) nelze smazat
historii ani změnit obsah existující verze. Zařazenou verzi lze pouze
stáhnout z nabídky.

### Výběr verze ve školní knihovně

Každý modul má v knihovně jeden detail. Výchozí volbou je nejnovější
zařazená verze pro jádro školy. Pokud taková verze chybí, zobrazí se
nejnovější zařazené vydání s požadavkem na jiné jádro, případně historie
stažených verzí. Shoda verzí jádra sama nedokládá funkčnost modulu.
Školní katalog zobrazuje jen webové agendy. Závislost bez potvrzení
může být na serveru dostupná bez webového rozhraní. Seznam oprávnění
popisuje vlastní oprávnění modulu a neurčuje práva přihlášeného uživatele.

Detail porovnává vlastní oprávnění a závislosti s nejbližší číselně nižší
verzí v registru, i když byla stažena. Uvádí její stav a rozlišuje změnu
názvu oprávnění od přidání nebo odebrání jeho kódu. Výchozí verze pro
porovnání se může lišit od verze ve škole. Ani stejná deklarace nezaručuje
stejný přístup k datům. Před schválením ověřte chování konkrétního balíčku.

Po zařazení prvního vydání nahradí detail modulu plán se stejným ID.
Přímé odkazy zůstávají platné. Stažení se projeví po převzetí nové revize
a opětovném nasazení webu. Školní data ani běžící instalaci tím nezměníte.

### Jak přidat záměr do katalogu

Záměr popisuje budoucí použití a jeho omezení. Nezakládá instalační
balíček, oprávnění ani nový zdroj dat pro školu.

1. V [seznamu plánů](../../../apps/web/src/application/module-library/plans.json)
   přidejte do příslušné skupiny stabilní identifikátor a název.
   Identifikátor musí být jedinečný napříč skupinami i agendami.
2. Do [českého](../../../apps/web/src/application/i18n/plans-cs.json)
   a [anglického](../../../apps/web/src/application/i18n/plans-en.json)
   slovníku přidejte `scope.<id>` pro rozsah a `limit.<id>` pro konkrétní
   podmínku, kterou zbývá ověřit. Nová skupina potřebuje také
   `category.<skupina>`. Pro kontrolu spusťte `pnpm --filter @bod/web typecheck`.
   Lokální plány jsou dostupné i při prázdném přehledu vydání.

## Vestavěný import osob

Import osob je funkce agendy Škola. Profil popisuje konkrétní mapování
sloupců CSV pro tento import. K jeho použití stačí školní server s agendou
Škola a příslušná oprávnění.

Vestavěný [profil osob](../../../modules/school/api/bod_school/import_profiles.py)
popisuje formát CSV, mapování hlaviček, stabilní zdroj, verzi kontraktu,
identifikátor a revizi profilu. Vyžaduje shodnou verzi jádra, agendu `school`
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
