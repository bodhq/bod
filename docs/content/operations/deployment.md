---
title: Správa školního serveru
description: Kontrola běžící instalace, zálohování, obnova a práce s místními balíčky.
---

# Správa školního serveru

**Veřejná vydání a online instalátor teď nejsou dostupné.** Novou verzi
si můžete [spustit ze zdrojů](../development/setup.md) na testovacích datech.
Tento návod je pro správce, kteří už mají instalaci nebo uložené vydání.

Provoz existující instalace zkontrolujte pomocí `bod status`. Před změnami
[uložte zálohu](#záloha-a-obnova) a ověřte, že máte také balíčky své verze.
Příkazy stahující katalog z GitHubu, včetně online aktualizace a přidání agendy,
vyžadují zveřejněné vydání. Pokud máte úplný export, postupujte podle
[offline instalace](#offline-instalace).

## Požadavky na server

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

## Kontrola příloh

Školní instalace posílá nové přílohy před uložením službě ClamAV ve vlastní
síti Dockeru. Port 3310 nevystavujte do internetu. Databázi signatur aktualizuje
FreshClam v kontejneru `clamav`. Pro aktualizace potřebuje odchozí připojení.
Při plánování paměti počítejte podle [doporučení ClamAV](https://docs.clamav.net/manual/Installing/Docker.html)
se 4 GB pro antivir vedle prostředků aplikace a databáze.

Při nálezu nebo překročení limitu skeneru API odmítne soubor s kódem
`MEDIA_SCAN_REJECTED`. Pokud antivir neodpoví nebo kontrolu nedokončí,
API vrátí `MEDIA_SCAN_UNAVAILABLE` a soubor neuloží. Stav služby a průběh
aktualizace signatur ověřte přes `bod logs clamav`. Kontrola nových příloh
nezahrnuje zpětné skenování dříve uložených souborů.

Jedna příloha může mít nejvýše 25 MiB. ZIP, DOCX, XLSX, PPTX, ODT, ODS
a ODP procházejí před antivirovou kontrolou také kontrolou obsahu archivu.
Platí nejvýše 2 000 položek, 25 MiB na položku, celkem 64 MiB po rozbalení
a nejvýše 150násobek velikosti archivu. Do limitů se započítávají
i vložené kancelářské dokumenty. Šifrované archivy, vnořené ZIPy, odkazy,
nebezpečné cesty a vybrané spustitelné formáty API odmítá.

## Správa existující instalace

Pokud adresář `~/.local/bin` není v PATH, používejte úplnou cestu k `bod`.
Konfigurace a data správce jsou v `~/.local/share/bod`; vlastní umístění určuje
`BOD_ROOT` nebo `bod --root /cesta`. První přihlašovací údaje předá instalační příkaz podle zvoleného režimu výstupu.
Dočasné heslo správce se mění při prvním přihlášení. Potom pokračujte
[prvním nastavením školy](../getting-started/school-setup.md).

Za školní HTTPS proxy použijte `--proxy`; proxy předává požadavky na
`127.0.0.1:8080`. Předává celou cestu včetně `/api` a `/modules`.

```sh
bod doctor
bod status
bod modules list
bod logs api --tail 100
```

## Knihovna modulů ve škole

V účtu s oprávněním `school.manage` otevřete **Systém → Knihovna modulů**.
Na kartě **Agendy** najdete verzi jádra, verze webových agend z katalogu
školy a jejich závislosti. Stav **Načteno** potvrzuje načtení webové části
v tomto prohlížeči. Provoz serveru ověřte příkazem `bod status`.
Karta **Komunita** popisuje připravované integrace. Instalace z ní zatím
není dostupná.

Pokud se načetla agenda Škola a máte také oprávnění `people.manage`,
vyberte na kartě **Agendy** modul **Škola** a otevřete **Importovat osoby z CSV**.
Tím zobrazíte [vestavěný import osob](../development/modules.md#vestavěný-import-osob).
Zkontrolujte revizi, otisk profilu, požadovaná oprávnění a sloupce CSV.
Výběr platí pro jeden import. Vložte obsah CSV a odešlete ho ke kontrole
na server školy.
Teprve po kontrole náhledu potvrďte zápis. Import uloží osoby a role,
žáky zapíše také do matriky. Účty ani zařazení do tříd nevytvoří.

## Výstup příkazů

Od `v0.1.5` používají instalační a aktualizační kroky společný stručný výstup.
Příprava obrazů, balíčků, ověření aplikace, záloha a start služeb mají vlastní
pojmenované stavy. Běžně se nevypisují úspěšné výstupy Dockeru, ORAS a pipu.
Pro přehled jednotlivých volání nástrojů přidejte `--verbose` před příkaz nebo za něj.

```sh
bod install --verbose
bod --verbose update
bod status --json
bod update --json
```

Kroky a diagnostika jdou na stderr, výsledek na stdout. Přesměrovaný výstup
neobsahuje ANSI barvy. V CI a při nastavení `NO_COLOR` jsou barvy vypnuté i v terminálu. Režim `--json`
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

V terminálu uvidíte název kroku a stav „Probíhá“, „Hotovo“, „Selhalo“
nebo „Přerušeno“. Po dokončení kroku následuje doba v milisekundách.
Jednotkou v poli `seconds` v JSON zůstává sekunda.

Příkaz `status` zobrazuje službu, její stav a dostupný výsledek kontroly.
Běžící služba bez healthchecku se neoznačuje automaticky za zdravou.
Sloupec **Web v balíčku** v seznamu agend a stejnojmenný údaj v detailu
říkají, zda vydání obsahuje webové rozhraní agendy. Ve výstupu JSON
tomu odpovídá `web_enabled`. Pole `installed` nezávisle uvádí, zda je agenda
ve škole nainstalovaná. Ani jedna hodnota nezaručuje přístup konkrétnímu
účtu. Při výběru během instalace správce označí agendy bez webu.

Pokud se tabulka
nevejde do terminálu, zobrazí se jako svislý seznam bez zkracování hodnot.
`modules info` ukazuje také nainstalované agendy, které na modulu závisejí.

Instalace a přidání agendy oddělují `requested_modules` od nových povinných
závislostí v `dependencies`.

Náhled odebrání vrací také `removed_modules`, `remaining_modules`,
`preserve_data` a `dry_run`. Náhled odinstalace rozlišuje `purge` a zachování
dat; `changed: false` výslovně označuje náhled bez provedení změny.
Výsledný souhrn úspěšných změnových příkazů je v poli `message`.

Do `logs/operation-*.json` správce ukládá jen označení příkazu a kroků,
jejich stav, délku kroků a případný kód chyby. Text chyby, parametry
a podrobnosti z výstupu CLI se do souboru nezapisují. Adresář musí patřit
uživateli, který správce spouští. Správce neukládá diagnostiku přes odkaz
na jiný adresář. Soubory mají práva `0600` a adresář `0700`.

Při zápisu se ponechá posledních 20 diagnostik daného uživatele podle
časové značky v názvu souboru. Stáří se nekontroluje. Aktualizace nemění
obsah dřívějších souborů. Před sdílením starší diagnostiky zkontrolujte,
zda neobsahuje školní data nebo přístupové údaje.

Režim `--verbose` uvádí u volání Dockeru,
Docker Compose a ORAS název nástroje, výsledek a dobu běhu. Při chybě
správce uvádí dostupný návratový kód, signál nebo časový limit. Původní
text podprocesu se do souhrnu nekopíruje. U běžných diagnostických proudů
správce hlásí počet rozpoznaných značek `WARN` a `WARNING`.
Aplikační logy zobrazíte samostatně přes `bod logs`.

První přihlašovací údaje se ukládají do soukromého `.first-admin.txt` v adresáři
instalace s právy `0600`. V interaktivním terminálu se také vypíšou při prvním
spuštění; v JSON a při přesměrovaném stdout dostanete pouze cestu k souboru.
Po prvním přihlášení změňte heslo a tento soubor odstraňte. Úplná odinstalace
`--purge` soubor s úvodními údaji smaže; diagnostiku a zálohy zachová.

## Správa instalace

Příkazy níže jsou dostupné od správce `v0.1.5`. Verzi zjistíte přes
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

Příkaz `bod logs` uvádí službu, závažnost a zprávu. Ze strukturovaných
záznamů vybírá zprávu a úroveň. Omezuje délku řádku, skrývá parametry
adres a vybrané citlivé údaje. Filtr nemění původní záznamy Dockeru.
Před sdílením výstup ručně zkontrolujte, zejména volný text chyb.

### Nedostupná agenda

1. Otevřete přímý odkaz na agendu. Pokud stránka uvádí chybějící závislost,
   začněte tou. Například rozvrh vyžaduje učebny.
2. Porovnejte výstup `bod modules list --json` a `bod modules info timetable`
   s katalogem `/api/v1/system/plugins` v síťovém panelu přihlášeného webu.
   Pro jinou agendu nahraďte `timetable` jejím identifikátorem.
3. V síťovém panelu zkontrolujte odpověď na adresu `entry` z katalogu
   a následné požadavky na soubory agendy. V konzoli vyhledejte
   `module_load_failed`. Záznam obsahuje identifikátor agendy a název
   vstupu. Hodnota `timeout: true` znamená, že vypršel čas pro načtení.
   Podrobnosti o požadavku hledejte v síťovém panelu. Samotné upozornění
   `module_preload_failed` ještě neznamená,
   že se agenda nespustila.
4. Po nápravě použijte „Zkusit znovu“. Ověřte otevření původní stránky
   a načtení dat. Pokud chybí celý katalog, zkontrolujte stav API a jeho
   logy podle příkazů výše.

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

Pro nezávislý dohled nad plánovačem spouštějte nad poslední uloženou kopií
`bod verify /bezpecna/cesta/zaloha --max-age-hours 24`. Limit je příklad.
Zvolte ho podle přijatelné ztráty dat školy. Dohled musí při nenulovém
návratovém kódu nebo výpadku kontroly upozornit správce. Příkaz nic neplánuje.
Čas se počítá od začátku pořizování snímku. Překročení limitu, budoucí čas
i starší formát bez času kontrolu zastaví. Bez volby zůstává původní kontrola
i obnova dostupná. Ověření souborů nenahrazuje zkoušku obnovy.

Záloha zahrnuje databázi, média, konfiguraci a přesný runtime včetně agend.
Obsahuje citlivá školní data, proto ji uložte mimo server a omezte k ní přístup.
Obnova používá nový projekt Compose a zachovává původní datové svazky.
Před přepnutím správce zastaví běžící služby Caddy, API a ClamAV původního projektu.
Při neúspěšném přepnutí se je pokusí znovu spustit. Po úspěšné obnově zastaví
také původní PostgreSQL a Redis. Pomocí `docker compose ls` ověřte, že ze školních
projektů běží jen obnovená sestava. Další instance ClamAV by zbytečně zabírala paměť.

Před každou změnou verze vzniká místní záloha automaticky. Přidání agendy
restartuje API a Caddy. Compose při novém vydání přepne také pomocné služby,
pokud se změnil jejich schválený digest; samotné přidání agendy databázi
nerestartuje. Po neúspěšné
aktualizaci použijte vypsaný příkaz obnovy; neměňte ručně obrazy proti novému schématu.

Automatická záloha a aktualizace sdílí jedno odstavení aplikace: po snapshotu
se už nepřijímají další zápisy před přepnutím. Samostatný `bod backup` obnoví
pouze služby, které před zálohou běžely. Dokončení zálohy se zaznamená až po
zápisu souborů na disk. Cíl zálohy nesmí být uvnitř aktivního runtime.

Při aktualizaci zapíše správce cestu k dokončené záloze do `.pending-update`.
Pokud vytvoření zálohy nebo zápis cesty selže ještě před přepnutím sestavy,
správce se pokusí znovu spustit jen původně běžící služby.
Po zahájení přepnutí už správce při chybě nevrací staré obrazy automaticky,
protože databáze může mít nové schéma. Při přerušení přes Ctrl+C vrátí
kód 130 a v režimu `--json` uvede další krok v `error.recovery_command`.

Pokud existuje záznam o nedokončené aktualizaci, `bod status`
vypíše příkaz obnovy a další aktivace se odmítne, dokud úspěšně neproběhne
`bod restore`. Stejná verze se nepovažuje za zdravou jen podle konfiguračního
souboru: opakované `bod update` také ověří běh a healthchecky služeb.

Na novém serveru stejné architektury obnova chybějící obrazy stáhne podle
přesných digestů z katalogu zálohy. Lokální Docker ID z offline instalace
použije pouze tehdy, když obraz skutečně existuje. Datová záloha obrazy
nekopíruje. Pro obnovu bez přístupu k registru uchovejte i odpovídající
[offline vydání](#offline-instalace) pro stejnou architekturu.

Pro provoz nastavte pravidelné spouštění `bod backup` přes školní plánovač,
kopii mimo server a pravidelnou zkušební obnovu. Místní záloha před aktualizací
nenahrazuje pravidelnou zálohu školních dat.

### Pravidelná oddělená kopie

Volitelné jednotky v adresáři `deploy/systemd` předpokládají Linux se
systemd, správce v `/usr/local/bin/bod` a Restic v cestě služby. Nejsou
automaticky zapnuté. Dřív než je nasadíte, se školou určete správce,
přijatelnou ztrátu dat, dobu obnovy, odstávku a dobu uchování. Záloha
na chvíli zastaví služby, následné ověření už probíhá po jejich spuštění.

Každé škole vyhraďte samostatný šifrovaný repozitář Restic mimo hostitele.
Předem jej inicializujte a ověřte z druhého stroje. Použijte omezený účet,
ověřené spojení a nezávisle chráněnou kopii odolnou proti smazání.
Klíč k obnově uložte ještě odděleně u pověřené osoby. Při výměně klíče
nejdřív ověřte čtení novým klíčem na jiném stroji. Soubor s heslem
uchovávejte mimo kořen instalace. Chraňte i dočasné soubory na šifrovaném
disku s místem na dvě kopie a po přerušení prověřte zbytky `.archive-*`.

Příklad `/etc/bod/archive.env` pro jedinou školu. Hodnoty jsou ilustrační.
Soubor i heslo smějí být čitelné jen správcem služby.

```sh
BOD_ROOT=/srv/bod
RESTIC_REPOSITORY=sftp:backup-host:/backups/school
RESTIC_PASSWORD_FILE=/etc/bod/restic-password
BOD_KEEP=14
BOD_MAX_AGE_HOURS=30
```

Ověřte cestu k nástroji, SSH klíč hostitele, kapacitu, časové pásmo a
čas v jednotce. Příklad počítá s denním během ve 02:00 a hodinovou kontrolou.
Zmeškaný běh se může spustit po zapnutí hostitele i mimo běžné okno.
Jestli to škola nepovoluje, změňte plán před aktivací. Z kořene zdrojů
nainstalujte jednotky a nejdřív vyzkoušejte jednorázový běh ve sjednaném okně.

```sh
install -m 0644 deploy/systemd/bod-* /etc/systemd/system/
systemctl daemon-reload
systemctl start bod-archive.service
systemctl start bod-backup-health.service
systemctl enable --now bod-archive.timer bod-backup-health.timer
systemctl list-timers 'bod-*'
```

`bod archive --keep 14` sdílí zámek údržby s aktualizací. Po uložení
načte snímek zpět a ověří archivy, součty a původní značku dokončení.
Teprve potom odstraní staré spravované snímky pomocí `restic forget`.
Pravidelné uvolnění místa příkazem `restic prune` plánujte zvlášť.
Správce neodstraňuje místní zálohy aktualizací. Změnu repozitáře
je nutné řešit jako řízenou migraci včetně zachování starých kopií.

`bod backup-health --max-age-hours 30 --json` vrátí při chybě nenulový kód.
Časy jsou sekundy UTC od unixové epochy. Sledujte obě služby z jiného stroje,
včetně chybějícího výsledku kontroly. Nastavte doručení výstrahy pověřené
osobě a otestujte je při výpadku. Na samotném hostiteli nelze zjistit ztrátu
celého stroje. Kontrola dostupnosti nenahrazuje zkušební obnovu.

Na čistém stroji zvolte podle času a štítku školy přesné ID z
`restic snapshots`. Do prázdného chráněného adresáře proveďte
`restic restore "$ID" --target "$DEST" --verify`, pak `bod verify "$DEST"`
a následující zkoušku. Připravte také balíčky příslušného vydání.

### Zkouška obnovy

Příkaz `bod verify` zkontroluje soubory zálohy. U aktuálního formátu porovná
také součty v souboru `.complete`. Starší zálohy s prázdným souborem
`.complete` tyto součty nemají. Při automatizaci kontrolujte návratový kód
příkazu a ve výstupu `bod verify /bezpecna/cesta/zaloha --json` také pole
`checksums_verified`. Po úspěšném porovnání má hodnotu `true`, u staršího
formátu bez součtů `false`. Při neshodě součtů příkaz skončí chybou.
Přihlášení a dostupnost příloh ověřte až po obnovení služeb.

1. Na odděleném serveru stejné architektury připravte prázdný adresář
   a kopii zálohy. Zamezte přístupu uživatelů a odesílání pošty či upozornění
   ze zkušební instance. Produkční DNS ponechte beze změny.
2. Zaznamenejte čas začátku, verzi správce a poslední známý zápis před zálohou.
   Nad kopií spusťte `bod verify` a poté `bod restore`. Při chybě kontrolu
   zastavte a uchovejte původní zálohu.
3. Přes `bod status` ověřte služby. Výstup `bod modules list --json` porovnejte
   se seznamem instalovaných agend a jejich verzemi před zálohou.
   V obnovené aplikaci ověřte přihlášení, poslední zápis, rozvrh a otevření
   známé přílohy. Ověřte také odmítnutí přístupu účtu bez oprávnění.
4. Zapište čas dokončení, dobu do zpřístupnění aplikace, nejnovější obnovený
   zápis, výsledek kontroly přílohy a případné odchylky. Porovnejte je s cíli
   školy pro dobu obnovy a přípustnou ztrátu dat. Do záznamu nevkládejte
   hesla, obsah příloh ani osobní údaje.

## Offline instalace

Na počítači s Linuxem stejné architektury, Dockerem a připojením k internetu připravte instalační balíček.

```sh
bod export ./bod-offline --modules timetable
```

Zvolte prázdný cílový adresář. Správce nejprve připraví balíčky a obrazy
v dočasném podadresáři na stejném disku. Katalog `release.json` přesune
na místo jako poslední. Po chybě během stahování můžete export do prázdného
adresáře zopakovat. Přenášejte pouze výsledek úspěšně dokončeného příkazu.

Přeneste adresář, příslušný instalační binární soubor a jeho kontrolní součet
na školní server. Ověřte součet a spusťte:

```sh
./bod-linux-amd64 install --bundle ./bod-offline --proxy
```

Na Alpine použijte variantu `-musl`. Bez internetu HTTPS ukončuje školní proxy;
automatické vydání veřejného certifikátu vyžaduje internet. Export obsahuje stejné OCI artefakty jako
online instalace v jednom OCI layoutu a jednou exportované Docker runtime
obrazy. Závislosti nemají samostatné kopie celého systému. Offline aktualizace
používá `bod update --bundle /cesta/k/nove-verzi`. Nové vydání musí
obsahovat všechny zachované agendy. Ponechte v Dockeru i obraz dosavadního
API. Správce ho potřebuje pro zálohu médií a jeho dostupnost ověří ještě
před zastavením služeb. Při přípravě prostředí a offline záloze správce
zakáže Dockeru chybějící obraz stáhnout.

### Obnova bez stahování obrazů

V adresáři offline vydání ponechte společně `release.json`, `images.json`
a `images.tar`. Použijte vydání se stejným jádrem a provozními obrazy,
jaké obsahuje katalog zálohy. Záloha uchovává také původní konfiguraci
domény a portů. Před obnovou zkontrolujte, že na cílovém serveru odpovídají
zapojení školní proxy. Nový projekt Caddy nemá původní veřejné certifikáty.

Zkontrolujte v `bod restore --help`, že váš správce podporuje `--bundle`.
Na odděleném serveru použijte například tyto příkazy.

```sh
bod verify /bezpecna/cesta/zaloha
bod --root /srv/bod restore /bezpecna/cesta/zaloha --bundle ./bod-offline
bod --root /srv/bod status
```

Správce porovná katalogy a identifikátory obrazů. Chybějící obrazy načte
z archivu a při spuštění obnovy zakáže Compose jejich stažení. Web a agendy
obnoví ze zálohy. Při neshodě ověřte, ke kterému vydání export patří.
Po spuštění dokončete [kontrolu obnovených dat](#zkouška-obnovy).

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

Z kořene repozitáře spustíte vývojovou verzi instalátoru včetně závislostí
příkazem `scripts/run uv run --all-packages --frozen python -m deploy --help`.
Rozdělení příkazů, aktualizací a přenosu balíčků popisuje
[mapa instalátoru](../development/code-map.md#instalátor).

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
agendy ještě před přípravou runtime. Návrat provádějte pomocí `bod restore`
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

Pro ověření dříve staženého souboru nastavte proměnnou `tag`
na přesný tag odpovídající jeho verzi. Příklad pro Linux amd64 použijte
jen s binárním souborem z uvedené verze.

```sh
tag=v0.2.1
gh attestation verify ./bod-linux-amd64 --repo bodhq/bod \
  --signer-workflow bodhq/bod/.github/workflows/ci.yml --source-ref "refs/tags/$tag"
```

GitHub CLI není nutný pro běžnou instalaci. Podpisy vznikají při skutečném
release běhu v GitHub Actions; lokální sestavení je nevytváří.

## Ověření identity a doručování e-mailů

Při použití správce `bod` nastavte poštu, OIDC, webová oznámení a požadavek
na vícefaktorové ověření v `config.env`. Správce tyto volby nepřebírá
z prostředí terminálu ani v případě, že v konfiguraci školy chybějí.
Při ručním spuštění `docker compose` se tento filtr nepoužije.

Instalátor jednou vytvoří `CREDENTIAL_ENCRYPTION_KEY` v `config.env`. Při aktualizaci
ho zachovává a doplní ho i starší instalaci. Klíč chrání nastavení ověřovacích aplikací
a uložené doručovací tokeny. Je součástí konfigurační zálohy: uchovávej ho společně
s databází a při běžné aktualizaci ho neměňte.

Pro obnovu hesla, aktivaci nového účtu a ověření e-mailové adresy nastavte v `config.env` `SMTP_HOST`,
`SMTP_PORT` (výchozí 587), `SMTP_SENDER` a případně `SMTP_USERNAME` a `SMTP_PASSWORD`.
Po změně spusťte `bod restart`. Server používá SMTP se STARTTLS. Bez nastaveného
odesílatele a serveru tyto operace vracejí chybu nedostupné služby; samotné zapnutí
ověřovací aplikace SMTP nepotřebuje. `REQUIRE_PRIVILEGED_MFA=true` zapínejte až po
nastavení druhého faktoru u správců a ověření obnovy přístupu.

### Délka relace a limity přihlášení

Bez vlastního nastavení platí výchozí hodnoty serveru. Volitelné položky
v `config.env` zadejte jako kladná celá čísla a použijte `bod restart`.
Při aktualizaci zkontrolujte i dříve nevyužité položky s těmito názvy.

| Položka                             | Výchozí hodnota | Význam                                           |
| ----------------------------------- | --------------: | ------------------------------------------------ |
| `SESSION_IDLE_DAYS`                 |               7 | Platnost od vydání nebo obnovení relace ve dnech |
| `SESSION_REFRESH_THRESHOLD_DAYS`    |               2 | Zbývající dny, kdy může požadavek obnovit relaci |
| `SESSION_ACTIVITY_INTERVAL_SECONDS` |             300 | Interval zápisu aktivity v sekundách             |
| `LOGIN_MAX_FAILURES`                |               5 | Neúspěšné pokusy pro jedno jméno a adresu IP     |
| `LOGIN_IP_MAX_FAILURES`             |             100 | Neúspěšné pokusy napříč účty na jedné adrese IP  |
| `LOGIN_LOCK_MINUTES`                |              15 | Doba blokace v minutách                          |

Při návratu k výchozím hodnotám příslušné řádky odstraňte. Nenechávejte
prázdné hodnoty. U školy se společnou adresou IP počítejte se souběhem
přihlášení celé třídy.

### Přístupové klíče a další přihlášení

Jako první položku `ALLOWED_ORIGINS` uveďte přesnou adresu webu školy
s HTTPS bez cesty a koncového lomítka. Vývoj podporuje i HTTP na
`localhost`. Pro WebAuthn používá bod název hostitele této adresy jako
RP ID. Po změně domény může být nutné klíče znovu zaregistrovat.
Při deaktivaci účtu, přidělení dočasného hesla nebo změně osoby se
uložené vazby na klíče a školní přihlášení odeberou.

Jednorázové výzvy a potvrzení z druhého zařízení používají Redis 7.
Obnovení přístupu vyžaduje zachování původní konfigurace, databáze a domény.
Přihlášení e-mailem se nabízí při nastaveném doručování a šifrování.
Zkontrolujte doručení na ověřenou adresu a otevření odkazu ve stejném
prohlížeči. Adresa musí být přiřazena jedinému aktivnímu účtu.

### Školní přihlášení přes OpenID Connect

Nastavte `OIDC_ISSUER` na přesnou HTTPS adresu vydavatele a
`OIDC_CLIENT_ID` na veřejný identifikátor registrované aplikace.
Provozujte pouze s důvěryhodným poskytovatelem, který podporuje discovery,
veřejného klienta bez tajemství, autorizační kód s PKCE S256, rozsah
`openid` a podpis ID tokenu RS256. ID token musí mít jediného příjemce,
kterým je registrovaná aplikace. Výměnu kódu provádí server bodu.
Ponecháte-li proměnné prázdné, školní přihlášení se nenabídne.

Zaregistrujte dvě přesné návratové adresy na hlavní doméně školy,
jednu s cestou `/login` a druhou s `/app/settings/security`. Přesměrování
s parametry `code` a `state` nezaznamenávejte do provozních logů.
Po změně konfigurace spusťte `bod restart`. Uživatelé si propojení
[potvrdí v zabezpečení účtu](../guides/account.md). Bod používá dvojici
vydavatele a identifikátoru subjektu. Nepřiděluje účty ani role podle
shody e-mailu nebo údajů přijatých od poskytovatele.

### Pravidla přihlášení podle rolí

V nabídce akcí u role zvolte **Pravidla přihlášení**. Správce rolí může
zakázat klíče, přihlášení bez dalšího kódu u ověřeného klíče, potvrzení
jiným zařízením, e-mail i školní účet. Ve výchozím stavu role povoluje
všechny tyto možnosti. E-mail a školní účet vyžadují i provozní nastavení.
Heslo zůstává dostupné. Změnu potvrďte vlastním heslem a při zapnutém
dvoufázovém ověření také kódem.

U více rolí platí průnik povolených metod. Přepnutí aktivní role omezení
neuvolní. Při zpřísnění pravidel může server při dalším požadavku odmítnout
stávající relaci. Při `REQUIRE_PRIVILEGED_MFA=true` u účtů s privilegovanou
rolí přístupový klíč nenahrazuje zapnutý druhý faktor.

### Historie a obnova přístupu

Cookie `bod_browser` obsahuje náhodný identifikátor pro rozpoznání
prohlížeče. Sama nepřihlašuje. Historie uchovává čas, metodu, údaj
o prohlížeči a otisk identifikátoru vázaný na účet. Zobrazuje nejvýše
50 úspěšných přihlášení za posledních 90 dní. Pro mazání starších
záznamů zajistěte pravidelný běh `server.scripts.maintain_records`.
Po vymazání cookie nebo vyřazení posledního záznamu o prohlížeči
se při dalším přihlášení znovu odešle upozornění v aplikaci.

Po osobním ověření totožnosti vyberte u účtu **Obnovit přístup**.
Obnovu provádí jiný správce v aktivní roli správce s oprávněním spravovat
uživatele a se zapnutým dvoufázovým ověřením. Opíše jméno účtu a potvrdí
vlastní heslo a kód. Obnova zruší relace, klíče, školní propojení, druhý
faktor a dosud platné odkazy. Dočasné heslo předejte přímo uživateli.
Po přihlášení si musí změnit heslo. Zkontrolujte nové nastavení ověření.
Obnova se zaznamená do auditu a uživatel dostane upozornění v aplikaci.

Pokud už žádný správce nemá přístup, může pověřený provozovatel po
ověření totožnosti obnovit aktivní účet správce v interaktivním terminálu
prostředí API příkazem `python -m server.scripts.recover_admin JMENO`.
Potvrďte jméno správce. Příkaz vypíše dočasné heslo, proto nepoužívejte
záznam terminálu ani přesměrování výstupu.

## Ověřování školních údajů

Před aktualizací zazálohujte databázi, konfiguraci a média. Při obnově
zachovejte původní `CREDENTIAL_ENCRYPTION_KEY`. Ověřování údajů vyžaduje
důvěryhodné HTTPS. Do logů proxy a trasování neukládejte těla požadavků
ani odpovědí. Šifrované návrhy oprav jsou dostupné nejdéle 30 dnů.

V adresáři instalace nastavte každodenní údržbu pod účtem správce
instalace, například přes plánovač úloh serveru. Příkaz také obnovuje
doručení oznámení a odstraňuje nepřipojené přílohy po skončení platnosti.

```sh
docker compose --env-file config.env --env-file images.env -f compose.yml \
  exec -T api python -m server.scripts.maintain_records
```

Kontrolujte návratový kód úlohy. Zálohy mají samostatnou dobu uchování.
Právo ověřovat údaje (`school.identity.verify`) přidělte jen odpovědným
pracovníkům. Pro zobrazení celé hodnoty je navíc nutné
`school.identity.reveal`, opětovné ověření heslem a případně druhý faktor.
Zobrazení se zaznamená do auditu.

## Push oznámení

V `config.env` nastav `PUSH_ENABLED=true`, `PUSH_VAPID_SUBJECT` na kontaktní
`mailto:` adresu nebo HTTPS adresu provozovatele a `PUSH_VAPID_PRIVATE_KEY` na
base64url kódovaný DER soukromý klíč P-256. Klíč vytvoř jednou v chráněném
prostředí pomocí `cryptography`: `ec.generate_private_key(ec.SECP256R1())`,
export `Encoding.DER`, `PrivateFormat.PKCS8`, `NoEncryption()`, pak
`base64.urlsafe_b64encode(...).rstrip(b"=")`. Výsledek vlož do neveřejného
`config.env`, nezapisuj jej do repozitáře. Ulož jej do konfigurační zálohy spolu
s `CREDENTIAL_ENCRYPTION_KEY`. Běžná aktualizace nesmí tyto klíče měnit.
Po změně spusť `bod restart`. Neplatná zapnutá konfigurace zastaví start API.

`GET /api/v1/notifications/push-config` je veřejný a vrací pouze dostupnost,
veřejný odvozený VAPID klíč, způsob registrace a formát. Web má použít
`PushManager.subscribe({userVisibleOnly: true, applicationServerKey: ...})`
a hodnoty `endpoint`, `p256dh`, `auth` z `PushSubscription` odeslat přihlášeným
idempotentním příkazem na uvedenou registrační cestu s vlastním názvem
zařízení. Registrace používá `profile.self.update`; inbox, seznam zařízení a
historie jeho doručení používají `profile.self.read`. Soukromé klíče zařízení
ani URL odběru se nevracejí, jsou šifrované v databázi.

Výchozí `PUSH_ALLOWED_HOSTS` dovoluje přesné hosty `fcm.googleapis.com`,
`updates.push.services.mozilla.com`, `web.push.apple.com`. Pokud je potřeba
jiná push služba, nastav úplný JSON seznam důvěryhodných veřejných hostů.
Server připouští HTTPS na portu 443, kontroluje veřejné DNS adresy a odmítá
přesměrování; nepoužívá proxy z prostředí. Provozní síť musí umožnit DNS a
odchozí HTTPS k těmto službám. Toto není obecná proxy na libovolné adresy.

Každý nový inbox záznam vytvoří pro právě registrovaná zařízení transakční
frontu. Registrace nedoručuje starou historii. Pracovník API obnoví nedokončené
položky po pádu a před každým odesláním znovu ověří účet, aktuální přiřazené
role, oprávnění ke zdroji, předvolbu i odběr. Odesílá šifrovaný signál
`inbox_signal` s identifikátorem inbox položky; neobsahuje jména, texty zpráv,
známky ani identifikátor zdrojového školního záznamu. Obsah web načte ze
schránky s aktuálním oprávněním. Service worker, viditelné obecné oznámení,
souhlas uživatele a obsluha kliknutí jsou navazující frontendová práce.

Odpovědi služby 404/410 odvolají odběr a odstraní jeho tajná data. Chyby 429,
5xx a síťové výpadky se opakují nejvýše pětkrát s prodlevou, nejvýše do
24 hodin od vytvoření oznámení; poskytovatelská TTL je 60 sekund. Ostatní
odmítnutí jsou konečná pro dané doručení. Stav `accepted` v
`GET /notifications/push-devices/{id}/deliveries` potvrzuje převzetí push
službou, nikoli přečtení nebo zobrazení v prohlížeči. Doručení je alespoň
jednou: při pádu po převzetí služby může dorazit stejný identifikátor znovu,
proto jej service worker musí sloučit. Odvolání či obnovení odběru ruší jeho
staré čekající položky. Po výměně VAPID klíče je potřeba nová registrace
prohlížečů. Koncové ověření proveď s registrovaným prohlížečem a skutečnou
push službou; izolovaný test protokolu toto provozní ověření nenahrazuje.

SMTP používá existující trvalou šifrovanou frontu se třemi pokusy. Bez SMTP
nelze doručit obnovu hesla či ověření adresy; tato instalace nemá předstírané
e-mailové doručení. Nové účty lze bezpečně vydat s `delivery_method=handoff`:
oprávněný vydávající předá krátkodobý jednorázový token mimo aplikaci a účet
aktivuje teprve jeho spotřebování. Tento postup neoznačí e-mail za ověřený.
Při ztrátě přístupu už existujícího účtu použij oprávněnou administrátorskou
obnovu přístupu podle stávajících postupů; nikdy nesdílej hesla v auditu.

Protokol a registrace vycházejí z [PushSubscription](https://developer.mozilla.org/en-US/docs/Web/API/PushSubscription)
a použitého [pywebpush](https://github.com/web-push-libs/pywebpush).

## Místní přehled převzatých komunitních balíčků

Funkce je ve výchozím stavu vypnutá. Správce může na kartě **Komunita**
zobrazit názvy a verze vybraných balíčků převzatých školou.
Přehled nespouští jejich JavaScript ani Python. Nezařazujte komunitní
balíčky do prostředí API, zdrojů webu ani seznamu vestavěných modulů.

1. Připravte aktuální soubor `current.json` školním nástrojem. Do prostředí
   API připojte jen adresář přehledu pro čtení. Soubor se nahrazuje atomicky.
   Připojením jediného souboru můžete přijít o následující změny.
2. V odděleném adresáři se zápisem pouze pro správce vytvořte pravidla
   viditelnosti. Nastavte v prostředí API `COMMUNITY_VIEW_FILE` na absolutní
   cestu k přehledu a `COMMUNITY_VISIBILITY_FILE` na cestu k pravidlům.
   Zajistěte, že API může oba soubory číst. Každá škola používá vlastní
   klíč, instanci a úložiště. Ani jeden soubor nesmí upravovat moduly.
3. Po nezávislé kontrole použijte z přehledu hodnoty `school` a `plan`.
   Doplňte UUID účtu a platný kód role. Příklad obsahuje zástupné hodnoty.

```json
{
  "format": 1,
  "school": "<otisk klíče školy>",
  "plan": "<otisk přijatého plánu>",
  "grants": [
    {
      "user": "<UUID účtu>",
      "role": "school_manager",
      "permission": "school.manage",
      "module": "library"
    }
  ]
}
```

API při každém požadavku kontroluje relaci, povinnou změnu hesla,
požadavek na nastavení MFA, oprávnění `school.manage`, účet, aktivní roli
a oprávnění z pravidla. Výchozí pravidlo dovoluje pouze zobrazení.
Po změně plánu rozhodněte o viditelnosti znovu. Pro okamžité odebrání
při příštím dotazu odstraňte odpovídající pravidlo. Otevřená karta
se při běžném připojení dotazuje po 30 sekundách.

Přehled starý 24 hodin, neplatná konfigurace, nesoulad sestavy, školy
nebo verze jádra vedou k prázdnému seznamu. Obnovujte přehled pouze
z důvěryhodné aktuální revize. Čas přehledu určuje poslední místní kontrolu.
Aplikace sama nezjišťuje nová stažení vydání z registru.

### Spuštění schváleného formuláře z knihovny

Tuto volitelnou funkci použijte na Linuxu s místním školním nástrojem
z [registru](https://github.com/bodhq/registry#spojení-s-knihovnou-bodu).
Škola určí konkrétní vydání, ověří oprávnění a zprovozní jeho službu
`--form ID@VERZE --worker ADRESÁŘ`. Používejte pouze úlohy určené
pro nesenzitivní vstupy bez vedlejších účinků. Nezadávejte školní exporty.

1. Připojte adresář unixových soketů do API pouze pro čtení. Nastavte
   `COMMUNITY_WORKER_DIRECTORY` na jeho absolutní cestu v API. Uživatel
   API musí mít právo připojit se k soketu. Nikdy nepřipojujte Docker,
   neveřejné klíče, OCI ani databázi schválení.
2. Do konkrétního pravidla v poli `grants` přidejte `"run_form": true`.
   Samotný přístup k přehledu ani jiné pravidlo pro jinou roli nestačí.
   Po změně sestavy obnovte službu a znovu posuďte pravidla.
3. V knihovně na kartě **Komunita** otevřete úlohu u příslušného
   balíčku. Popisky a výsledky pocházejí od vydavatele. BOD zobrazuje
   pouze text, nabídky a seznamy názvů. Službě předává identifikátor
   a verzi, otisky školy a plánu a zadané hodnoty bez relace uživatele.
4. Odstraňte `run_form` pro návrat k pouhému zobrazení. BOD znovu čte
   pravidla i po výpočtu. Odebrání oprávnění nezruší již spuštěný výpočet.
   Při nedostupnosti služby ověřte její stav, přesnou verzi, oprávnění
   soketu a aktuálnost podpisů. Časový limit reverzní proxy musí pokrýt
   i dobu spuštění kontejneru. Neopakujte automaticky odeslané požadavky.

### Kontrola zařazení žáků ve více částech školy

Volitelné místní rozhraní `record-summary.v1` vyžaduje aktivní modul Škola,
schválené vydání podporující tuto úlohu a službu se soketem popsanou výše.
Oprávnění `run_form` povoluje pouze formulář. Pro kontrolu souhrnu přidejte do
jednoho pravidla v `grants` pro konkrétní účet, roli a modul následující položku.
Příklad obsahuje fiktivní IZO. Přesný identifikátor profilu a jeho období
ověřte u poskytovatele dat.

```json
{
  "record_summary": {
    "version": "0.1.0",
    "izo": "000000001",
    "profile": "sample",
    "start": "2026-01-01",
    "end": "2026-06-30"
  }
}
```

Uživatel potřebuje současně `school.manage`, `registry.manage` a právo
uvedené v pravidle. Více odpovídajících souhrnů pro tentýž modul kontrolu
zablokuje. Platnost věty musí zasahovat do období včetně krajních dat.
Opravenou větu nahrazuje její nová verze, i když se přesunula mimo období.

Po aktualizaci školního nástroje obnovte místní přehled. Starší přehled
bez vydavatele stále zobrazí balíčky, ale neumožní kontrolu souhrnu.
Nejprve aktualizujte API a web, potom službu registru. Předchozí API
může odmítnout nová pole přehledu. Při návratu obnovte odpovídající verzi
služby a přehled znovu vytvořte ze schválené sestavy.

1. Na kartě **Komunita** zkontrolujte vydavatele, IZO, profil a období.
   Označení oficiálního rozšíření vyžaduje samostatný klíč organizace
   ve školním nástroji. Samo o sobě nezvyšuje oprávnění.
2. Zvolte **Povolit na 15 min**. Souhlas je vázaný na právě přihlášeného
   uživatele, jeho relaci, roli a nabídku. Kontrola se sama nespustí.
3. Zvolte **Zkontrolovat souhrn**. Do konce platnosti lze kontrolu opakovat.
   Po vypršení platnosti nebo změně nabídky je třeba nový souhlas.
4. Volbou **Odvolat přístup** zrušíte povolení v této relaci. Pro zákaz
   dalších souhlasů odeberte pravidlo na straně školy.

Při spuštění místně předáte počty platných vět,
jedinečných žáků a dvojic žák–část. Malé počty mohou být citlivé.
Vyhodnoťte účel a rozsah před povolením. Modul nedostane IZO, data období,
identifikátory osob ani obsah vět. Výsledek modulu je orientační.
Prázdný výsledek může znamenat také nesprávně zvolený profil.

Souhlas a jeho odvolání zaznamenávají události `community.summary_allowed`
a `community.summary_revoked`. Dočasné povolení používá existující úložiště
plánů operací. Změna pravidla `record_summary` vyžaduje obnovení nabídky. Při změně oprávnění nebo vět během výpočtu BOD výsledek
nevydá. Již předané počty nelze vzít zpět. Záznamy `registry.summary_requested`
a `registry.summary_completed` umožňují rozlišit požadavek a dokončení.
Schválení kontroly nezakládá oprávnění ke stažení XML.
