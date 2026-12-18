<div align="center">
  <p>
    <img src="./docs/assets/banner.svg" alt="bod" width="100%">
  </p>
  <p>
    <strong>Nová generace školních systémů.</strong><br>
    Navrženo pro lepší školu. Od studentů, pro studenty.
  </p>
  <p><sub>#myslimenabudoucnost</sub></p>
  <p>
    <a href="https://www.bodhq.cz/">Ukázka</a> |
    <a href="https://docs.bodhq.cz/">Nápověda</a> |
    <a href="https://discord.gg/EVzeUAKp7c">Discord</a> |
    <a href="CONTRIBUTING.md">Jak přispět</a>
  </p>
</div>

**bod** je otevřený školní informační systém. Rozvrhář připraví výuku,
učitel zapíše hodinu a žák nebo rodič vidí, kdy a kde se vyučuje.
Škola si vybírá [agendy](modules/README.md) podle svých potřeb.

## Vyzkoušet bod

- [Projděte si ukázkový rozvrh](https://www.bodhq.cz/#rozvrh) přímo v prohlížeči.
- [Sestavte první rozvrh](docs/content/guides/planning.md) nebo si otevřete [návod podle své role](https://docs.bodhq.cz/).
- [Přidejte se na Discord](https://discord.gg/EVzeUAKp7c) a řekněte nám, kde se při práci zaseknete.

Větev `main` obsahuje vývojovou verzi. Veřejný instalátor teď není dostupný.
Pro zkoušení použijte fiktivní školní data. Správci existujících instalací
najdou [postup zálohy a obnovy](docs/content/operations/deployment.md#záloha-a-obnova) v nápovědě.

## Spustit ze zdrojů

Připravte si Git, Docker s Compose, Node.js, pnpm, Python a uv.
[Požadované verze a založení správce](docs/content/development/setup.md).

```sh
git clone https://github.com/bodhq/bod.git
cd bod
pnpm install --frozen-lockfile
pnpm dev:setup
cp -n .env.example .env
pnpm db:dev
pnpm dev
```

Otevřete [web na portu 3000](http://localhost:3000). Po startu API spusťte
v druhém terminálu z kořene repozitáře příkaz pro prvního správce.

```sh
scripts/run uv run --all-packages python -m server.scripts.bootstrap_admin
```

## Kde začít v kódu

| Cíl | Výchozí místo |
| --- | --- |
| Najít obrazovku nebo operaci konkrétní agendy | [modules](modules/README.md) |
| Porozumět webu a serveru | [apps/web](apps/web/README.md), [apps/api](apps/api/README.md) |
| Upravit nápovědu | [Zdrojové články](docs/content/), [web dokumentace](apps/docs/), [návod](docs/content/development/documentation.md) |
| Změnit společné chování | [Jádro webu](packages/core-web/src/), [jádro API](packages/core-api/bod_core/) |
| Upravit rozhraní mezi klientem a serverem | [OpenAPI a generování klienta](docs/content/development/api.md) |
| Spustit kontroly nebo přidat scénář | [Testy](docs/content/development/testing.md) |
| Najít provozní příkazy a sestavení balíčků | [deploy](deploy/), [scripts](scripts/), [mapa kódu](docs/content/development/code-map.md) |

## Zpětná vazba

[Chybu nebo návrh](https://github.com/bodhq/bod/issues/new/choose) popište na
fiktivním příkladu. [Bezpečnostní problém nahlaste soukromě](.github/SECURITY.md).
S účtem, heslem nebo opravou osobních údajů pomůže správce vaší školy.

Projekt vzniká jako maturitní práce Eliáše Jana Procházky a Filipa Nagye.
Kód je dostupný pod [licencí MIT](LICENSE).
