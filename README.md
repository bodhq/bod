<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/banner-light.svg">
  <img src="docs/assets/banner.svg" alt="bod" width="100%">
</picture>

<p align="center">Školní informační systém od plánování výuky po třídnici. Připravujeme první pilot na fiktivní škole.</p>

<p align="center">
  <a href="#první-spuštění">Spuštění</a> &nbsp;
  <a href="docs/content/getting-started/introduction.md">Průchod pilotem</a> &nbsp;
  <a href="#kde-hledat-v-kódu">Architektura</a> &nbsp;
  <a href="#příkazy-pro-vývoj">Vývoj</a> &nbsp;
  <a href="#provoz-a-podpora">Podpora</a>
</p>

bod je modulární školní informační systém s otevřeným zdrojovým kódem.
Rozvrhář rozdělí výuku do skupin,
přiřadí učebny a zveřejní rozvrh. Učitel na něj naváže zápisem do třídnice
a docházkou. Žáci a rodiče vidí, co je čeká a co se změnilo. Škola si
vybere, které agendy bude používat.

> [!NOTE]
> **bod je rozpracovaný maturitní projekt.** Vyvíjejí ho výhradně Eliáš Jan Procházka
> a Filip Nagy. Během maturitní práce nepřijímáme externí příspěvky.
> Zpětnou vazbu vítáme.

## První spuštění

Veřejný instalátor zatím není k dispozici. Pro zkoušení vývojové verze
použijte fiktivní školní data.

Připravte si Git, Docker s doplňkem Compose, [Node.js](.nvmrc), pnpm 9.0.0,
Python 3.12 a uv. V CI používáme uv 0.11.0. Pokud používáte Corepack,
zpřístupněte si nejdřív příkaz pnpm pomocí `corepack enable pnpm`.

```sh
git clone https://github.com/bodhq/bod.git
cd bod
pnpm install --frozen-lockfile
pnpm dev:setup
cp -n .env.example .env
pnpm db:dev
pnpm dev
```

