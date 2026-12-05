# CI a vydávání

GitHub ověřuje pull requesty a vydává tagy. Po sloučení neopakuje stejnou
aplikační kontrolu na `main` a `develop`. GitLab je mirror a sestavuje PDF.
Vstupní příkazy vlastní [`scripts/ci`](../scripts/ci).

## Pull request

`scope` porovná změněné soubory s cílovou větví. Dokumentace spustí jen
metadata a rychlý povinný `Validate`; změny webu nespouštějí API testy ani
Docker sestavu. Změny API kontrolují kontrakt a PostgreSQL/Redis integraci.
Změny infrastruktury zapnou všechny příslušné kontroly.

Lint, typy a jednotkové testy běží přes Turbo. Prohlížečové testy běží
souběžně v samostatném jobu a instalují pouze headless Chromium.
Cache uchovává pnpm/uv závislosti, výsledky Turbo, Next build cache,
prohlížeč a Docker build vrstvy. Změna vstupů zneplatní příslušnou cache.
`Validate` zůstává povinný i u změn pouze v dokumentaci.

PR se změnou API nebo deploymentu navíc sestaví a provozně ověří úplnou
sestavu na amd64. PR se změnou instalátoru ověří jeho GNU i musl varianty
na nativních amd64 a arm64 runnerech. Názvy povinných metadata kontrol
zůstávají kompatibilní s ochranou větví.

## Vydání

Jediný zdroj verze je `deploy/VERSION`. Tag `vX.Y.Z` musí odpovídat souboru.
Tag spustí kontroly a paralelní sestavení všech profilů z
`packages/modules/manifest.json` na nativních amd64 a arm64 runnerech.
Každá dvojice API/web projde jednou provozním ověřením HTTPS, přihlášení,
aktualizace, zálohy a obnovy. Publikují se stejné ověřené obrazy.

Po úspěchu všech sestav CI vytvoří multiarch tagy v GHCR a draft vydání.
Release obsahuje malé správce `bod-linux-{amd64,arm64}`, jejich musl
varianty a kontrolní součty, `install.sh` a `version.txt`. GNU správce se
sestavuje na glibc 2.28, musl správce na Alpine 3.22. Na školním serveru
se Python ani PyInstaller neinstalují. Bootstrap i `bod update` vybírají
správnou architekturu a libc automaticky.

Balíčky `bod/api` a `bod/web` musejí být Public. Před zveřejněním draftu
ověř anonymní přístup k obrazům a stažení správce. CI se na školní server
nepřipojuje; instalaci a aktualizaci spouští jeho správce.

## Offline archiv na vyžádání

V Actions spusť **CI** přes **Run workflow** nad konkrétním tagem.
Zadej profil `core`, `school`, `rooms`, `timetable` nebo `full`, architekturu
a zapni `offline`. Běh připraví pouze tuto sestavu. Provozní kontrolu provede
až nad hotovým archivem, neopakuje ji před balením. Archiv a SHA-256 jsou
artefakty běhu uchovávané sedm dní; nejsou součástí každého vydání.

Velký offline archiv obsahuje i databázi, Redis, Caddy a společné runtime
vrstvy API/webu. Jeho velikost proto nevypovídá o velikosti modulu.
Online provoz používá sdílení Docker vrstev a nestahuje pět těchto archivů.

## Lokální příkazy

| Příkaz | Účel |
| --- | --- |
| `install` | Závislosti podle lockfiles |
| `check` | Kontrakt, audit, lint, typy, jednotkové testy a build |
| `browser` | Prohlížečové testy |
| `integration` | PostgreSQL/Redis testy v izolovaných službách |
| `production` | Build a provozní kontrola jedné sestavy |
| `package` | Offline archiv a jeho provozní ověření |
| `installer` | Samostatný správce pro architekturu hosta a `BOD_LIBC=gnu|musl` |
| `docs` | PDF maturitní dokumentace |

`production`, `package` a `publish` pracují s `BOD_PROFILE` (výchozí `full`).
Balíčky vyžadují `BOD_VERSION` jako tag nebo plný SHA. `BOD_OFFLINE=true`
vynechá provozní kontrolu před balením; `package` ji provede nad archivem.
Školní GitLab potřebuje Linux shell runner `bod-linux` s Dockerem pro PDF.
