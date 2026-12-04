# Nasazení na školní server

Správce instalace je balíček `bod-school` s příkazem `bod`. CI připraví
hotové Docker obrazy; na školním serveru se aplikace nesestavuje.
Stejný instalační balíček funguje bez přístupu
k registry. GitHub a GitLab runner nejsou na školním serveru potřeba.

## Příprava

Podporovaný základ je Linux, Docker Engine s Compose a Python 3.12+.
Docker a Python musí být nainstalované předem; balíček je neinstaluje.
Pro pilot počítej s 2 vCPU, 4 GiB RAM a 30 GB SSD plus místem na zálohy.
Jde o výchozí odhad, ne ověřenou kapacitu celé školy.

| Přístup | Nastavení |
| --- | --- |
| Přímé HTTPS | Doména míří na server; Caddy používá porty 80/443 |
| Školní HTTPS proxy | Přidej `--proxy`; proxy předává provoz na `127.0.0.1:8080` |

Databáze, Redis a API nemají veřejné porty. Aplikace používá kořen domény.
Bez internetu zajisti školní HTTPS proxy nebo interní certifikát.
Veřejný certifikát Caddy potřebuje přístup k certifikační autoritě.

## Instalace správce přes správce balíčků

Balíček zatím není publikovaný na PyPI. Ze zdrojového checkoutu jej lze
nainstalovat přes uv; neinstaluje závislosti webu ani API:

```sh
uv tool install ./deploy
bod doctor
```

Z připraveného vydání použij přiložený wheel a ověř jeho checksum:

```sh
sha256sum -c bod-installer.sha256
uv tool install ./bod_school-0.1.0-py3-none-any.whl
bod doctor
```

`doctor` ověří Docker, Compose a volné místo bez změny školních služeb.
U existující instalace zkontroluje také syntaxi její Compose konfigurace.
Instalace správce se drží odděleně od instalace školy. Samotné obrazy
příkaz `uv tool install` nestahuje ani neaktualizuje.

### Online instalace školy

Po zveřejnění odpovídajících obrazů v GHCR:

```sh
bod install
bod status
```

Průvodce nabídne moduly, zeptá se na doménu a nabídne automatické HTTPS nebo školní proxy
a před spuštěním ukáže souhrn. Pro automatizaci použij:

```sh
bod install --domain bod.skola.cz --modules timetable --direct --yes
```

Za školní HTTPS proxy použij `--proxy` místo `--direct`.
Výchozí trvalý adresář je `~/.local/share/bod`; vlastní umístění
nastav přes `BOD_ROOT` nebo společný argument `--root` před příkazem:

```sh
bod --root /srv/bod install --domain bod.skola.cz
```

Adresář musí být přístupný správci, který příkaz spouští. Všechny pozdější
příkazy musejí použít stejný adresář a účet. Balíček má katalog obrazů sestav v `deploy/profiles.json`; verzi balíčku
a odkazy udržuj společně při vydání. `images.env` je úplná výchozí sestava.

## Výběr a doinstalování modulů

```sh
bod install --domain bod.skola.cz --modules none
bod modules list
bod modules add timetable
bod modules add classbook
```

Jádro obsahuje účty, přihlášení, oprávnění a audit. `none` instaluje pouze
jádro, `all` všechny agendy. `--modules` přijímá seznam oddělený čárkou;
instalátor automaticky doplní povinné závislosti a vypíše výslednou sestavu.

| Požadovaný modul | Co se skutečně nainstaluje |
| --- | --- |
| `school` | Evidence školy |
| `rooms` | Evidence školy a učebny |
| `timetable` | Evidence školy, učebny a rozvrh |
| `classbook` | Evidence školy, učebny, rozvrh a třídnice |

Nejde jen o skrytou navigaci: nevybrané moduly nemají zdroje v aplikaci,
API endpointy ani nové databázové tabulky. Rozvrh funguje bez třídnice;
třídnice samostatně bez rozvrhu zatím podporovaná není.

`modules add` zachová stávající výběr a provede aktualizaci s automatickou
zálohou. Ekvivalentem je `bod update --modules school,rooms,timetable`, kde
musí být zahrnuté všechny již instalované moduly. Běžné `bod update` výběr
zachová. Odebrání instalovaného modulu se odmítne; export a odstranění dat
musí být samostatná řízená operace. Původní instalace bez výběru se považují
za úplné.

