# CI a vydávání

Tato příručka popisuje společné příkazy CI, rozdíly poskytovatelů a proces vydání.

GitHub spouští kontroly a vydávání přes [`scripts/ci`](../scripts/ci).
GitLab je školní mirror a sestavuje pouze PDF dokumentace:

| Příkaz | Účel |
| --- | --- |
| `metadata` | Názvy větví a PR/MR: stejné prefixy, scopes a Conventional Commits |
| `install` | Závislosti podle lockfiles |
| `check` | Kontrakt, generování klienta, audit, lint, typy, testy a build |
| `integration` | PostgreSQL/Redis testy v izolovaných službách |
| `production` | Ověření úplné produkční sestavy po změně aplikace nebo infrastruktury |
| `production-all` | Build a provozní ověření všech pěti modulárních sestav |
| `package-all` | Samostatný offline archiv každé ověřené sestavy |
| `installer` | Samostatný program `bod`, bootstrap a kontrolní součet |
| `docs` | Společné PDF maturitní dokumentace |

Metadata používají `BOD_BRANCH` a `BOD_TITLE`. Balíček vyžaduje
`BOD_VERSION`: tag `vX.Y.Z` nebo plný SHA commitu. Ruční pipeline připraví
archiv s checksumem; běžné PR/MR zbytečně neukládají velké instalační artefakty.

Běžný PR nebo push ověřuje jednu úplnou produkční sestavu; změny pouze
v dokumentaci Docker sestavování vynechají. Tag a ruční vydání ověřují všech
pět sestav. Obrazy se do GHCR publikují pouze při vydání tagu. GitLab tyto
kontroly ani vydávání neopakuje.

GitHub navíc publikuje obrazy (`publish-all`), připravuje drafty vydání (`release`)
a synchronizuje stabilní větve do školního GitLabu (`mirror`). Vydání používá
stejné obrazy, které prošly smoke testem. Produkční build se neopakuje.

`production`, `package` a `publish` pracují s jednou sestavou přes
`BOD_PROFILE=core|school|rooms|timetable|full`; výchozí je `full`. Varianty
`-all` čtou seznam z `packages/modules/manifest.json`. API i web sestavují
se stejným `BOD_MODULES`, offline balíček obsahuje jejich `modules.json`.
Registry tagy dílčích sestav mají příponu `-core`, `-school`, `-rooms` nebo
`-timetable`; úplná sestava používá původní tag bez přípony.

Jediný zdroj verze vydání je `deploy/VERSION` ve tvaru `vX.Y.Z`.
Před tagem změň tento soubor; CI odmítne nesouhlasící tag. Z verze a společného
manifestu se odvozují odkazy na obrazy. `images.env` vzniká až v konkrétní
instalaci nebo offline archivu; ruční katalog obrazů neudržujeme.

Příkaz `installer` sestavuje `deploy/Dockerfile` jako Linux amd64 program
s přibaleným Python runtime. Na serveru se Python neinstaluje. Build běží
na Debianu 12, podporovaný host má glibc 2.36+ (Debian 12+, Ubuntu 24.04+).
PyInstaller je pouze build nástroj; balíček pro PyPI ani wheel nevydáváme.
Program obsahuje Compose, Caddyfile, modulový manifest a verzi.

Release obsahuje `bod-linux-amd64`, jeho `.sha256`, `install.sh`, `version.txt`
a offline archivy sestav s jejich kontrolními součty. Bootstrap vybírá jediné
konkrétní vydání podle `version.txt`; kontrolní součet i program stahuje
z téhož tagu. Správce používá stejný postup při `bod update`.

Ruční běh nad commitem dostane jako verzi plný SHA a slouží k offline ověření
s odpovídajícím archivem. Stabilní aktualizace přijímají jen tagy `vX.Y.Z`.
Tag spustí build a vytvoření draftu včetně artefaktů; draft před zveřejněním
zkontroluje vydavatel. Před zveřejněním ověř anonymní stažení správce a obrazů.

Školní GitLab vyžaduje Linux shell runner `bod-linux` s Dockerem pro PDF.
Runner nesdílí provozní školní server. Mirror sám runner nezřizuje.

Instalace na VPS je [ruční](deployment.md). CI nepotřebuje školní VPN,
přístupové údaje k serveru ani nasazovací runner ve školní síti.

Při prvním vydání nastav kontejnerové balíčky `bod/api` a `bod/web` v GHCR
na **Public**, aby správce školy nepotřeboval přihlášení do registry.
Viditelnost se automaticky nedědí z repozitáře; postup popisuje
[nastavení GitHub Packages](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility).
Tuto jednorázovou změnu dělá správce balíčků před zveřejněním draftu.
