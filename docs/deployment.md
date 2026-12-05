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
Před každou změnou verze vzniká místní záloha automaticky. Přidání agendy
restartuje API a Caddy. Compose při novém vydání přepne také pomocné služby,
pokud se změnil jejich schválený digest; samotné přidání agendy databázi
nerestartuje. Po neúspěšné
aktualizaci použij vypsaný příkaz obnovy; neměň ručně obrazy proti novému schématu.

Automatická záloha a aktualizace sdílí jedno odstavení aplikace: po snapshotu
se už nepřijímají další zápisy před přepnutím. Samostatný `bod backup` obnoví
pouze služby, které před zálohou běžely. Dokončení zálohy se zaznamená až po
zápisu souborů na disk. Cíl zálohy nesmí být uvnitř aktivního runtime.

Přerušená aktualizace uchová cestu k záloze v `.pending-update`. `bod status`
vypíše příkaz obnovy a další aktivace se odmítne, dokud úspěšně neproběhne
`bod restore`. Stejná verze se nepovažuje za zdravou jen podle konfiguračního
souboru: opakované `bod update` také ověří běh a healthchecky služeb.

Na novém serveru stejné architektury obnova chybějící obrazy stáhne podle
přesných digestů z katalogu zálohy. Lokální Docker ID z offline instalace
použije pouze tehdy, když obraz skutečně existuje. Bez internetu před obnovou
načti `images.tar` stejného vydání přes `docker image load --input images.tar`.
Samotná datová záloha obrazy nekopíruje; odpovídající offline vydání uchovej
společně s ní. Vydané OCI artefakty se během jejich podpory nemažou.
Certifikáty Caddy se v novém projektu vydají znovu; pro obnovu bez internetu
použij školní HTTPS proxy.

Pro provoz nastav pravidelné spouštění `bod backup` přes školní plánovač,
kopii mimo server a pravidelnou zkušební obnovu. Místní záloha před aktualizací
nenahrazuje pravidelnou zálohu školních dat.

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

Konfigurace a zálohy zůstávají soukromé pro správce. Adresáře rozbaleného
runtime mají práva pro čtení a průchod napříč UID kontejnerů i po obnově;
přísný `umask` instalátoru tato oprávnění nesmí změnit.

Caddy komunikuje s API v síti `edge`; PostgreSQL a Redis jsou pouze v interní
síti `data`, do které přistupuje API. Databáze nemá veřejný port ani přímé
spojení z Caddy. API běží bez Linux capabilities a nemůže získat další
oprávnění. Prohlížeč dostává ochranu proti vložení aplikace do cizího rámce,
MIME sniffingu a předávání celé URL při přechodu na jiný web.

Zdrojový instalátor pro vývoj lze spustit jako `python -m deploy`.
`deploy/cli.py` vlastní příkazy, `installation.py` konfiguraci a životní cyklus,
`release.py` sestavení runtime a `artifacts.py` přenos přes ORAS.

Katalog vydání používá stabilní verze `X.Y.Z`; předběžná vydání zatím
instalátor nenabízí. PostgreSQL, Redis i Caddy jsou připnuté na přesné digesty,
neberou automaticky nový obsah stejného tagu. Jejich bezpečnostní aktualizace
se proto musí zahrnout do dalšího kontrolovaného vydání.

Modul může přidat vlastní externí Python knihovny: vydání přibalí jejich
uzamčené wheels pro danou architekturu. Instalátor je ověří ještě před změnou
běžící aplikace. Nekompatibilní požadavky skončí chybou při přípravě; původní
instalace dál běží. Stávající role po přidání agendy automaticky nezískávají
nové pravomoci — správce je přiřadí ve správě přístupů.

## Kompatibilita a aktualizace

Instaluje se ověřená sestava z jednoho katalogu vydání. `bod modules add`
používá katalog instalované verze; `bod update` přepne jádro a již vybrané
agendy na sestavu nového vydání. Agendy mohou mít odlišné verze, ale jejich
API a frontend se vydávají společně. Ruční kombinování balíčků z různých
katalogů není podporované.

Rozsahy kompatibility Python balíčků deklarují standardní `dependencies`
v jejich `pyproject.toml`; pip je kontroluje před aktivací. Do verze 1.0
znamená změna minor verze možnou nekompatibilitu, patch zachovává veřejné
kontrakty. Změna frontendového SDK podléhá stejnému pravidlu. Každý release
ověřuje aktuální sestavu včetně běhu agend; samotný rozsah verzí toto ověření
nenahrazuje.

Aktualizace neodebírá instalované agendy a odmítne snížení verze jádra nebo
agendy ještě před přípravou runtime. Návrat prováděj pomocí `bod restore`
z odpovídající zálohy: obnoví zároveň aplikaci i databázi. Přechod mezi minor
verzemi před 1.0 nebo mezi major verzemi vyžaduje postup uvedený v poznámkách
k vydání. Automatický převod původní instalace 0.1.0 není podporovaný.

## Původ artefaktů

Release workflow vytváří podepsané GitHub attestace původu instalátorů,
katalogu a platformních OCI balíčků. Webové balíčky mají podepsaný CycloneDX
SBOM skutečně zabalených knihoven, backend agendy SPDX SBOM instalovaných
wheels. SBOM obrazu API vytváří BuildKit. Soubory jsou přiložené k vydání jako
`sbom.tar.gz`. Kontrolní součty ověřují stažená data; ověření
attestace navíc ověřuje identitu repozitáře, workflow a tag sestavení.

Pro nezávislé ověření před spuštěním může správce s GitHub CLI použít:

```sh
gh attestation verify ./bod-linux-amd64 --repo bodhq/bod \
  --signer-workflow bodhq/bod/.github/workflows/ci.yml --source-ref refs/tags/v0.1.4
```

GitHub CLI není nutný pro běžnou instalaci. Podpisy vznikají při skutečném
release běhu v GitHub Actions; lokální sestavení je nevytváří.