Doinstalování z offline vydání používá archiv cílové sestavy:

```sh
bod modules add timetable --bundle /srv/bod-new/deploy --offline
```

Web a API se aktualizují společně ze stejného vydání. Instalátor před
změnou databáze zkontroluje seznam modulů zabudovaný v obou obrazech.
Záloha zachovává také původní výběr modulů.

## Instalační balíček

Z GitHub Releases stáhni `bod-<verze>-linux-<architektura>.tar.gz` a jeho
`.sha256`. Dílčí sestavy mají před `-linux-` příponu `-core`, `-school`,
`-rooms` nebo `-timetable`; úplná sestava ji nemá. Archiv obsahuje `bod.py`,
Compose, Caddyfile, `images.env`, `modules.json`, `module-manifest.json` a
`images.tar` s obrazy aplikace, PostgreSQL, Redis a Caddy.

Vývojový balíček připravíš ručním spuštěním workflow **CI** nad vybranou
větví. Přes přihlášené GitHub CLI:

```sh
gh workflow run ci.yml --ref develop
gh run list --workflow ci.yml --branch develop --limit 5 --json databaseId,headSha,status,conclusion
gh run download <ID-běhu> --name deployment-<SHA-commitu> --dir deployment
```

Počkej na úspěšné dokončení běhu. Ve výpisu `gh run list` použij jeho ID a SHA
commitu pro stažení artefaktu `deployment-<SHA-commitu>`; uchovává se jeden den.
Alternativně jej stáhni v GitHub Actions na stránce tohoto běhu. GitLab
připravuje stejný balíček při ručním spuštění pipeline.

Archiv a checksum přenes na školní server přes ověřené SSH spojení.

## Offline instalace školy

Ověř checksum a rozbal archiv do nového trvalého adresáře. Archiv lze
spustit i bez správce Python balíčků:

```sh
sha256sum -c bod-v0.1.0-linux-amd64.tar.gz.sha256
tar -xzf bod-v0.1.0-linux-amd64.tar.gz
chmod 700 deploy
cd deploy
python3 bod.py install --offline --domain bod.skola.cz
```

Pokud už máš příkaz `bod`, můžeš místo přímého spuštění použít:

```sh
bod --root /srv/bod install --bundle ./deploy --offline --domain bod.skola.cz
```

Tento příkaz spouštěj z adresáře nad rozbaleným `deploy/`. Provozní soubory
se zkopírují do trvalého adresáře, velký `images.tar` se načte přímo z balíčku.
Za školní HTTPS proxy přidej `--proxy`. Instalátor načte přiložené obrazy,
vytvoří soukromý `config.env`, spustí služby a vypíše dočasné heslo správce.
Při prvním přihlášení heslo změň. Konfigurace se při opakované instalaci
nepřepisuje. Příkazy spouští správce s přístupem k Dockeru.

Instalační adresář obsahuje hesla. Uchovej ho na trvalém disku s přístupem
jen pro správce. Archiv instalace a jeho checksum si ponech pro obnovu.

## Aktualizace

### Online přes nainstalovaného správce

Nainstaluj wheel nového vydání. Potom příkaz `bod update` převezme odkazy
na jeho obrazy, vytvoří zálohu a provede aktualizaci školy:

```sh
uv tool install --force /cesta/bod_school-<verze>-py3-none-any.whl
bod update
bod status
```

Použij stejné `BOD_ROOT` nebo `--root` jako při první instalaci.
Aktualizace nástroje sama školní kontejnery ani data nemění.

### Z offline balíčku

Nový balíček rozbal do samostatného adresáře. Spusť nový nástroj nad
stávajícím instalačním adresářem. Pokud jsi archiv rozbalil do `/srv/bod`,
instalační adresář je `/srv/bod/deploy`:

```sh
python3 /srv/bod-new/deploy/bod.py --root /srv/bod/deploy update /srv/bod-new/deploy/images.env --offline
```

S nainstalovaným správcem je ekvivalentní příkaz:

```sh
bod --root /srv/bod/deploy update /srv/bod-new/deploy --offline
```

