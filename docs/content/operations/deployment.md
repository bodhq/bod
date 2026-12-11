---
title: Instalace a provoz
description: Připravte školní server, vyberte agendy a spravujte instalaci pomocí bod CLI.
---

# Nasazení

Školní server potřebuje Linux amd64 nebo arm64, Docker Engine s Compose
pluginem, přístup k internetu a `curl` nebo `wget`. Správce nepotřebuje Git,
Python, Node ani sestavování aplikace. Podporované jsou glibc distribuce
s glibc 2.28+ a Alpine/musl. Automatické HTTPS vyžaduje doménu směřující na
server a přístupné porty 80/443.

## Prostředky serveru

Instalátor před změnou vyžaduje alespoň 3 GiB volného místa. Potřebná RAM
závisí také na instalovaných agendách a velikosti zadání generátoru.
Započítejte limity virtuálního serveru nebo kontejneru, nikoli jen paměť
fyzického hostitele.

Při aktualizaci se nový runtime připravuje a ověřuje vedle běžící aplikace.
Server s 512 MiB může při tomto souběhu ukončit proces kvůli nedostatku paměti.
`bod doctor` kontroluje nástroje a disk; jeho úspěch nepotvrzuje dostatečnou
RAM pro generování. Před nasazením ověřte paměť pro API, databázi a samostatný
výpočet. Při hlášení nedostatku paměti nejprve upravte prostředky serveru;
neobcházejte ověření připravovaného runtime.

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
`BOD_ROOT` nebo `bod --root /cesta`. První přihlašovací údaje předá instalační příkaz podle zvoleného režimu výstupu.
Dočasné heslo správce se mění při prvním přihlášení. Potom pokračujte
[prvním nastavením školy](../getting-started/school-setup.md).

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

## Výstup příkazů

Od `v0.1.5` používají instalační a aktualizační kroky společný stručný výstup.
Příprava obrazů, balíčků, ověření aplikace, záloha a start služeb mají vlastní
pojmenované stavy. Běžně se nevypisují úspěšné výstupy Dockeru, ORAS a pipu.
Při potřebě diagnostiky přidej `--verbose` před příkaz nebo za něj:

```sh
bod install --verbose
bod --verbose update
bod status --json
bod update --json
```

Kroky a diagnostika jdou na stderr, výsledek na stdout. Přesměrovaný výstup
neobsahuje ANSI barvy; `NO_COLOR=1` je vypne také v terminálu. Režim `--json`
neklade interaktivní otázky. Nová instalace proto potřebuje úplný výběr:

```sh
bod install --domain bod.skola.cz --direct --modules timetable --yes --json
```

Výsledek změnových příkazů obsahuje `status`, `command`, `steps` a `details`.
Jednotlivé kroky mají stabilní `id`, stav a skutečné trvání v sekundách.
Instalace a aktivace přidávají například `core_version`, `modules`, `changed`,
`url`, `credentials_file` nebo cestu k záloze. `changed` označuje změnu sestavy;
kontrola stejné verze může znovu spustit zastavené služby bez nové sestavy.
Chyba má objekt `error` s kódem, zprávou a případným `recovery_command`.
Pole `label` a texty nejsou identifikátory pro automatizaci.
Dotazové příkazy `modules list`, `modules info` a `status` vracejí přímo svá data.
`logs` je proud výstupu služby a `--json` nepodporuje. Nápověda, verze a chyby
syntaxe argumentů zůstávají standardním výstupem parseru.

Lidský výstup používá běžné nadpisy a stavové popisky `[OK]`, `[CHYBA]`
a `[...]`. `status` zobrazuje službu, její stav a dostupný výsledek kontroly;
běžící služba bez healthchecku se neoznačuje automaticky za zdravou.
Seznam agend obsahuje název, identifikátor, verzi a stav. Pokud se tabulka
nevejde do terminálu, zobrazí se jako svislý seznam bez zkracování hodnot.
`modules info` ukazuje také nainstalované agendy, které na modulu závisejí.

Instalace a přidání agendy oddělují `requested_modules` od nových povinných
závislostí v `dependencies`.

Náhled odebrání vrací také `removed_modules`, `remaining_modules`,
`preserve_data` a `dry_run`. Náhled odinstalace rozlišuje `purge` a zachování
dat; `changed: false` výslovně označuje náhled bez provedení změny.
Výsledný souhrn úspěšných změnových příkazů je v poli `message`.

V `logs/operation-*.json` uvnitř instalace se uchovává nejvýše 20 diagnostik
soukromých pro správce. Obsahují naše kroky a výsledky, nikoli syrové výstupy
podprocesů nebo úvodní heslo. `--verbose` vypisuje podrobnosti nástrojů na stderr;
známá tajemství z konfigurace se maskují. Diagnostické soubory mají práva `0600`
a jejich adresář `0700`. Nejde o aplikační logy zobrazované přes `bod logs`.

První přihlašovací údaje se ukládají do soukromého `.first-admin.txt` v adresáři
instalace s právy `0600`. V interaktivním terminálu se také vypíšou při prvním
spuštění; v JSON a při přesměrovaném stdout dostaneš pouze cestu k souboru.
Po prvním přihlášení změň heslo a tento soubor odstraň. Úplná odinstalace
`--purge` soubor s úvodními údaji smaže; diagnostiku a zálohy zachová.

