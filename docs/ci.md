# CI a vydávání

Tato příručka popisuje společné příkazy CI, rozdíly poskytovatelů a proces vydání.

Oba poskytovatelé spouštějí stejný [`scripts/ci`](../scripts/ci):

| Příkaz | Účel |
| --- | --- |
| `metadata` | Názvy větví a PR/MR: stejné prefixy, scopes a Conventional Commits |
| `install` | Závislosti podle lockfiles |
| `check` | Kontrakt, generování klienta, audit, lint, typy, testy a build |
| `integration` | PostgreSQL/Redis testy v izolovaných službách |
| `production` | Docker build a provozní smoke test |
| `package` | Offline instalační archiv z právě ověřených obrazů |
| `installer` | Instalační wheel `bod-school` a jeho checksum |
| `docs` | Společné PDF maturitní dokumentace |

Metadata používají `BOD_BRANCH` a `BOD_TITLE`. Balíček vyžaduje
`BOD_VERSION`: tag `vX.Y.Z` nebo plný SHA commitu. Ruční pipeline připraví
archiv s checksumem; běžné PR/MR zbytečně neukládají velké instalační artefakty.

GitHub navíc publikuje obrazy (`publish`), připravuje drafty vydání (`release`)
a synchronizuje stabilní větve do školního GitLabu (`mirror`). Vydání používá
stejné obrazy, které prošly smoke testem. Produkční build se neopakuje.

Před tagem aktualizuj verzi v `deploy/pyproject.toml` a odpovídající
odkazy na GHCR v `deploy/images.env`. Balení instalátoru odmítne tag,
který neodpovídá jeho verzi. Wheel se přikládá k vydání; na PyPI se automaticky nepublikuje.

Při balení tagu CI vloží do wheelu odkazy na obrazy stejného tagu v cílové
registry. Ruční sestavení z commitu dostane verzi s příponou `+<krátký-SHA>`
a přesné odkazy z offline balíčku tohoto běhu. Tento vývojový wheel se používá
s odpovídajícím offline archivem; samotná instalace nástroje nesmí vybrat
starší stabilní obrazy. Zdrojová konfigurace při balení zůstává beze změn.

GitLab vyžaduje Linux shell runner `bod-linux`, Node.js podle `.nvmrc`,
Corepack, uv, Python 3.12 a Docker Compose. Runner pro ověřování nesdílí
provozní školní server. Mirror sám runner nezřizuje.

Instalace na VPS je [ruční](deployment.md). CI nepotřebuje školní VPN,
přístupové údaje k serveru ani nasazovací runner ve školní síti.
