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
    <a href="./apps/web/README.md"><img src="https://img.shields.io/badge/Next.js-202329?style=flat-square&amp;logo=nextdotjs&amp;logoColor=B9FF08" alt="Next.js"></a>
    <a href="./apps/api/README.md"><img src="https://img.shields.io/badge/FastAPI-202329?style=flat-square&amp;logo=fastapi&amp;logoColor=B9FF08" alt="FastAPI"></a>
    <a href="./apps/api/README.md"><img src="https://img.shields.io/badge/PostgreSQL-202329?style=flat-square&amp;logo=postgresql&amp;logoColor=B9FF08" alt="PostgreSQL"></a>
    <a href="./docs/architecture.md"><img src="https://img.shields.io/badge/Turborepo-202329?style=flat-square&amp;logo=turborepo&amp;logoColor=B9FF08" alt="Turborepo"></a>
    <a href="./docs/deployment.md"><img src="https://img.shields.io/badge/Docker-202329?style=flat-square&amp;logo=docker&amp;logoColor=B9FF08" alt="Docker"></a>
  </p>
  <p>
    <a href="./docs/development.md">Spuštění</a> ·
    <a href="./docs/architecture.md">Architektura</a> ·
    <a href="./docs/deployment.md">Nasazení</a> ·
    <a href="./docs/README.md">Dokumentace</a>
  </p>
</div>

bod je modulární školní informační systém ve vývoji. Vzniká jako dlouhodobý
maturitní projekt. Zaměřujeme se na rozvrh, učebny, skupiny a třídnici.

## Instalace pro školu

Na Linux serveru s Dockerem a Compose, po zveřejnění prvního vydání:

```sh
curl -fsSL https://github.com/bodhq/bod/releases/latest/download/install.sh | sh
~/.local/bin/bod install
```

Průvodce se zeptá na doménu a moduly. Python, uv ani Node.js správce školy
nepotřebuje. Aktualizace je `bod update`, přidání agendy `bod modules add classbook`.
Požadavky, zálohy a offline provoz popisuje [nasazení](docs/deployment.md).

## Vývoj

Lokální prostředí, závislosti a vytvoření prvního správce popisuje
[vývojový návod](docs/development.md).

## Architektura

Monorepo odděluje web, API a sdílený kontrakt. `core` obsahuje společné UI
a infrastrukturu. `modules` obsahují rozšiřitelné školní agendy;
`application` je zapojuje a skládá jejich společný přehled.
TypeScript klient vzniká z OpenAPI; typy API se ručně nepřepisují.

[Struktura projektu a pravidla závislostí](docs/architecture.md).

## Dokumentace

- [Vývoj](docs/development.md), [testování](docs/testing.md) a [CI/vydávání](docs/ci.md).
- [Instalace na školní server](docs/deployment.md), aktualizace a zálohy.
- [Design system](docs/design-system.md) a [směr produktu](docs/roadmap.md).
- [Pravidla spolupráce a přispívání](CONTRIBUTING.md).

## Autoři

Frontend a infrastruktura: [Eliáš Jan Procházka](https://github.com/prochazkaelias23).
Backend: [Filip Nagy](https://github.com/nagyfilip23). Analýza a architektura jsou společné.
Školní podklady jsou oddělené v [docs/project](docs/project/).
Vedoucí práce: @haut. Oponent: @svitek1. Konzultace: @olsavska.
