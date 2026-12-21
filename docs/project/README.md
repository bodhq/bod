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

## Veřejné návody

Veřejné příručky jsou v [docs/content](../content/), webová aplikace
v [apps/docs](../../apps/docs/). Její údržbu popisuje
[vývojová dokumentace](../content/development/documentation.md).
