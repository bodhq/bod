# Sprint 3

**Stav při review:** 11. 12. 2026

**Předchozí review:** [Sprint 2](sprint-2.md), ukončený 13. 11. 2026

## Cíl a výsledek sprintu

Navázat na tři priority minulého review: zjednodušit práci s rozvrhem,
snížit duplicity v aplikaci a zpevnit nasazování.

Výsledkem je propojený postup od podkladů přes ruční nebo automatické
sestavení až po zveřejnění a následné suplování. Generátor používá
OR-Tools CP-SAT, výpočet běží mimo HTTP požadavek a ověřený výsledek se
přebírá samostatně. Praktická použitelnost byla ověřena na testovací škole;
výkon na celé velké škole zatím doložený není.

## Porovnání se Sprintem 2

| Oblast | Sprint 2 | Stav při tomto review |
|---|---|---|
| Tvorba rozvrhu | Plány, úvazky, varianty, kolize a publikace. | Navazující kroky Podklady, Sestavení rozvrhu a Kontrola a zveřejnění. Ruční umisťování, náhled dopadu změn, historie a porovnání variant. |
| Automatické sestavení | Minulé review generátor jako dokončený výstup neuvádělo. | Generování, doplnění a zlepšování rozvrhu, průběh výpočtu, zastavení a samostatné převzetí výsledku. Zamčené hodiny zůstávají zachované. |
| Podmínky výuky | Základní kontroly kolizí a nedostupnosti. | Skupiny napříč třídami, souběžné bloky, typy a kapacity učeben, přesuny, obědy a upravitelná pravidla. Oddělení povinných podmínek od preferencí. |
| Trvalé a dočasné změny | Minulé review jejich pracovní postup nerozlišovalo. | Stálý rozvrh se připravuje ve variantách. Jednotlivé termíny se mění v Suplování. Návrh učitele čeká na rozhodnutí oprávněného správce. |
| Zveřejnění | Zveřejnění varianty. | Náhled kontrol, ochrana proti souběžnému přepsání a nahrazení platného rozvrhu s návazností historie výuky. |
| Osobní rozvrh | Základní zobrazení školních agend. | Pohled žáka, rodiče a učitele, dělená výuka, detaily hodin, tisk stálého rozvrhu, CSV a kalendářové odběry. |
| Společné rozhraní | Základní vizuální identita a responzivní komponenty. | Sjednocené ovládací prvky, navigace, dialogy, formuláře, načítání a lokalizace. Změny mají společná vizuální pravidla. |
| Provoz a modularita | Příprava nasazení, aktualizací, záloh a obnovy. | Samostatné verzované balíky agend, správa jejich životního cyklu a dokumentovaný instalační postup. Sdílené závislosti dodává jádro. |

## Eliáš Jan Procházka — frontend, UX a společná analytická část

- Zjednodušení přípravy rozvrhu a propojení existujících API do pracovního postupu.
- Ruční editor, ovládání generátoru, přehled výsledku a náhled změn před uložením.
- Rozvoj analytického jádra a optimalizace sestavování: úplný kandidát před
  dalším zlepšováním, průběžné ukládání a oddělení přípustnosti od preferenčního skóre.
- Sjednocení společných komponent, přístupnosti, lokalizace a mobilního ovládání.
- Modularita instalace, provozní nástroje, automatizace kontrol a webová dokumentace.

## Filip Nagy — backend a databáze

- Rozšíření kontraktů plánování, školních skupin, učeben a práce se školním rokem.
- API pro změny výuky, schvalování požadavků, přístupy a související školní postupy.
- Analytické kontrakty pro kontroly, porovnávání variant a dopady změn.
- Rozšíření API dalších agend; jejich dostupnost v API sama o sobě neznamená
  dokončené uživatelské rozhraní.

## Týmové review

### Co bylo ověřeno

- V oddělené kopii školy generátor dokončil **132 ze 132 hodin přibližně za
  154 sekund**. Jde o výsledek jednoho scénáře, nikoli výkonnostní záruku.
- Převzetí výsledku, opakované generování, zachování zamčené hodiny,
  ruční změna učebny, kopie a nahrazení zveřejněného rozvrhu.
- Žádost učitele sama výuku nezměnila; změna se projevila až po schválení.
  Kontrola odmítla samostatnou změnu porušující společný blok.
- Pohledy žáka, rodiče a učitele, tisk do PDF, CSV, vytvoření a zrušení
  kalendářového odběru.
- Rozvrhové obrazovky na desktopu a při šířce 320 px včetně 200% zvětšení textu.
- Celá funkční sada bez kontroly pokrytí: 635 API testů, 27 PostgreSQL/Redis
  testů a 263 frontendových testů. Generátor má také samostatný regresní test
  výpočtu, převzetí a publikace.

### Co zbývá a proč

- Celkové měřené pokrytí API je 58,16 %, pod cílovými 80 %. Pro pilotní
  řadu 0.2.x je dočasně povolen práh 50 % při zachování povinných testů
  a měření. Doplnění regresních testů a návrat k 80 % zůstávají otevřené
  v úkolu #26; výjimka neznamená úplné ověření produkční připravenosti.
- Dokončit vynucení požadavků na vybavení v generátoru a zobrazování všech
  kapacitních konfliktů už v náhledu hromadného zařazení žáků.
- Ověřit více reálných zadání včetně celé školy přibližně se 40 třídami,
  složitých dělení, odborných učeben a různých týdenních cyklů.
- Nechat rozvrhářku projít celý postup bez vedení autora a zaznamenat místa,
  kde neví, jak pokračovat. Technický průchod nenahrazuje uživatelské ověření.
- Rozlišovat přípustný výsledek, splnění preferencí a prokázané optimum.
  Dokončený výpočet ani nízká penalizace samy nezaručují nejlepší možný rozvrh.
- Pokračovat v napojování zbývajících API do dalších agend. Rozvrhový modul
  není totéž co plnohodnotná náhrada všech funkcí Bakalářů.

### Změna oproti minulému výhledu

Minulé review požadovalo hlavně rozvíjet a zjednodušovat tvorbu rozvrhu.
Nyní máme ověřený celý hlavní postup včetně generování. Další prioritou
je doložit jeho použitelnost a výkon na reálné škole, zachovat funkční
regresní kontroly a dokončovat související agendy podle potřeb uživatelů.
