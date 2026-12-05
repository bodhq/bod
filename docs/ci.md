# CI a vydávání

GitHub zajišťuje kontroly a vydání, GitLab je školní mirror a sestavuje PDF.
Workflow volá stejné příkazy `pnpm` jako vývojář. Závislosti zamykají uv a pnpm.
`scripts/ci.py` řeší pouze metadata PR a výběr ovlivněných jobů.

Pull request spouští jen části ovlivněné změnou. Kontroly sdílí jedno prostředí;
balíčky agend se sestavují paralelně. Jádro API se sestavuje jednou pro danou
architekturu. Neexistuje matice kombinací modulů ani obraz API/web pro každou
sestavu. Dokumentační změna nespouští sestavování aplikace.

## Release

1. Nastav `deploy/VERSION` a verze změněných balíčků. API a web jedné agendy
   mají stejnou verzi; manifesty deklarují skutečné závislosti.
2. Po kontrole změn vytvoř tag odpovídající `deploy/VERSION`.
3. CI sestaví jádro na nativních amd64/arm64 runnerech a publikuje multiarch
   obraz `ghcr.io/bodhq/bod/api`.
4. Nezávisle sestaví wheels a frontendové balíčky. ORAS je publikuje jako OCI
   artefakty pod tagy v existujícím veřejném repozitáři `ghcr.io/bodhq/bod/web`.
5. Katalog `release.json` připne všechny artefakty na digest. Instalační
   binární soubory obsahují tento katalog, ORAS, licence a Compose šablony.
6. CI připraví draft GitHub release s instalátory pro amd64/arm64 a glibc/musl,
   bootstrap skriptem, katalogem a kontrolními součty. Zveřejnění draftu je
   poslední krok po ověření dostupnosti artefaktů.

Školní instalace nepoužívá zdrojový checkout ani sestavování. Offline vydání
připraví `bod export` ze stejných publikovaných artefaktů pro zvolenou
architekturu. Není nutné předem publikovat archivy všech kombinací modulů.

## Lokálně

```sh
pnpm install --frozen-lockfile
pnpm setup
pnpm lint
pnpm typecheck
scripts/run uv run --all-packages python scripts/packages.py build school
```

Lint a typy mají vlastní příkazy. `pnpm test` spouští jednotkové sady,
`pnpm test:e2e` scénáře prohlížeče. `pnpm build` sestaví produkční frontend.
Sestavení ani lint samy o sobě nejsou doklad vizuálního ověření či nasazení.

Instalátory sestavuje `scripts/packages.py installer --arch arm64 --libc musl`
(nebo `amd64` a `gnu`). Docker dodá sestavovací toolchain; výsledky patří do
`dist`. Školní správce používá hotový binární instalátor.
