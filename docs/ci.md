# CI a vydávání

GitHub zajišťuje kontroly a vydání, GitLab je školní mirror a sestavuje PDF.
Příkazy sdílí `scripts/ci`, Python/JavaScript závislosti zamykají uv a pnpm.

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
scripts/ci install
scripts/ci check
scripts/ci package school
```

`check` ověřuje kontrakt, lint, typy a syntaxi provozních skriptů. Stávající
unitové sady mají samostatný příkaz `scripts/ci unit`; prohlížečové scénáře
`scripts/ci browser`. Sestavení či lint samy o sobě nejsou doklad vizuálního
ověření nebo úspěšného nasazení.