Původní `images.env` před příkazem nepřepisuj. Aktualizace načte nové obrazy,
vytvoří zálohu databáze a médií a čeká na zdravé služby. Vyžaduje alespoň
3 GiB volného místa, další místo potřebují načítané obrazy a záloha.
Je-li součástí balíčku Compose a Caddyfile, nástroj je převezme také.
Caddy se znovu vytvoří, aby načetl nový připojený soubor. Při předání samotného
`images.env` bez provozních souborů zůstane současná konfigurace zachovaná.
Hlavní verze PostgreSQL se tímto postupem neaktualizuje.

Po neúspěšné migraci se starý obraz automaticky nespouští nad změněnou
databází. Nástroj vypíše cestu k záloze a příkaz pro obnovu. Obnova vytvoří
nový Docker projekt z předaktualizační zálohy, ověří jeho zdraví a teprve potom
přepne konfiguraci instalace. Původní volumes zůstanou zachované:

```sh
python3 /srv/bod/deploy/bod.py --root /srv/bod/deploy restore /srv/bod/deploy/backups/<časová-značka>
```

U vzdálené obnovy předej `images.tar` původního vydání do Dockeru před
příkazem `restore`, pokud jeho obrazy na serveru chybí. Zálohy ani staré
obrazy se automaticky nemažou.

## Správa

Příkazy spouštěj v instalačním adresáři:

| Příkaz | Výsledek |
| --- | --- |
| `python3 bod.py status` | Stav služeb |
| `python3 bod.py doctor` | Kontrola předpokladů a konfigurace |
| `python3 bod.py logs api --tail 100` | Poslední provozní zprávy API |
| `python3 bod.py backup /mnt/skolni-nas/bod/zaloha` | Záloha do prázdného adresáře |
| `python3 bod.py verify /cesta/zaloha` | Kontrola struktury a součtů zálohy bez Dockeru |
| `python3 bod.py restore /cesta/zaloha` | Obnova do nového Docker projektu |

Záloha obsahuje databázi, média, konfiguraci, odkazy na obrazy a provozní
soubory Compose a Caddyfile. Soubor `.complete` obsahuje kontrolní součty;
obnova je ověří před spuštěním nového projektu. Ověření součtů nenahrazuje
skutečný průchod obnovou.
Aplikační služby se během zálohování krátce zastaví. Dokončenou zálohu
poznáš podle `.complete`. Ukládej ji na chráněné úložiště mimo server;
není šifrovaná. Retenci nastav ve školním zálohování nebo cronu.

Starší zálohy s prázdným `.complete` zůstávají podporované. Pokud neobsahují
Compose a Caddyfile, obnova používá současné provozní soubory instalace;
jejich kompatibilitu se starým vydáním musí ověřit správce.

`/health` kontroluje databázi i nakonfigurovaný Redis. Výpadek některé
z těchto služeb vrací HTTP 503; diagnostika je dostupná přes `bod logs`.

Při obnově bez internetu nejdřív načti `images.tar` odpovídajícího vydání
příkazem `docker image load --input images.tar`. Obnova zachová původní
volumes; správce je odstraní až po ověření nového projektu. Hlavní verzi
PostgreSQL tento postup neaktualizuje.

## Vydávání

Obě CI používají [stejné příkazy](ci.md).
Push tagu `vX.Y.Z` na GitHub sestaví a otestuje obrazy, připraví offline
archiv, instalační wheel s checksumem a založí draft vydání. Obrazy se publikují také do GHCR; stejná
publikace stabilních větví slouží k vývoji. Balíček před zveřejněním projde
také instalací a aktualizací z přiloženého `images.tar`. Ruční instalace veřejné
GHCR balíčky nevyžaduje. Draft před zveřejněním zkontroluje vydavatel.

CI na školní server nic nenasazuje. Výběrová instalace modulů zatím
není podporovaná; stav popisuje [architektura](architecture.md#moduly).

## Ověření nasazení

```sh
pnpm deploy:check
scripts/ci production
```

Unit testy v `tests/deploy` pokrývají souběh údržby, neúplné zálohy,
nebezpečné archivy, obnovení služeb po chybě a zachování původních dat při
neúspěšné obnově. Smoke test používá skutečný Docker a dočasná data:
HTTPS, statické soubory, secure cookie, změnu hesla, SSR, aktualizaci, zálohu médií
a obnovu do jiného projektu. Aktualizační test používá stejné obrazy; ověřuje
mechanismus, nikoli migraci mezi dvěma skutečnými vydáními. Nejde o kapacitní test celé školy.
