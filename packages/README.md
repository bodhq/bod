# Sdílené balíčky (`packages/`)

Tato složka drží sdílenou infrastrukturu jádra, na které staví hostitelské aplikace v `apps/` a všechny vestavěné i vnější agendy v `modules/`.

| Balíček                          | Jazyk              | Odpovědnost                                                                                                                           |
| -------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `core-api` (`bod-core`)          | Python 3.12        | Autentizace, relace, RBAC, audit, média a antivirus, oznámení/Web Push, soukromí, idempotentní příkazy, migrace a zavaděč modulů.     |
| `module-kit` (`bod-module-kit`)  | Python 3.12        | Validátor manifestů `module.json`, kontrola vlastnictví tabulek a oprávnění, DAG závislostí a Hatchling hook.                         |
| `core-web` (`@bod/core`)         | TypeScript / React | Sdílené UI primitiva (`@base-ui/react`), design tokeny, API klient, i18n, stavové vrstvy a náhledový kontrakt `@bod/core/preview-v1`. |
| `api-client` (`@bod/api-client`) | TypeScript         | Generované SDK a schémata Zod z `apps/api/schema/openapi.json` (`pnpm gen:client`). Zdrojové `src/` se necommitují.                   |

## Hranice vrstev

- `core-web/src/ui` nesmí importovat `@bod/api-client`, `@modules/*` ani `@application/*`.
- `core-api` funguje samostatně bez jakékoli školní agendy (`BOD_MODULES=none`).
