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
    <a href="https://github.com/bodhq/bod/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/bodhq/bod/ci.yml?branch=main&amp;style=flat-square&amp;label=CI&amp;labelColor=202329" alt="CI — main"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-202329?style=flat-square" alt="Licence MIT"></a>
  </p>
  <p>
    <a href="./apps/web/README.md"><img src="https://img.shields.io/badge/TypeScript-202329?style=flat-square&amp;logo=typescript&amp;logoColor=B9FF08" alt="TypeScript"></a>
    <a href="./apps/web/README.md"><img src="https://img.shields.io/badge/React%20%2B%20Vite-202329?style=flat-square&amp;logo=vite&amp;logoColor=B9FF08" alt="React + Vite"></a>
    <a href="./apps/api/README.md"><img src="https://img.shields.io/badge/FastAPI-202329?style=flat-square&amp;logo=fastapi&amp;logoColor=B9FF08" alt="FastAPI"></a>
    <a href="./apps/api/README.md"><img src="https://img.shields.io/badge/PostgreSQL-202329?style=flat-square&amp;logo=postgresql&amp;logoColor=B9FF08" alt="PostgreSQL"></a>
    <a href="./docs/content/operations/deployment.md"><img src="https://img.shields.io/badge/Docker-202329?style=flat-square&amp;logo=docker&amp;logoColor=B9FF08" alt="Docker"></a>
  </p>
  <p>
    <a href="./docs/content/development/setup.md">Spuštění</a> |
    <a href="./docs/content/development/architecture.md">Architektura</a> |
    <a href="./docs/content/operations/deployment.md">Nasazení</a> |
    <a href="https://docs.bodhq.cz">Dokumentace</a>
  </p>
</div>

bod je modulární školní informační systém ve vývoji. Vzniká jako dlouhodobý
maturitní projekt. Zaměřujeme se na rozvrh, učebny, skupiny a třídnici.

## Instalace pro školu

Na Linux serveru s Dockerem a Compose:

```sh
curl -fsSL https://github.com/bodhq/bod/releases/latest/download/install.sh | sh
~/.local/bin/bod install
```

Průvodce nabídne agendy, doménu a způsob HTTPS. Moduly lze zadat také přes `--modules`. Python, uv ani Node.js správce školy
nepotřebuje. Aktualizace je `bod update`, přidání agendy `bod modules add classbook`.
Požadavky, zálohy a offline provoz popisuje [nasazení](docs/content/operations/deployment.md).

## Vývoj

Lokální prostředí, závislosti a vytvoření prvního správce popisuje
[vývojový návod](docs/content/development/setup.md).

## Architektura

Monorepo odděluje web, API a sdílený kontrakt. `core` obsahuje společné UI
a infrastrukturu. `modules` obsahují rozšiřitelné školní agendy;
`application` je zapojuje a skládá jejich společný přehled.
TypeScript klient vzniká z OpenAPI; typy API se ručně nepřepisují.

[Struktura projektu a pravidla závislostí](docs/content/development/architecture.md).

## Dokumentace

Dokumentaci najdeš na [docs.bodhq.cz](https://docs.bodhq.cz).
Lokálně ji spustíš příkazem `pnpm docs:dev` na `http://localhost:4321`.
Články mají jeden zdroj v `docs/content`; školní podklady zůstávají oddělené.

- [Vývoj](docs/content/development/setup.md), [testování](docs/content/development/testing.md) a [CI/vydávání](docs/content/development/releases.md).
- [Instalace na školní server](docs/content/operations/deployment.md), aktualizace a zálohy.
- [Design system](docs/content/development/design-system.md).
- [Pravidla spolupráce a přispívání](CONTRIBUTING.md).

## Autoři

Frontend a infrastruktura: [Eliáš Jan Procházka](https://github.com/prochazkaelias23).
Backend: [Filip Nagy](https://github.com/nagyfilip23). Analýza a architektura jsou společné.
Školní podklady jsou oddělené v [docs/project](docs/project/).
Vedoucí práce: @haut. Oponent: @svitek1. Konzultace: @olsavska.
