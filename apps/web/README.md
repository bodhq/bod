# bod web

Frontend v Next.js a Reactu. Příkazy spouštěj z kořene repozitáře.

| Část | Odpovědnost |
| --- | --- |
| `src/app` | Routy a serverové hranice |
| `src/core` | Povinné jádro: přihlášení, účet, přístupy, UI, API a obecné evidence |
| `src/application` | Zapojení agend, navigace a společný přehled |
| `src/modules` | Rozšiřitelné školní agendy, jejich views, hooky a data |
| `public/brand` | Tokeny a generované podklady identity |

```sh
pnpm web:dev
```

Před prvním spuštěním připrav prostředí a API klienta podle
[vývojového návodu](../../docs/development.md).

[Architektura](../../docs/architecture.md) ·
[Design system](../../docs/design-system.md) ·
[Testování](../../docs/testing.md#web) ·
[Nasazení](../../docs/deployment.md)
