# Nasazení

Školní server potřebuje Linux amd64 nebo arm64, Docker Engine s Compose
pluginem, přístup k internetu a `curl` nebo `wget`. Správce nepotřebuje Git,
Python, Node ani sestavování aplikace. Podporované jsou glibc distribuce
s glibc 2.28+ a Alpine/musl. Automatické HTTPS vyžaduje doménu směřující na
server a přístupné porty 80/443.

## Online instalace

Z nového vydání stáhni instalátor a spusť průvodce:

```sh
curl -fsSL https://github.com/bodhq/bod/releases/latest/download/install.sh -o install.sh
sh install.sh
~/.local/bin/bod install
```

Průvodce nabídne agendy a zeptá se na doménu a způsob HTTPS. Enter vybere všechny
agendy. Například samotné jádro: `bod install --modules none`; rozvrh včetně
jeho závislostí: `bod install --modules timetable`.

Pokud adresář `~/.local/bin` není v PATH, používej úplnou cestu k `bod`.
Konfigurace a data správce jsou v `~/.local/share/bod`; vlastní umístění určuje
`BOD_ROOT` nebo `bod --root /cesta`. První přihlášení vypíše instalační příkaz.
Dočasné heslo správce se mění při prvním přihlášení.

Za školní HTTPS proxy použij `--proxy`; proxy předává požadavky na
`127.0.0.1:8080`. Předává celou cestu včetně `/api` a `/modules`.

```sh
bod doctor
bod status
bod modules list
bod modules add classbook
bod update
bod logs api --tail 100
```

Přidání modulu používá katalog již instalovaného vydání a dopočítá závislosti.
Online přenos zajišťuje ORAS; instalátor jej obsahuje. Balíčky jsou připnuté
na SHA-256 a již stažené blob objekty se opětovně používají. Nový modul
neznamená jiný kontejnerový obraz celé aplikace.

## Záloha a obnova

```sh
bod backup /bezpecna/cesta/zaloha
bod verify /bezpecna/cesta/zaloha
bod restore /bezpecna/cesta/zaloha
```

Záloha zahrnuje databázi, média, konfiguraci a přesný runtime včetně agend.
Obsahuje citlivá školní data, proto ji ukládej s odpovídajícím přístupem mimo
server. Obnova používá nový databázový projekt; původní volumes zachovává.
Před každou aktualizací vzniká místní záloha automaticky. Po neúspěšné
aktualizaci použij vypsaný příkaz obnovy; neměň ručně obrazy proti novému schématu.

## Offline instalace

Na připojeném Linux stroji stejné architektury s Dockerem a instalátorem:

```sh
bod export ./bod-offline --modules timetable
```

Přenes adresář, příslušný instalační binární soubor a jeho kontrolní součet
na školní server. Ověř součet a spusť:

```sh
./bod-linux-amd64 install --bundle ./bod-offline --proxy
```

Na Alpine použij variantu `-musl`. Bez internetu HTTPS ukončuje školní proxy;
automatické vydání veřejného certifikátu vyžaduje internet. Export obsahuje stejné OCI artefakty jako
online instalace v jednom OCI layoutu a jednou exportované Docker runtime
obrazy. Závislosti nemají samostatné kopie celého systému. Offline aktualizace
používá `bod update --bundle /cesta/k/nove-verzi`.

## Vydání s novou modularitou

Tento postup patří k vydání `v0.1.1` a novějším. Veřejné
`v0.1.0` používá starší instalační kontrakt. Existující instalaci této verze
nepřeváděj ručním kopírováním konfigurace; nejprve uchovej její úplnou zálohu.
Přechodový průvodce není součástí tohoto refaktoru.

## Provozní soubory

Zdrojový repozitář není součástí školní instalace. API a webový server mají
filesystem jen pro čtení; dočasné soubory ukládají do paměti. Trvalá data jsou
ve vyhrazených svazcích databáze, médií a certifikátů. Redis je dočasná cache
bez diskového persistence. Cache stažených OCI artefaktů v adresáři instalace
šetří opakované stahování; není to vývojová cache.

Zdrojový instalátor pro vývoj lze spustit jako `python -m deploy`.
`deploy/cli.py` vlastní příkazy, `installation.py` konfiguraci a životní cyklus,
`release.py` sestavení runtime a `artifacts.py` přenos přes ORAS.
