---
title: Analytické jádro rozvrhu
description: Fronta generování, model CP-SAT, kontrola kandidátů a samostatné převzetí výsledku.
---

# Analytické jádro rozvrhu

Analytiku vlastní `modules/timetable/api/bod_timetable`. Generování hledá
rozmístění; doménová kontrola rozhoduje o jeho úplnosti a platnosti. Výsledek
solveru se nikdy nestává zveřejněným rozvrhem bez samostatného příkazu.
Celkové členění systému popisuje [architektura](architecture.md).

## Průběh běhu

1. API uloží požadavek a neměnné vstupy do databázové fronty.
2. Pracovník převezme běh a spustí výpočet v samostatném procesu.
3. Příprava ověří variantu, kalendář, cykly, dotace a vybrané úvazky.
4. Konstrukce a CP-SAT hledají úplné rozmístění podle tvrdých podmínek.
5. Úplná doménová kontrola ověří kandidáta před jeho uložením.
6. Optimalizace zlepšuje preference při zachování nejlepšího ověřeného návrhu.
7. Samostatný náhled a příkaz převzetí znovu ověří revize a doménová pravidla.

Pracovník průběžně ukládá fázi, ověřeného kandidáta a stav hledání. Reaguje
na zastavení; heartbeat čte řídicí stav bez celého velkého vstupního JSON.
HTTP požadavek nečeká na dokončení solveru a výpočet nepoužívá další frontovací
službu mimo databázi.

## Konstrukce a CP-SAT

U prázdné pravidelné varianty předchází nativnímu hledání konstruktivní
rozmístění bloků. Zohledňuje obsazenost vyučujících a jednotlivých žáků napříč
skupinami, kapacity a nedostupnost učeben, rezervace a obědové intervaly.
Při řazení pozic používá zapnuté preference. Selhání konstrukce není důkazem,
že zadání nemá řešení; neúplný návrh může sloužit jako opravitelná nápověda.

Platný úplný výchozí rozvrh se ověří stejnou kontrolou jako nové kandidáty.
Zůstává nejlepším známým návrhem také při úplné přestavbě. Odemčené hodiny
nejsou tímto převzetím zafixované. Chybějící učebny mají při výběru kandidáta
přednost před nižší penalizací preferencí.

CP-SAT dostává pouze nápovědu, nikoli nová pevná omezení. Pomocné proměnné
lze dopočítat nad dočasně zafixovaným kandidátem; trvalé zámky hodin se řídí
skutečnými zámky varianty. Úplný stav lze znovu použít pouze při shodě modelu
a ověřených rozhodovacích proměnných.

Pokud zbývá jediný blok nebo nejvýše 5 % bloků, generátor zkusí pro každý
chybějící blok uvolnit místo přesunem jednoho jiného bloku. Hledá ve stejném
týdnu mezi stejně dlouhými bloky se společným zdrojem a stejnými obědovými
pravidly. Přesun provede, jen když pro oba bloky najde i volné učebny.
Pokud rozmístění zůstane neúplné, zkusí jiné pořadí a širší opravu v CP-SAT.

### Výměny hodin a přidělení učeben

U úplného pravidelného rozvrhu s učebnami a bez pevných hodin může generátor
ještě před optimalizací v CP-SAT vylepšit první ověřený návrh. V jednom kroku
mění čas výuky pouze pro žáky se společným týdenním rozvrhem a stejnými
pravidly oběda. Souběžné skupiny mohou mít různé předměty. Musí dohromady
pokrývat stejné žáky a jejich složení musí zůstat stálé. Složitější vazby
řeší následně model celé školy.

Generátor zkouší přesuny, výměny úseků výuky a výměny mezi třemi dny.
Zachovává celistvost bloků a přepočítává dopady na dotčené učitele.
Pro každý vyučovací čas pak přiděluje učebny společně pomocí toku
s minimálními náklady v OR-Tools. Při dalším průchodu zohlední předchozí
i následující hodinu každého žáka a učitele. Vícehodinová cvičení si
v tomto kroku ponechají přidělenou učebnu.

Odhady během výměn slouží jen k výběru návrhu ke kontrole. Předchozí návrh
nahradí až úplná varianta bez blokujících chyb s nižší celkovou penalizací.
Výměny neposkytují důkaz optimálnosti ani nezvyšují dolní mez.

### Kontrola a další hledání

U opakujících se dnů stačí v modelu vytvořit stejná omezení jednou.
Generátor porovná hodiny včetně složení skupin. Dny s nedostupností učitele
nebo učebny zpracuje samostatně. Pro společný oběd navíc ověří shodu
zařazení žáků do tříd.

Kontrola oken, pozdních konců a přesunů vychází z denního rozvrhu každého
žáka a učitele. Při shodě dne v týdnu, hodin, časů, učeben a obědových
přestávek vyhodnotí pravidlo jednou a zohlední počet opakování. V souhrnu
zůstane datum prvního výskytu i celková penalizace za celé období.

U pravidelné výuky generátor postupně zkouší jiné učebny, výměny během
jednoho dne, týdenní rozvrhy žáků s nejvíce přesuny a poslední hodiny dne.
Souběžné skupiny a vícetýdenní cykly respektuje stejný model jako při
hledání nad celou školou. Po každém pokusu se dočasná omezení uvolní.
Před uložením projde návrh úplnou kontrolou.

