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

Při optimalizaci bez výslovného časového limitu běží jedno portfolio se
zachovanými naučenými klauzulemi, mezemi a interním LNS. Rozpočet vychází
z deterministické práce CP-SAT, nikoli ze slibu dokončení do určitého počtu
sekund. Výslovný časový limit zahrnuje dosavadní čas běhu. Pokračování zachovává
ověřený výsledek a mění prostor hledání; neprohlašuje jej automaticky za optimum.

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

Příkaz převzetí může připnout `result_revision`. Server odmítne změněný
výsledek nebo zastaralé podklady. Náhled sám nevytváří variantu a převzetí
návrhu nezveřejňuje výuku; publikace a nahrazení stálého rozvrhu jsou další
samostatné operace.

## Mapa implementace

| Cesta v API rozvrhu | Odpovědnost |
| --- | --- |
| `generation/router.py`, `schemas.py`, `service.py` | Kontrakt a životní cyklus běhu |
| `generation/process.py` | Samostatný proces výpočtu |
| `generation/solver.py` | Řízení hledání a ověřování kandidátů |
| `generation/construction.py` | Konstruktivní první rozmístění |
| `generation/model.py`, `objective.py`, `resource_slots.py` | Model a preferenční cíl CP-SAT |
| `generation/search.py`, `effort.py` | Řízení hledání a objemu práce |
| `analysis/router.py`, `schemas.py`, `service.py` | Analytické přehledy a metriky |
| `room_selection.py` | Společný výběr učeben podle typu a kapacity |

Reprodukovatelná měření a jejich limity popisuje
[benchmarking](benchmarking.md). Jedno úspěšné zadání neprokazuje výkon jiné
školy ani globální optimum.
