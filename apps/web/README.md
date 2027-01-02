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

Při sestavení Vite vynechá nepoužitá validační schémata generovaného klienta.
Úprava v `config/schema-build.ts` předpokládá, že vytvoření schématu nemá
vedlejší účinky. Po aktualizaci generátoru ověř výstup i
[velikosti balíčků](../../docs/content/development/testing.md#velikost-frontendových-balíčků).
Přehled emoji si ponechává názvy, hledané výrazy a varianty, které využívá výběr v aplikaci.

Adresář `apps/web/tests/` (obdobně `modules/<id>/web/tests/`) obsahuje vizuální ukázky pro E2E testy; samotné jednotkové testy webu žijí v kořenovém `tests/web/`.

[Vývoj](../../docs/content/development/setup.md) | [Architektura](../../docs/content/development/architecture.md) |
[Sdílené rozhraní](../../docs/content/development/design-system.md) | [Nasazení](../../docs/content/operations/deployment.md)
