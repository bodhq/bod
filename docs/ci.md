# CI a vydávání

Tato příručka popisuje společné příkazy CI, rozdíly poskytovatelů a proces vydání.

Oba poskytovatelé spouštějí stejný [`scripts/ci`](../scripts/ci):

| Příkaz | Účel |
| --- | --- |
| `metadata` | Názvy větví a PR/MR: stejné prefixy, scopes a Conventional Commits |
| `install` | Závislosti podle lockfiles |
| `check` | Kontrakt, generování klienta, audit, lint, typy, testy a build |
| `integration` | PostgreSQL/Redis testy v izolovaných službách |
| `production-all` | Build a provozní ověření všech pěti modulárních sestav |
| `package-all` | Samostatný offline archiv každé ověřené sestavy |
| `installer` | Instalační wheel `bod-school` a jeho checksum |
| `docs` | Společné PDF maturitní dokumentace |

Metadata používají `BOD_BRANCH` a `BOD_TITLE`. Balíček vyžaduje
`BOD_VERSION`: tag `vX.Y.Z` nebo plný SHA commitu. Ruční pipeline připraví
archiv s checksumem; běžné PR/MR zbytečně neukládají velké instalační artefakty.

GitHub navíc publikuje obrazy (`publish-all`), připravuje drafty vydání (`release`)
a synchronizuje stabilní větve do školního GitLabu (`mirror`). Vydání používá
stejné obrazy, které prošly smoke testem. Produkční build se neopakuje.

`production`, `package` a `publish` pracují s jednou sestavou přes
`BOD_PROFILE=core|school|rooms|timetable|full`; výchozí je `full`. Varianty
`-all` čtou seznam z `packages/modules/manifest.json`. API i web sestavují
se stejným `BOD_MODULES`, offline balíček obsahuje jejich `modules.json`.
Registry tagy dílčích sestav mají příponu `-core`, `-school`, `-rooms` nebo
`-timetable`; úplná sestava používá původní tag bez přípony.

Před tagem aktualizuj verzi v `deploy/pyproject.toml` a odpovídající
odkazy na GHCR v `deploy/images.env` a `deploy/profiles.json`. Balení instalátoru odmítne tag,
který neodpovídá jeho verzi. Wheel se přikládá k vydání; na PyPI se automaticky nepublikuje.

Při balení tagu CI vloží do wheelu odkazy na obrazy stejného tagu v cílové
registry. Ruční sestavení z commitu dostane verzi s příponou `+<krátký-SHA>`
a katalog přesných odkazů ze všech offline balíčků tohoto běhu.
Proto vyžaduje předchozí `package-all`. Tento vývojový wheel se používá
s odpovídajícím offline archivem; samotná instalace nástroje nesmí vybrat
starší stabilní obrazy. Zdrojová konfigurace při balení zůstává beze změn.

GitLab vyžaduje Linux shell runner `bod-linux`, Node.js podle `.nvmrc`,
Corepack, uv, Python 3.12 a Docker Compose. Runner pro ověřování nesdílí
provozní školní server. Mirror sám runner nezřizuje.

Instalace na VPS je [ruční](deployment.md). CI nepotřebuje školní VPN,
přístupové údaje k serveru ani nasazovací runner ve školní síti.
