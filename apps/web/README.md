# Web

Host React/Vite aplikace. `src/application` načítá instalované moduly,
skládá navigaci a společný přehled. Přihlášení, účet, přístupy a sdílené UI
vlastní `packages/core-web`; instalovatelné agendy jsou v `modules/<id>/web`.
Produkční web jsou statické soubory obsluhované Caddy, bez Node serveru.

```sh
pnpm web:dev
pnpm --filter @bod/web build
BOD_MODULE=school pnpm --filter @bod/web build
```

Jediná Vite konfigurace obsluhuje host i samostatné moduly. Module Federation
sdílí React a veřejné `@bod/core`; `public.ts` je veřejné API agendy.
Interní soubory jiné agendy se neimportují.

[Vývoj](../../docs/content/development/setup.md) | [Architektura](../../docs/content/development/architecture.md) |
[Design system](../../docs/content/development/design-system.md) | [Nasazení](../../docs/content/operations/deployment.md)