## Správa instalace

Příkazy níže jsou dostupné od správce `v0.1.5`. Verzi zjistíš přes
`bod --version`, správce aktualizuje `bod update`. `bod --help` a například
`bod modules remove --help` vypíšou dostupné příkazy a volby.

```sh
bod start
bod stop
bod restart
bod restart api
bod logs api --follow --since 30m --timestamps
bod status --json
bod modules list --json
bod modules info classbook
```

Bez názvu služby se start, stop a restart vztahují na celou instalaci.
Lze zadat jednu nebo více služeb: `api`, `caddy`, `db`, `redis`.
Start a restart čekají na healthchecky, používají již stažené obrazy a nemění
verzi aplikace. Restart nejdřív zastaví vybrané služby a potom je znovu
spustí. Restart databáze nebo Redis za běhu API může krátce přerušit požadavky.
Stop zachovává kontejnery i data. Prohlížení stavu a průběžných logů neblokuje
údržbu instalace. Sledování logů ukončí Ctrl+C.

### Odebrání modulů

```sh
bod modules remove classbook --dry-run
bod modules remove classbook
bod modules remove school --cascade
```

Odebrání předem vypíše výslednou sestavu a vyžádá potvrzení. Pokud na modulu
závisí další nainstalovaná agenda, operaci odmítne. `--cascade` zahrne také
všechny závislé agendy; není to mazání nepotřebných závislostí. Například
odebrání samotné třídnice ponechá rozvrh, učebny a evidenci školy.
Automatické skripty mohou potvrdit operaci pomocí `--yes`.

Před změnou vznikne konzistentní záloha. Nový runtime neobsahuje odebrané
backendové ani frontendové balíčky; API a Caddy se restartují. Tabulky a školní
záznamy se nemažou. Stejnou agendu lze později přidat zpět. Starší runtime,
stažené balíčky a zálohy mohou její kód stále obsahovat kvůli obnově.
Odstranění nepotřebuje novější vydání a používá katalog instalované sestavy.
Po obnově na jiný server mohou chybět cache balíčků; bez internetu poskytni
odpovídající offline vydání přes `--bundle /cesta`.

### Odinstalace a čištění

```sh
bod uninstall --dry-run
bod uninstall
bod start
```

Běžná odinstalace odstraní kontejnery a sítě aktuálního Compose projektu.
Konfigurace, databázové volumes, média, certifikáty a runtime zůstanou;
`bod start` kontejnery znovu vytvoří. Pro úplné smazání aktuální instalace:

```sh
bod backup /bezpecna/cesta/pred-smazanim
bod uninstall --purge --dry-run
bod uninstall --purge
```

`--purge` navíc smaže volumes aktuálního projektu, konfiguraci, runtime a cache.
Zálohy a binárku správce ponechá. Nesmaže sdílené Docker obrazy ani volumes
původních projektů uchované po obnově. Záloha před úplným smazáním není
automatická; udělej ji předem. `--yes` nahrazuje interaktivní potvrzení.
Příkazy se vždy vztahují na instalaci vybranou přes `--root` nebo `BOD_ROOT`.
Ani úplná odinstalace nemaže celý vlastní adresář `--root` a jeho cizí soubory.

```sh
bod cache clean --dry-run
bod cache clean
```

Čištění maže pouze cache stažených balíčků této instalace. Nemění běžící
aplikaci, runtime, zálohy ani Docker obrazy. Při další přípravě sestavy může
být nutné znovu stáhnout balíčky. Instalátor nepoužívá globální Docker prune.

Při nedokončené aktualizaci je dostupné zastavení a diagnostika, ale start,
restart, odebrání modulů a odinstalace vyžadují nejprve dokončení obnovy podle
`bod status`. `bod restore` podporuje také prázdný instalační adresář na novém
serveru.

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

Katalog vydání používá stabilní verze `X.Y.Z`; předběžná vydání
instalátor nepřijímá. PostgreSQL, Redis i Caddy jsou připnuté na přesné digesty,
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
  --signer-workflow bodhq/bod/.github/workflows/ci.yml --source-ref refs/tags/v0.1.5
```

GitHub CLI není nutný pro běžnou instalaci. Podpisy vznikají při skutečném
release běhu v GitHub Actions; lokální sestavení je nevytváří.


## Ověření identity a doručování e-mailů

Instalátor jednou vytvoří `CREDENTIAL_ENCRYPTION_KEY` v `config.env`. Při aktualizaci
ho zachovává a doplní ho i starší instalaci. Klíč chrání nastavení ověřovacích aplikací
a uložené doručovací tokeny. Je součástí konfigurační zálohy: uchovávej ho společně
s databází a při běžné aktualizaci ho neměň.

Pro obnovu hesla a ověření e-mailové adresy nastav v `config.env` `SMTP_HOST`,
`SMTP_PORT` (výchozí 587), `SMTP_SENDER` a případně `SMTP_USERNAME` a `SMTP_PASSWORD`.
Po změně spusť `bod restart`. Server používá SMTP se STARTTLS. Bez nastaveného
odesílatele a serveru tyto operace vracejí chybu nedostupné služby; samotné zapnutí
ověřovací aplikace SMTP nepotřebuje. `REQUIRE_PRIVILEGED_MFA=true` zapínej až po
nastavení druhého faktoru u správců a ověření obnovy přístupu.
