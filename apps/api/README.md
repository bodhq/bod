# bod API

Hostitelská aplikace propojuje FastAPI, společné služby a nainstalované
školní agendy. Pravidla jednotlivých agend najdete v jejich balíčcích
pod [modules](../../modules/README.md).

## Spuštění

Nejprve připravte [lokální prostředí](../../docs/content/development/setup.md).
Pokud už běží databáze a Redis, samotné API spustíte z kořene repozitáře
příkazem `pnpm api:dev`. Interaktivní popis dostupných operací najdete
na [localhost:8000/docs](http://localhost:8000/docs).

## Kde hledat

| Potřebuji | Soubor nebo adresář |
| --- | --- |
| Sestavit aplikaci a připojit agendy | [server/main.py](server/main.py), [server/api/router.py](server/api/router.py) |
| Najít účty, oprávnění a společné služby | [packages/core-api](../../packages/core-api/bod_core/) |
| Upravit konkrétní školní agendu | [Přehled agend](../../modules/README.md), [hranice modulů](../../docs/content/development/architecture.md) |
| Ověřit tělo požadavku, odpověď nebo oprávnění | [OpenAPI](schema/openapi.json), [příručka HTTP API](../../docs/content/development/api.md) |
| Dohledat původní schéma databáze | [server/database.py](server/database.py), [server/compat](server/compat/) |

## Změna kontraktu

Po změně veřejného rozhraní spusťte `pnpm gen:api` a prohlédněte rozdíl
v `apps/api/schema/openapi.json`. Tento soubor patří do commitu.
Generovaný TypeScript klient se sestavuje lokálně.

## Migrace

Při startu se spouští společný migrační postup v `packages/core-api/bod_core/migrations.py`. Staré
databáze nejprve projdou historickým převodem. Další revize se evidují
v `bod_modules`. Účty, relace, audit a původní rozvrhová data se zachovávají.
PostgreSQL navíc vynucuje intervalové EXCLUDE constraints a ochranu zmrazených
závislostí pomocí triggerů. První instalace vyžaduje možnost vytvořit rozšíření
`btree_gist`, případně jeho předchozí instalaci správcem databáze do `public`.

Migrace `20261102_06_rooms_permission` převádí stávající ruční přidělení
oprávnění správy místností na `rooms.manage`.

## Ověření

Z kořene repozitáře můžete spustit cílenou kontrolu validace.

```sh
scripts/run uv run --all-packages pytest --no-cov tests/api/domain/test_http_validation.py
```

[Pravidla testování](../../docs/content/development/testing.md) popisují i oddělené
scénáře s PostgreSQL a Redis. Pro integrační testy vyhraďte samostatnou databázi.