Pro přehled spusťte `pnpm run help`. Prostředí zkontrolujete přes `pnpm dev doctor`.
Samostatně můžete spustit třeba `pnpm dev web`, `pnpm test api` nebo `pnpm test web`.
[Propojení s bodx](docs/content/development/setup.md#komunitní-modul-vedle-is)
umožní vedle IS vyvíjet i vlastní modul.

Příkaz `pnpm dev:setup` nastaví kontroly Gitu, připraví prostředí Pythonu
a vygeneruje klienta API. Přístupové údaje ponechte v lokálním souboru
`.env`. [Vzorová konfigurace](.env.example) počítá s PostgreSQL na portu 5433
a Redisem na portu 6379. Pokud změníte porty, upravte i adresy připojení.
Nastavení cookies pro místní HTTP používejte jen při vývoji.

API při startu provede databázové migrace. Jakmile [kontrola dostupnosti](http://localhost:8000/health)
vrátí `ok`, otevřete druhý terminál a v kořeni projektu vytvořte prvního správce.

```sh
scripts/run uv run --locked --all-packages python -m server.scripts.bootstrap_admin
```

Otevřete [aplikaci](http://localhost:3000), přihlaste se jako `root` a změňte
dočasné heslo vypsané v terminálu. Opakované spuštění příkazu existujícího
správce nezmění. Další postupy najdete v [návodu pro vývoj](docs/content/development/setup.md).

## Kde hledat v kódu

| Adresář                                                 | Co obsahuje                                                                             |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [apps/web](apps/web/README.md)                          | Web v Reactu a TypeScriptu, sestavení přes Vite, Tailwind CSS a Module Federation       |
| [apps/api](apps/api/README.md)                          | Server FastAPI, validaci přes Pydantic, práci s daty pomocí SQLModel a spuštění migrací |
| [packages](packages/)                                   | Společné části webu a API, nástroje pro moduly a konfiguraci generovaného klienta       |
| [modules](modules/README.md)                            | Instalovatelné agendy s vlastními manifesty, serverovou částí a webovým rozhraním       |
| [tests](tests/)                                         | Testy API, webu, instalace a vývojových nástrojů                                        |
| [scripts](scripts/) a [deploy](deploy/)                 | Kontroly, sestavení balíčků, instalaci a správu serveru                                 |
| [apps/docs](apps/docs/) a [docs/content](docs/content/) | Web dokumentace v Astro a zdrojové články                                               |

Jádro zajišťuje společné služby včetně přihlášení a oprávnění.
[Architektura aplikace](docs/content/development/architecture.md) popisuje,
jak se k němu připojují agendy. [Schéma OpenAPI](apps/api/schema/openapi.json)
zahrnuje všechny agendy. Školní server zpřístupňuje jen operace nainstalovaných modulů.

## Příkazy pro vývoj

| Příkaz                      | Účel                                                                |
| --------------------------- | ------------------------------------------------------------------- |
| `pnpm lint` a `pnpm format` | Zkontrolovat kód a upravit formátování                              |
| `pnpm typecheck`            | Ověřit typy v Pythonu a TypeScriptu                                 |
| `pnpm test`                 | Spustit testy API, instalace, nástrojů a webu                       |
| `pnpm test:e2e`             | Ověřit uživatelské postupy v Chromiu                                |
| `pnpm test:load`            | Změřit odezvu izolované instalace při souběžné práci více uživatelů |
| `pnpm check:api`            | Porovnat server s verzovaným schématem bez přepsání souboru         |
| `pnpm gen:api`              | Po změně rozhraní aktualizovat schéma i klienta                     |
| `pnpm build`                | Ověřit schéma a sestavit web i jednotlivé agendy                    |
| `pnpm check`                | Ověřit schéma, kvalitu kódu, typy, testy a sestavení webu           |
| `pnpm docs:dev`             | Otevřít místní náhled dokumentace                                   |

[Návod k testování](docs/content/development/testing.md) popisuje instalaci
prohlížeče i přípravu samostatných testovacích databází. Před změnou
rozhraní si přečtěte [návod k API](docs/content/development/api.md).

## Provoz a podpora

<p align="center">
  <a href="https://bodhq.cz/"><strong>Web projektu</strong></a> &nbsp;
  <a href="https://docs.bodhq.cz/">Nápověda</a> &nbsp;
  <a href="https://discord.gg/EVzeUAKp7c">Discord</a> &nbsp;
  <a href="https://github.com/bodhq/bod/issues/new/choose">Nahlásit chybu</a>
</p>

Školní instalace používá Linux a Docker Compose. Společně spouští Caddy,
API, PostgreSQL a Redis. Instalátor vybírá balíčky podle katalogu vydání
a architektury serveru. Vývojová konfigurace Compose spouští jen databázi
a Redis. Správci stávajících instalací najdou v nápovědě
[postup zálohy a obnovy](docs/content/operations/deployment.md).

[Chybu nahlaste](https://github.com/bodhq/bod/issues/new/choose) na fiktivním
příkladu. [Bezpečnostní problémy oznamte soukromě](.github/SECURITY.md).

## Využití umělé inteligence při vývoji

Nástroje umělé inteligence pomáhaly s návrhem architektury a rozhraní,
psaním a úpravami kódu,
hledáním chyb, přípravou testů, dokumentací a nastavením průběžných kontrol.
Samotné sestavování rozvrhu využívá řešič OR-Tools. Za porozumění
odevzdané práci, kontrolu kódu, testování a údržbu odpovídají autoři projektu.

## Licence

Zdrojový kód bodu je dostupný pod [licencí MIT](LICENSE). Při dalším šíření
kopií nebo podstatných částí zachovejte oznámení o autorských právech a text
licence. Pravidla pro [přispívání k maturitní práci](CONTRIBUTING.md) se týkají
vývoje v tomto repozitáři.

Převzaté knihovny, data a [písmo Plus Jakarta Sans](apps/web/public/fonts/OFL.txt)
mají vlastní licenční podmínky. Umístění licencí v sestavené aplikaci popisuje
[návod k vydávání](docs/content/development/releases.md#licence-webu).