Při delší stagnaci může hledání až třikrát změnit výběr skupin a vrátit
se k optimalizaci napříč týdnem. Výchozím bodem je nejlepší ověřený návrh.
Hlavní průchody sdílejí rozpočet deterministické práce CP-SAT. Při výslovném
časovém limitu generátor zohledňuje také dobu předchozí kontroly, aby zbyl
čas na ověření výsledku.

## Jak číst rozdíl vůči dolní mezi

Nejlepší ověřený návrh určuje horní mez minimální penalizace. Dolní mez
říká, pod jakou hodnotu se žádný návrh v daném modelu nedostane. Při
penalizaci 1 000 a dolní mezi 900 může další hledání ušetřit nejvýše
100 bodů (10 %). I současný návrh už může být optimální.

U pravidelné výuky s přidělenými učebnami dostane CP-SAT výchozí dolní mez
odvozenou ze zapnutých pravidel. Výpočet zahrnuje jen jisté náklady.

- Pro každého učitele a žáka hledá nejlevnější rozložení povinného počtu
  hodin do dnů při daném zvonění, obědě a četnosti jednotlivých dnů.
- Návštěva několika vzájemně disjunktních souborů učeben vyžaduje přesuny.
  Pokud se jim lze vyhnout soustředěním předmětu do jednoho dne, výpočet
  započítá jen úsporu krytou penalizací za porušení rozložení předmětu.
  Váhu této penalizace sdílejí všichni dotčení účastníci.
- U hodiny, kterou nelze umístit do žádné kmenové učebny skupiny,
  započítá odpovídající cenu.
- Při dělené výuce mohou skupiny současně potřebovat různé učebny.
  Při návratu ke společné hodině se potom alespoň část žáků musí přesunout.
  Učebna přichází v úvahu pouze tehdy, když její kapacita a dostupnost
  umožňují alespoň jeden opakující se termín.

Výpočet používá pouze stálá členství ve skupinách. Pokud výjimky mění
pravidelnou výuku nebo chybějí učebny, zůstává k dispozici mez samotného
CP-SAT. Meze dílčích hledání s dočasně zamčenými hodinami se do celkového
výsledku nepřenášejí. Význam polí popisuje [API](api.md).

## Kontroly a metriky

Povinné podmínky, neověřené údaje a preference mají odlišný význam.
`enforcement` profilu pravidel určuje způsob vynucení. Chybějící nebo vypnutá
preference nevytváří skrytý optimalizační cíl.

Okna se počítají z celého dne konkrétního žáka, ne z izolovaného rozvrhu
podskupiny. Obědové intervaly sdílí generátor, doménové kontroly a analýza.
Shodné denní rozvrhy mohou sdílet výpočet, ale počet dotčených osob a váhy
opakovaných výskytů zůstávají zachované.

Analýza odděluje interní hodnoty od veřejných modelů API. Lehčí náhled editoru
vynechává nevyužité detailní metriky jako `null`; kontrola obou stavů a skóre
zůstává úplná. Sdílení mezivýsledků platí jen uvnitř výpočtu nebo při ověřené
shodě kandidáta, nikoli jako cache mezi nezávislými požadavky a běhy.

## Převzetí a publikování

Náhled čte celý uložený kandidát a jeho původní vstupy. Vrací původní a nové
rozmístění, porovnatelné penalizace a nálezy. Stránkování seznamu výsledků
nesmí oříznout náhled mřížky.

`room_transfers` uvádí počet různých žáků a vyučujících s hlášeným přesunem.
`room_transfer_pairs` počítá dvojice navazujících hodin. Dvojice se započítá
jednou, i když se opakuje celý rok nebo se týká více lidí. Penalizace naopak
zahrnuje opakování, počet osob a váhu pravidla.

Příkaz převzetí může připnout `result_revision`. Server odmítne změněný
výsledek nebo zastaralé podklady. Náhled sám nevytváří variantu a převzetí
návrhu nezveřejňuje výuku; publikace a nahrazení stálého rozvrhu jsou další
samostatné operace.

## Mapa implementace

| Cesta v API rozvrhu                                        | Odpovědnost                                     |
| ---------------------------------------------------------- | ----------------------------------------------- |
| `generation/router.py`, `schemas.py`, `service.py`         | Kontrakt a životní cyklus běhu                  |
| `generation/process.py`                                    | Samostatný proces výpočtu                       |
| `generation/solver.py`                                     | Řízení hledání a ověřování kandidátů            |
| `generation/construction.py`                               | Konstruktivní první rozmístění                  |
| `generation/refinement.py`                                 | Výměny bloků a hodin mezi dny                   |
| `generation/room_matching.py`                              | Společné přidělování učeben pro souběžnou výuku |
| `generation/model.py`, `objective.py`, `resource_slots.py` | Model a preferenční cíl CP-SAT                  |
| `generation/bounds.py`                                     | Dolní mez penalizace pravidelné výuky           |
| `generation/search.py`, `effort.py`                        | Řízení hledání a objemu práce                   |
| `analysis/router.py`, `schemas.py`, `service.py`           | Analytické přehledy a metriky                   |
| `room_selection.py`                                        | Společný výběr učeben podle typu a kapacity     |

Čas výpočtu závisí na konkrétním zadání. Splnění povinných podmínek
umožňuje posoudit návrh, ale samo o sobě nedokazuje optimální výsledek.
