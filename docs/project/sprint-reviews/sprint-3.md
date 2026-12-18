# Sprint 3

**Termín review:** 18. 12. 2026

## Cíl a výsledek sprintu

- **Plánovaný cíl:** Navázat na [Sprint 2](sprint-2.md), zjednodušit tvorbu rozvrhu,
  omezit duplicity v aplikaci a usnadnit nasazování jednotlivých modulů.
- **Výsledek:** Na testovací škole jsme ověřili celý postup od přípravy podkladů
  přes ruční i automatické sestavení rozvrhu až po zveřejnění a následné suplování.
  Na školním serveru jsme zprovoznili všech deset modulů s ukázkovými daty.

## Eliáš Jan Procházka — frontend a UX

### Kolik a co udělal

**4 oblasti práce:**

- **Tvorba rozvrhu.** Propojení podkladů, ručního editoru a kontroly před zveřejněním.
  Rozvrhář může porovnat varianty a před uložením zkontrolovat dopad změny.
- **Automatické sestavení.** Úpravy generátoru OR-Tools CP-SAT, aby nejprve sestavil
  úplný rozvrh a potom zlepšoval splnění preferencí. Uživatel může sledovat průběh,
  výpočet zastavit a ověřený návrh převzít.
- **Společné rozhraní.** Sjednocení navigace, formulářů a mobilního ovládání.
  Napojení hodnocení, úkolů, zpráv, formulářů, kalendáře a rezervací na společného
  klienta API.
- **Nasazení a dokumentace.** Samostatně verzované balíčky modulů, automatické
  kontroly, návody podle rolí a interaktivní ukázka rozvrhu.

## Filip Nagy — backend a databáze

### Kolik a co udělal

**4 oblasti práce:**

- **Podklady rozvrhu.** Rozšíření API pro školní roky, skupiny napříč třídami,
  souběžnou výuku, kapacity a vybavení učeben.
- **Kontroly a zveřejnění.** Porovnání variant, vyhodnocení dopadů změn a ochrana
  zveřejněného rozvrhu před souběžným přepsáním.
- **Evidence školy.** Oddělení osoby od přihlašovacího účtu, příprava importu osob
  a kontrola rodinných vazeb a zařazení žáků do tříd.
- **Změny výuky a komunikace.** Schvalování požadavků učitelů, náhled dopadu přesunu
  události, kontrola příjemců zpráv a rozlišení citace od odpovědi ve vlákně.

## Týmové review

### Práce v týmu a úsilí

- Společně jsme ověřili, že při opakovaném generování zůstane zamčená hodina na místě
  a že jednorázová změna výuky navržená učitelem se projeví až po schválení.
- Zkontrolovali jsme rozvrh žáka, rodiče i učitele, tisk stálého rozvrhu, export do CSV
  a odběr kalendáře. Mobilní zobrazení jsme prošli i při šířce 320 px a zvětšení textu na 200 %.

### Dlouhodobý výhled

- **Eliáš Jan Procházka** ověří, zda rozvrhářka zvládne sestavit rozvrh bez nápovědy
  ([#28][28]), a změří výkon generátoru na škole s přibližně 40 třídami,
  dělenou výukou a více týdenními cykly ([#29][29]).
- **Filip Nagy** ověří shodu náhledu s uloženou změnou při souběžných úpravách učeben
  ([#30][30]) a import osob a rodinných vazeb bez duplicit ([#31][31]).
- **Společně** ověříme návaznosti mezi moduly při běžné práci učitelů, žáků a rodičů.
- Začneme psát dokumentaci k maturitní práci. Průběžně v ní budeme uvádět,
  které nástroje umělé inteligence (AI) jsme použili, při jakých úkolech
  a jak jsme ověřili jejich výstupy.

### Společné poznámky a rizika

- Generátor v jednom zkušebním běhu rozvrhl **132 ze 132 hodin přibližně za 154 sekund**.
  Výsledek dokládá splnění povinných podmínek v tomto zadání. Optimální řešení ani
  výkon na celé škole zatím doložené nemáme.
- Při přípravě review prošlo 263 testů webu a 25 vybraných testů s PostgreSQL.
  Poslední uvedené měření pokrytí API dosáhlo 58,16 %. Pro pilotní verze 0.2.x je
  dočasný limit 50 %. Doplnění testů a návrat k cíli 80 % řeší [#26][26].
- Ukázka běží na školním serveru. Novou verzi jsme zatím veřejně nevydali.

[26]: https://gitlab.spseplzen.cz/studentske-projekty/projekty-2026-2027/mtp1/navrh-a-implementace-modularniho-skolniho-informacniho-systemu/-/issues/26
[28]: https://gitlab.spseplzen.cz/studentske-projekty/projekty-2026-2027/mtp1/navrh-a-implementace-modularniho-skolniho-informacniho-systemu/-/issues/28
[29]: https://gitlab.spseplzen.cz/studentske-projekty/projekty-2026-2027/mtp1/navrh-a-implementace-modularniho-skolniho-informacniho-systemu/-/issues/29
[30]: https://gitlab.spseplzen.cz/studentske-projekty/projekty-2026-2027/mtp1/navrh-a-implementace-modularniho-skolniho-informacniho-systemu/-/issues/30
[31]: https://gitlab.spseplzen.cz/studentske-projekty/projekty-2026-2027/mtp1/navrh-a-implementace-modularniho-skolniho-informacniho-systemu/-/issues/31
