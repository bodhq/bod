# Zbývající požadavky na API

9. 12. 2026. Pouze chybějící kontrakty podle současných zdrojů a OpenAPI.
Každý bod je samostatný celek; po dodání jej ze seznamu odstranit.
Analytická část rozvrhu včetně generátoru je společná. Ostatní API měnit
koordinovaně; neduplikovat kontrakty, které již existují.

## P0: Atomické nahrazení publikovaného rozvrhu

- [ ] Náhled náhrady: původní a nová varianta, dotčené období, revize,
  skutečně nahrazované hodiny a kolize s výukou mimo náhradu.
- [ ] Potvrzení s `command_id` a revizemi atomicky upraví platnost předlohy
  a zveřejní náhradu. Zachovat `timetable.publish`, audit a idempotenci.
- [ ] Zachovat identity a historii hodin, zápisů a docházky. Po potvrzení
  nesmí čtení vracet dvě platné předlohy pro tutéž výuku.

Dnes `publish-command` přijímá jen `PlanningCommand`; `publication.py`
správně odmítá `version_overlap`. Nevypínat kolize ani nevyžadovat ruční
smazání publikované předlohy. Příprava alternativy už funguje.

## P1: Samostatná suplovací role a vlastní výuka učitele

- [ ] Uživatel s `timetable.substitute` získá potřebný školní rozsah konkrétní
  výuky, učitelů a učeben bez `timetable.edit` a správy účtů. `actions.schedule`
  dnes celoškolský pohled odvozuje jen od `timetable.edit`.
- [ ] Oddělit čtení a správu datovaných nepřítomností pro suplování od tvorby
  stálého rozvrhu; `teacher_unavailability` dnes používá `timetable.edit`.
- [ ] Doplnit pojmenovanou projekci původní i náhradní vlastní výuky:
  předmět, skupina, původní/aktuální učitel a učebna, původní/aktuální časy,
  `scheduled_date`, `timetable_version_id` a stav změny. `OwnTeachingLesson`
  má hlavně ID; běžný `/schedule` původnímu učiteli nahrazenou hodinu vynechá.
- [ ] Stejné čitelné údaje před/po vracet u požadavků a jejich historie,
  aby suplující nemusel načítat administrační katalogy kvůli názvům.
- [ ] Pro vlastní požadavek na změnu místnosti dodat omezený výběr vhodných
  učeben bez `rooms.manage`. Existující `planning-resources` vyžaduje plánovací
  práva. Revize pro podání/stažení již existují, nový kontext kvůli nim netvořit.

## P1: Čtení stálého rozvrhu a skutečných obědů

- [ ] Čtecí projekce publikované stálé předlohy dostupná s oprávněním číst
  příslušný rozvrh: žák vlastní, rodič pověřené dítě, učitel vlastní výuku,
  pověřený uživatel jen přidělený rozsah. Bez `timetable.edit` či správy školy.
- [ ] Vrátit verzi, platnost, zvonění, pojmenované hodiny a jejich opakování
  v cyklu včetně podskupin. Oddělit od suplování a skutečných zápisů.
  Web z tohoto podkladu sestaví tisk; serverové PDF není nutné.
- [ ] Zpřístupnit vypočtené obědové intervaly pro plánovače i oprávněné
  čtenáře: skupina/třída, datum, místní začátek/konec, časové pásmo a zdrojové
  pravidlo. Rozlišit nalezenou pauzu, nesplněné pravidlo a vypnutý oběd.
  Výpočet sdílet s analytikou, neodvozovat ve frontendu z prázdné buňky.

`overview` dnes vyžaduje `timetable.edit`. `lunch.py` intervaly počítá interně,
ale neexistuje jejich veřejný čtecí výstup. Celých požadovaných 45 minut
musí být uvnitř obědového okna; přestávky uvnitř okna se počítají také.

## P1: Dokončení přechodu školního roku

Existující preview/confirm/state zachovat a rozšířit, nebudovat druhý proces.

- [ ] Explicitní postup / ukončení / vynechání zdrojové třídy. Ukončení celé
  absolventské třídy nesmí vyžadovat založení prázdného nástupce.
  `RolloverRequest.classes` dnes vyžaduje alespoň jeden cíl.
- [ ] Selektivní kopie úvazků včetně náhledu přenesených a vynechaných vazeb.
  Vynechání končící třídy nesmí plošně skončit `rollover_groups_incomplete`.
  Zachovat celistvost souběžných bloků nebo vrátit konkrétní konflikt.
- [ ] Autorizovaný stav návrhu musí obsahovat původní vstupy a rozsah kopie
  pro obnovení formuláře. `RolloverState` dnes vrací žáky/výsledek, ne požadavek.
- [ ] Náhled potřebných úprav dotací a učitelů pro další ročník; samotná kopie
  `teacher_id` a dotací není potvrzením správnosti nového plánu podle ŠVP.
- [ ] Přenos pravidel do nové pracovní varianty s přemapováním skupin,
  včetně oběda a vypnutých výjimek. Stávající rollover varianty a jejich
  `timetable_preferences` nekopíruje. Způsob vzniku varianty definovat výslovně.

## P1: Strukturované chyby bez lokalizovaných serverových vět

- [ ] Konkrétní stabilní `reason` a typované parametry pro doménové chyby
  a validaci polí. Obecný kód konfliktu sám nenahradí chybějící význam.
- [ ] Nálezy a doporučení vracet jako kódy a hodnoty, např. očekávaná/skutečná
  dotace, kapacita či délka. Nevyžadovat parsování `message`/`recommendation`.
- [ ] Textová pole odstraňovat po doplnění důvodů a koordinované migraci
  klienta a CS/EN překladů. Zachovat statusy, identity a ochranu citlivých dat.

Textové odpovědi stále vytvářejí core výjimky/domain služby i rozvrhové
kontroly. Tato změna se netýká uživatelských poznámek, logů ani komentářů;
serverové e-mailové šablony mají samostatný způsob lokalizace.

## P2: Osobní odběr rozvrhu přes ICS

- [ ] Vytvoření, seznam a odvolání vlastního odběru pro žáka, učitele nebo
  oprávněné dítě rodiče. Stabilní URL se samostatným odvolatelným tokenem;
  ukládat hash, ne heslo či přístupový token účtu, tajnou URL nelogovat.
- [ ] Při každém načtení ověřit účet a aktuální pověření. Jen publikovaná výuka
  a její změny; bez docházky, důvodů absence a interních poznámek.
- [ ] iCalendar: stabilní `UID`, aktualizace `SEQUENCE`, přesuny bez duplicit,
  doručení zrušení původní události a správné časové pásmo včetně změn času.
- [ ] Ohraničené posouvané období a podmíněné GET. Nevytvářet výuku zápisem
  při stahování. Stejný generátor použít pro soubor i odběr.

Dnes existuje pouze jednorázový export ve webu; serverové odběry chybí.

## P2: Požadavky na novou výuku a přidělení úvazků

- [ ] Plánovaná mimořádná hodina jako návrh nové výuky se stavem, rozhodnutím,
  kontrolou kolizí a publikací pověřenou osobou. Odlišit od dodatečného zápisu
  skutečné hodiny přes `/classbook/lessons` i od změny existujícího výskytu.
  Pravomoci mají být konfigurovatelné školou, ne odvozené od názvu role.
- [ ] Požadavky učitelů na přidělení výuky v dalším roce: platnost, stav,
  rozhodnutí a vazba na postupující kolektiv. Oddělit přání od schváleného
  úvazku; solver nesmí sám měnit pevný `teaching_assignments.teacher_id`.
