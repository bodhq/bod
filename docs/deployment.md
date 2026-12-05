# Instalace a provoz

Od vydání **v0.1.1** jsou podporované architektury Linux **amd64 a arm64**. Správce vybírá sestavu
pro glibc 2.28+ nebo musl (Alpine 3.22+). Patří sem například Debian, Ubuntu,
RHEL/Rocky/AlmaLinux, Fedora, Arch, openSUSE a Alpine; konkrétní distribuce
musí mít funkční Docker Engine s Compose pluginem. Potřebuješ přístup svého
účtu k Dockeru a `curl` nebo `wget`. Python, uv, Node.js ani checkout
repozitáře nejsou potřeba.

Doména školy musí mířit na server a porty 80/443 musí být volné.

## Instalace ve dvou příkazech

```sh
curl -fsSL https://github.com/bodhq/bod/releases/latest/download/install.sh | sh
~/.local/bin/bod install
```

Na Alpine nebo jiném systému s `wget` použij pro první příkaz:

```sh
wget -qO- https://github.com/bodhq/bod/releases/latest/download/install.sh | sh
```

První příkaz stáhne samostatný správce `bod`, ověří jeho kontrolní součet
a uloží ho do `~/.local/bin`. Druhý nabídne sestavu modulů, zeptá se na doménu
a HTTPS a spustí školu. Na konci vypíše adresu a dočasné heslo správce;
při prvním přihlášení ho změň. Podporované verze a soubory najdeš v GitHub Releases.

Dále píšeme `bod`; pokud `~/.local/bin` není v `PATH`, používej jeho plnou cestu.
Za existující školní HTTPS proxy zvol možnost proxy; provoz pak předávej
na `127.0.0.1:8080`. Jinak HTTPS zajistí Caddy. Databáze, Redis ani API nemají
veřejné porty. Pro pilot počítej s 2 vCPU, 4 GiB RAM a 30 GB SSD plus místem
na zálohy; kapacita celé školy tímto odhadem není ověřená.

## Moduly

Průvodce doplní povinné závislosti. Instalaci lze také zadat přímo:

```sh
bod install --domain bod.skola.cz --modules timetable --direct --yes
bod modules list
bod modules add classbook
```

| Výběr | Obsah kromě povinných účtů, přístupů a auditu |
| --- | --- |
| `none` | Pouze jádro |
| `school` | Evidence školy |
| `rooms` | Evidence školy a učebny |
| `timetable` | Evidence školy, učebny a rozvrh |
| `classbook` nebo `all` | Vše včetně třídnice |

Neinstalované moduly nemají zdroje, routy ani nové tabulky. Přidání modulu
aktualizuje kompatibilní dvojici obrazů API a webu a před změnou vytvoří zálohu.
Rozvrh funguje bez třídnice; třídnice zatím rozvrh vyžaduje. Odebrání modulu
se odmítne, aby aktualizace nesmazala školní data.

## Aktualizace

```sh
bod update
```

Správce zjistí nejnovější stabilní vydání a podle potřeby stáhne novou verzi
sebe sama s kontrolním součtem. Nový správce provede zálohu a aktualizaci
stejné sestavy modulů. Původní program nahradí až po úspěchu. Aktualizaci
spouští správce školy; služby se samy bez příkazu neaktualizují.

Po selhání nevynucuj spuštění starého obrazu nad změněnou databází.
Příkaz vypíše cestu k záloze a příkaz k obnově. Hlavní verze PostgreSQL se
tímto postupem neaktualizuje.

## Zálohy a obnova

```sh
bod backup /cesta/k/nove-zaloze
bod verify /cesta/k/nove-zaloze
bod restore /cesta/k/nove-zaloze
```

Cílový adresář zálohy musí být prázdný. Záloha obsahuje databázi, média,
konfiguraci, původní obrazy a výběr modulů ve formě odkazů a provozních
souborů; samotné obrazy Dockeru neobsahuje. Šifrovanou kopii záloh ukládej
mimo server. Během zálohy se aplikační služby krátce zastaví.

Obnova vytvoří nový Docker projekt a před přepnutím ověří jeho zdraví.
Původní volumes ponechá zachované. Bez internetu nejdřív načti obrazy
příslušného vydání z offline archivu.

## Stav a umístění dat

```sh
bod status
bod logs api
bod doctor
```

Provozní soubory a automatické zálohy jsou v `~/.local/share/bod`.
Tento adresář obsahuje hesla a musí zůstat soukromý. Data databáze a média
jsou v Docker volumes; zkopírování samotné složky není záloha školy.
Vlastní umístění nastav přes `BOD_ROOT` nebo `bod --root /srv/bod …`.
Všechny příkazy spouštěj stejným účtem a nad stejným adresářem.
`/health` kontroluje databázi i Redis; jejich výpadek vrací HTTP 503.

## Offline provoz

Offline archiv se připravuje na vyžádání: v GitHub Actions spusť workflow
**CI** ručně, vyber `profile`, `architecture` a zapni `offline`. Výsledek je
artefakt daného běhu; běžné vydání tyto velké archivy nevytváří.

Z vydání přenes správce `bod-linux-amd64` nebo `bod-linux-arm64` a jeho `.sha256`.
Pro Alpine použij variantu s příponou `-musl`. Přidej offline archiv cílové
sestavy s jeho `.sha256` z ručního běhu nad stejným tagem. Archivy ověř pomocí
`sha256sum -c <soubor.sha256>`, rozbal je a program ulož jako spustitelný `bod`.
Potom použij:

```sh
bod install --bundle /cesta/k/deploy --offline --domain bod.skola.cz --proxy
bod update /cesta/k/novemu/deploy --offline
bod modules add timetable --bundle /cesta/k/novemu/deploy --offline
```

Archiv obsahuje celou cílovou sestavu včetně PostgreSQL, Redis a Caddy;
nejde o velikost jednotlivého modulu. Při běžné online instalaci Docker
sdílí stejné vrstvy mezi obrazy, při přidání modulu je znovu nestahuje.

Nový offline správce se přenáší stejným způsobem; s `--offline` se jeho nová
verze nestahuje. Vnitřní soubory archivu neupravuj. Archiv obsahuje i původní
`bod.py` pro práci ze zdrojů s Pythonem 3.12+, který běžná instalace nepotřebuje.
Bez internetu zajisti školní HTTPS proxy nebo interní certifikát; veřejný
certifikát Caddy potřebuje přístup k certifikační autoritě.

Sestavování a vydávání vlastní [CI](ci.md); CI se ke školnímu serveru nepřipojuje.
