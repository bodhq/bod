---
title: HTTP API
description: Kde najít skutečné endpointy a jak držet frontendové kontrakty v souladu s API.
---

Autoritativním popisem HTTP rozhraní je
[OpenAPI schéma](../../../apps/api/schema/openapi.json). Frontend z něj generuje
balíček `@bod/api-client`; generované soubory se ručně neupravují.

## Prohlížení endpointů

V lokálním vývojovém prostředí lze otevřít interaktivní dokumentaci FastAPI
na [localhost:8000/docs](http://localhost:8000/docs). Vyžaduje spuštěné API.
Adresa platí pro místní vývoj; veřejnou cestu v produkci určuje nasazení a proxy.

U konkrétní školní instalace jsou aktivní jen endpointy nainstalovaných agend.
Zdrojové OpenAPI schéma pro vývoj může obsahovat více agend než daná škola používá.

## Změna kontraktu

```sh
pnpm gen:api
```

Tento příkaz exportuje schéma z API a vytvoří klienta. Při pouhém použití
již zkontrolovaného schématu stačí:

```sh
pnpm gen:client
```

V aplikaci používejte společný klient a adaptéry vlastníka agendy. Odpovědi API
nepatří do sdílených vizuálních primitiv.

## Přílohy

Požadavek `POST /api/v1/media/uploads` posílá přímo bajty souboru.
Zadejte typ obsahu v `Content-Type`, identifikátor operace v `X-Command-Id`
a název souboru v `X-Filename` zakódovaný pomocí `encodeURIComponent`.
API kontroluje soulad přípony, typu a obsahu před uložením.

Zdroj podporovaných typů je v [definici formátů](../../../packages/core-api/bod_core/media/formats.py).
Schéma těla požadavku pro každý typ uvádí přípony v `x-extensions`, limit
v `x-maxSizeBytes`, způsob náhledu v `x-preview` a příznak zdrojového souboru
v `x-source`. Příkaz `pnpm gen:api` obnoví i seznam pro výběr souborů ve webu.
Příponu porovnávejte bez ohledu na velikost písmen. Typ pro nahrání vyberte
ze schématu podle přípony. Pro přehrávání použijte typ vrácený API.
Například video s příponou `.MP4` může obsahovat kontejner QuickTime.
API kontroluje strukturu a stopy, vrátí `video/quicktime` a zachová původní název.

Zdrojové soubory včetně Pythonu, HTML, JavaScriptu a SQL přijímáme v UTF-8.
Náhled zobrazí nejvýše 8 000 znaků jako prostý text. Kód nikdy nevkládejte
do DOM jako HTML ani ho nespouštějte. Kontrola formátu neověřuje syntaxi
jednotlivých jazyků. Originál lze stáhnout jako přílohu.

Statické SVG musí mít kořen `svg` ve jmenném prostoru SVG. API odmítne
mimo jiné DTD, skripty, obsluhy událostí, `foreignObject` a odkazy `href`
mimo dokument. Náhled po nahrání načtěte přes `<img>` z `inline_url`.
API vyžaduje `Sec-Fetch-Dest: image` a omezí načítání zdrojů pomocí CSP.
Při nedostupném náhledu zůstává samostatná možnost stažení.

Náhled ZIPu vrací v `entries` názvy a velikosti prvních 100 souborů.
Příznak `truncated` oznamuje delší seznam. Přehrávač zvuku a videa
používá autorizovanou adresu `inline_url`, která podporuje požadavky `Range`.

## Přístupy a chyby

Přihlášení nestačí k povolení libovolné operace. API ověřuje roli, oprávnění
a příslušný školní kontext. Stejná pravidla musí respektovat vlastní agenda.

Chyby mají strukturovaný kód a vysvětlení. Společný klient překládá známé obecné
chyby, konkrétní doménové vysvětlení zachovává. Nové doménové kontrakty
dokumentujte u jejich vlastníka společně s příklady.


## Oprávnění pro suplování

`GET /api/v1/timetable/schedule` poskytuje držiteli `timetable.substitute`
školní pohled na zveřejněnou a historickou výuku. Ostatní čtenáři nadále
vidí pouze výuku svého oprávněného kontextu. Oprávnění k suplování samo
neumožňuje upravovat pracovní varianty ani evidenci nepřítomností učitelů.

`POST /api/v1/timetable/substitution-recommendations` vrací u kandidáta také
`candidate_name`: zobrazované jméno vyučujícího nebo kód učebny. Frontend tak
pro zobrazení náhrady nepotřebuje přístup do administračního seznamu uživatelů.
Nabídka náhrad je návrh; před uložením následuje nový náhled a příkaz s revizí.

Náhled datované změny vrací `checked_dates` a `issue_changes` s oddělenými
`introduced`, `existing` a `resolved` nálezy. Kontroluje celé dotčené dny
včetně původního a nového termínu a návazné výuky účastníků. Kontroly společných
bloků zahrnují i jejich přesunuté partnery. Nové nálezy se porovnávají před
sloučením opakovaných výskytů, takže se neztratí konkrétní datum změny.

`issues` zachovává společný seznam nových nálezů a přetrvávajících nálezů
měněných hodin. `can_apply` zůstává autoritativní: nová chyba nebo přetrvávající
chyba měněné výuky brání uložení. Nezměněná chyba jiné hodiny nebrání postupnému
vyřešení více absencí. Server při příkazu výsledek znovu spočítá; frontend
nesmí odvodit povolení k zápisu jen z prázdné sekce nových nálezů.


## Analýza rozvrhu

`GET /api/v1/timetable/timetable-versions/{version_id}/analysis` vrací metriky
ve zvoleném období a rozsahu. `metric_group=summary` nabízí souhrn, `metric_code`
vybírá konkrétní ukazatel a `metric_entity_type` rozlišuje učitele a žáky.
`minimum_value` omezuje výsledky podle hodnoty; `metric_sort=value_desc` řadí
od nejvyšších hodnot. Filtry a řazení se provádějí před stránkováním;
`total_metrics` označuje počet vyhovujících výsledků. Nálezy mají vlastní
stránkování a metrické filtry je neomezují.

Denní ukazatele používají školní časové pásmo a celý den vybrané osoby,
včetně výuky v dalších skupinách. `day_span` měří minuty mezi začátkem první
a koncem poslední hodiny, `teaching_minutes` sjednocuje překrývající se výuku.
`gaps` a `gap_minutes` počítají volné vyučovací sloty uvnitř dne, mimo oběd
ověřený zapnutým pravidlem. Běžné přestávky se nezapočítávají.
Pohled na učebnu neposuzuje částečný rozvrh jejích učitelů jako jejich celý den.

Souhrnné počty dnů s okny se sčítají přes osoby a data, nikoli přes unikátní
kalendářní dny školy. `complete` označuje úplnost celé analýzy; `status` každé
metriky její vlastní podklady. Neznámá délka přesunu proto sama nezneplatní
ověřený začátek nebo konec výuky. Číselná hodnota není potvrzením absence kolizí.

## Prostor pro oběd

`GET /api/v1/timetable/timetable-versions/{version_id}/lunch-breaks` vyžaduje
`timetable.edit`. Přijímá `date_from` včetně a `date_to` bez koncového dne,
nejvýše 14 dnů. Volitelný `group_id` nebo `teacher_id` omezí pohled; současné
zadání obou filtrů je neplatné. Skupina se posuzuje přes skutečné členství,
pauza třídy zahrnuje i další podskupiny jejích žáků.

Odpověď obsahuje revizi podkladů, časové pásmo a konkrétní intervaly podle
stejného výpočtu jako kontroly a generátor. `available` označuje nalezené volno,
`missing` chybějící interval a `unverified` chybějící složení třídy.
Vypnutá pravidla a dny bez příslušné výuky nevytvářejí předpokládanou pauzu.
Neplatná pravidla zůstávají v `issues`. Intervaly zohledňují datované změny
a kalendář vybraného týdne; nejde o rezervaci jídla ani potvrzení bezchybnosti
celého rozvrhu. Samotné oprávnění `timetable.read` přístup k tomuto endpointu
nepovoluje.

## Náhled změny rozvrhu

`POST /api/v1/timetable/timetable-versions/{version_id}/change-previews`
přijímá volitelné `include_metrics` s výchozí hodnotou `true`. Při `false`
provádí stejné kontroly a vrací dopad na výuku, dotčené osoby, skóre a
`can_apply`, ale nepočítá detailní analytické porovnání. `metric_differences`
je pak `null`, nikoli prázdný seznam: rozdíly nebyly vypočtené. Při výchozím
`true` zůstává výsledkem seznam vypočtených rozdílů v dosavadním pořadí.

Ruční editor používá lehký náhled, protože detailní metriky nezobrazuje.
Převzetí změny stále vyžaduje samostatné potvrzení a nové ověření revize
a povinných podmínek. Volba neomezuje kontroly kolizí, oběda ani souběžné výuky.

## Preferované konce podle dne

Preference `avoid_late_ends` používá společný `latest_end` a volitelnou mapu
`latest_end_by_day`. Klíče jsou ISO dny 1 až 7; hodnotou je místní čas nebo
`null`. Chybějící den přebírá společný čas, `null` vypíná časovou preferenci
jen pro daný den. Pravidlo zůstává měkkou preferencí a zachovává rozsah
žáci, učitelé nebo obě skupiny. Stávající pravidla bez mapy se nemění.

Generátor a následné kontroly používají shodný denní limit. Souhrn neslučuje
nálezy s rozdílným `preferred_end`, i když se týkají stejné pravidelné hodiny.

`penalty_mode` volí `days` nebo `quarter_hours`. První možnost počítá pozdní
osobodny; druhá účtuje každých započatých 15 minut překročení. Volitelná mapa
`day_weights` násobí tento dopad podle ISO dne hodnotou 1 až 10. Chybějící den
má násobek 1. Vypnutá časová preference zůstává vypnutá i s nastaveným násobkem.
Například 20 minut překročení v běžném dni znamená dvě jednotky; 80 minut
v pátek s důležitostí 3 znamená osmnáct jednotek před použitím váhy pravidla.

U `minimize_gaps` násobí `student_weight` (1 až 1000) pouze dopad oken žáků.
Učitelé nadále používají základní váhu pravidla. Skutečný počet volných hodin
zůstává v `gap_count`; `violation_units` slouží váženému hodnocení.

Starší pravidla bez těchto parametrů zachovávají počítání dnů a násobky 1.
Doporučený profil `school-defaults-2` používá váhu konců 5, započaté čtvrthodiny,
páteční hranici 14:00 s důležitostí 3 a vyšší přednost souvislého dne žáků
(`student_weight=200`). Ostatní uložené preference se automaticky nepřepisují.
Generátor, úvodní konstrukce a ruční kontroly používají shodný výpočet.
Analýza jej identifikuje jako `timetable-analysis-7`. Při změně vah nebo režimu
porovnávej konkrétní časy a okna; penalizace různých profilů nejsou přímo srovnatelné.

## Dopad generovaného návrhu na osoby

`GenerationPreview.before_quality` a `after_quality` obsahují vedle penalizací
souhrny `gaps` a `late_ends`: počty jedinečných `teachers` a `students`
se skutečným nálezem za celé posuzované období. Opakování nálezu v různých
termínech ani více nálezů téže osoby tento počet nezvyšuje. Okna znamenají
překročení nastaveného limitu; pozdní konec překročení preferovaného času.
Starší odpověď může mít souhrn `null`, což neznamená nulový počet osob.

Počty před změnou a po ní porovnávej pouze při úplných dotacích obou variant
(`remaining_periods` je všude nula). Neúplný rozvrh nemá méně problémů jen proto,
že v něm chybí hodiny. Souhrny nevypovídají o ověření povinných podmínek;
neznámé časy přesunů a další výhrady zůstávají samostatně v `issues`.

## Průběh zlepšování rozvrhu

Uložený `GenerationResult` obsahuje `progress_tracking_started_at`,
`last_improvement_at` a `improvement_count`. Záznam sleduje skutečné zlepšení
úplnosti, přidělení učeben a penalizace, ve stejném pořadí jako výběr návrhu.
Kandidát se stejnou kvalitou čas posledního zlepšení neposouvá. Restart nad
uloženým návrhem historii zachovává; u starších výsledků bez historie je
začátek sledování znám až od prvního nově pozorovaného kandidáta.

Tyto údaje jsou součástí výsledku v existujícím JSON úložišti, nevyžadují
nové databázové sloupce. Počet větví není procento dokončení. Penalizace je
vážený součet za celý rozsah běhu; příspěvky `score_breakdown` je vhodné
seskupit podle kódu preference. Jejich velikost neudává počet tvrdých kolizí.

## Průběh generování

`GenerationRunRead.search_progress` obsahuje poslední serverovou fázi,
`changed_at` a číslo optimalizačního cyklu. Kódy fází jsou `preparing`,
`modeling`, `feasibility`, `seeding`, `local_search`, `global_search` a
`validating`. Texty překládá web. Stav je uložený v samostatném nullable JSONB
sloupci `timetable_runs.search_progress`; vlastněná migrace modulu jej přidává
bez změny starších výsledků. Restart fázi vymaže, dokud nezačne nový pokus.
Heartbeat nezapisuje celý výsledek kvůli pouhé změně fáze.

`GenerationResult.quality_history` obsahuje nejvýše 256 ověřených bodů:
`recorded_at`, `attempt`, `complete`, `placed_periods`, `required_periods`,
`missing_rooms` a `soft_penalty`. První bod pokusu se zaznamená i při zachování
stejného výchozího návrhu; další body vznikají při skutečném zlepšení.
Při překročení limitu se průběh zjednoduší výběrem bodů, první a poslední
zůstávají zachované. Nejde o úplný log všech kandidátů. Počet skutečných
zlepšení je samostatný údaj. Starší výsledky mají prázdnou historii.
Časová osa zaznamenává skutečné okamžiky ověření, nikoli procento dokončení.

## Dokončení optimalizace

Platný úplný vstupní rozvrh se zachová jako nejlepší známý kandidát i pro
`mode=full`; tento režim dál umožňuje přeskládat všechny odemčené hodiny.
Nejde o zamčení původních časů. Počáteční kandidát i nová řešení používají
stejnou doménovou kontrolu a úplné skóre varianty. Stav „všechny hodiny
rozmístěné“ proto může označovat převzatý výchozí návrh, což web výslovně
vysvětluje. Neúplné nebo neplatné vstupy se za hotový návrh nepovažují.

Generátor odděluje nalezení úplného návrhu od dalšího zlepšování. První fázi
neomezuje rozpočet optimalizačních kol. Po uložení úplného návrhu používá
jedno portfolio CP-SAT s jeho interním LNS a sdílením mezí. Hledání se pravidelně
nerestartuje a nezahazuje naučené klauzule. Bez výslovného časového limitu má
deterministický objem práce podle velikosti zadání. Při zadaném časovém limitu
použije zbývající čas požadavku. Uzlový limit a zrušení běhu nadále platí.

Pokrytí učeben je samostatný cíl první fáze, měřený po jednotlivých hodinách
včetně částí bloku. Dosažené pokrytí se před optimalizací preferencí zafixuje;
preference proto nemohou vykoupit ztrátu učebny. Pravidelná výuka využívá
týdenní omezení i při rezervacích; příslušné datované překážky se přidávají zvlášť.

Každé ověřené zlepšení se uloží bez procentního prahu. Po vyčerpání pracovního
rozpočtu vrací běh stav
`succeeded` s `termination_reason=improvement_budget`. Nejde o důkaz optima
ani o neproveditelné zadání. Nepřevzatý výsledek lze znovu zařadit přes
existující restart; pokračování zachovává návrh a historii, mění seed hledání
a dostává větší prostor. Změněné podklady vyžadují nový běh.

`result.search_statistics` obsahuje nejlepší ověřený nativní cíl, prokázanou
dolní mez, relativní rozdíl `(objective - best_bound) / max(1, abs(objective))`
a `optimality_proven` pro tento vyhledávací model. Jde o technické hodnoty,
nikoli procento dokončení nebo důkaz optimálnosti všech doménových kontrol.
Globální `result.optimality_proven` se tím automaticky nemění. Starší výsledky
mají `search_statistics=null`. Meze se mohou aktualizovat bez nového rozmístění.
Aktualizace samotných mezí nemění `result_revision`, takže nezneplatní už
prohlédnutý náhled. `calculation_version` identifikuje výpočet skóre; historie
zlepšování se po změně této verze začne znovu, aby nesrovnávala odlišné jednotky.

Při neúplné počáteční konstrukci dostanou přednost úvazky, které se nepodařilo
umístit. Následuje omezená oprava CP-SAT se sousedními úvazky a volnou volbou
učeben. Zbytek rozmístění zůstává při této opravě pevný. Neúspěch místní opravy
není důkaz neřešitelnosti zadání; následné úplné hledání zůstává dostupné.
Zrušení a limit požadavku se kontrolují také při opravě a doménovém ověřování.

Oběd vybírá model, konstrukční heuristika i kontrola stejným pravidlem:
první přípustná pauza mezi hodinami, jinak první přípustná pauza v celém
nastaveném okně. Pauza musí celá ležet v tomto okně. Samotný překryv okna
jídelny neopravňuje odečíst volnou hodinu z oken žáka nebo učitele.

Mezilehlí kandidáti se při rychlém sledu slučují. Nová rozmístění se publikují
výhradně po plné doménové kontrole; poslední čekající kandidát se při běžném
dokončení ještě prověří. Beze změny modelu a všech rozhodnutí o hodinách
lze znovu použít poslední ověření. Změna pomocných proměnných sama nevytváří
nový uživatelský návrh ani nový zápis výsledku. Kontrolní proces načítá pouze
stav a vlastnictví běhu; nezpracovává celý snímek školy při každém heartbeat a výsledek zapisuje jen
při přijetí nového ověřeného kandidáta.
