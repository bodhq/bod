# Projektové podklady

Školní materiály mají vlastní účel a sestavení. Nejsou součástí webové
dokumentace ani jejího vyhledávání.

- [Maturitní práce](thesis/README.md) obsahuje zdrojový text v LaTeXu a postup sestavení PDF.
- [Zadání v PDF](assignments/) jsou přílohy sestavené práce.
- [Plakát k obhajobě](poster.html) představuje bod na příkladu nedělního hledání rozvrhu.

## Jak připravit plakát

Otevři `docs/project/poster.html` z místní kopie repozitáře. Písmo a logo
se načítají z `apps/web/public`, ciferník a QR kód z `docs/project/assets`.
Při změně času v titulku uprav i polohu ručiček. V prohlížeči zvol tisk do PDF
na A4 na výšku, měřítko 100 %, bez okrajů, záhlaví a zápatí. Zapni tisk
pozadí. V náhledu musí být na jedné straně celý plakát včetně autorů
a QR kódu pro [web projektu](https://bodhq.cz/).
Pro promítání bez připojení ulož výsledek jako `dist/docs/bod-plakat.pdf`.
Sazba práce vytváří samostatný soubor `dist/docs/bod-dokumentace.pdf`.

## Ukázka souběžné úpravy

V oddělené škole použij dvě relace s oprávněním rozvrháře. Postup a vstupní
podmínky popisuje oddíl „Jak zopakovat souběžnou úpravu“ v práci. Před
nahráváním zaznamenej revizi aplikace a případné místní úpravy. Použij
fiktivní data a skryj účty, přihlašovací údaje a oznámení.

| Záběr | Co ukázat | Co vysvětlit |
| --- | --- | --- |
| Výchozí stav | V obou oknech vyber stejnou pracovní verzi a třídu 1.A. | Obě hodiny matematiky začínají v D206. |
| Dva návrhy | Připrav pondělí v D204 a úterý v D205. Oba náhledy nech otevřené. | Rozvrháři vycházejí ze stejné revize. |
| Souběh | Ulož pondělí a hned poté potvrď úterý v druhém okně. | Po první změně už druhý náhled vychází ze starých údajů. |
| Oprava | Obnov podklady, znovu zkontroluj úterý a potvrď. Načti rozvrh znovu. | Rozhoduje uložený stav obou dnů. |
| Vrácení | Vrať poslední změnu a znovu ukaž týden. | Pondělí zůstane v D204, úterý se vrátí do D206. |

Pokud se ukázku nepodaří otevřít, promítni z uložené práce tabulky
„Předání změny mezi klientem a serverem“ a „Učebny matematiky ve stejné
pracovní verzi rozvrhu“. Na prvním příkladu vysvětli rozdíl mezi náhledem
a zápisem. Na druhém ukaž změny obou dnů včetně posledního řádku po
vrácení úpravy. Uveď, že jde o výsledky dřívějšího
měření. Při jiném výsledku živé ukázky zaznamenej skutečný průběh.

## Veřejné návody

Veřejné příručky jsou v [docs/content](../content/), webová aplikace
v [apps/docs](../../apps/docs/). Její údržbu popisuje
[vývojová dokumentace](../content/development/documentation.md).
