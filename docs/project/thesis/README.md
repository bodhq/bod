# Maturitní dokumentace

Práce má jeden společný dokument. Autoři píšou vlastní kapitoly do
oddělených souborů; LaTeX je při sestavení spojí do jednoho PDF.

| Soubor | Obsah | Autor |
| --- | --- | --- |
| `main.tex` | Společná metadata a spuštění dokumentu | Oba |
| `document.tex` | Úvodní listy, společné kapitoly, závěr a přílohy | Oba |
| `prochazkaelias23.tex` | Frontend a uživatelské rozhraní | Eliáš Jan Procházka |
| `nagyfilip23.tex` | Backend a databáze | Filip Nagy |
| `DMP_a_RP_sablona.bib` | Společný seznam citovaných zdrojů | Oba |

Hlavní dokument vkládá kapitoly takto:

```tex
\input{prochazkaelias23}
\input{nagyfilip23}
```

Kapitoly obsahují běžný text, `\chapter`, `\section` a citace. Nemají
vlastní `\documentclass` ani `\begin{document}`. Číslování, obsah,
křížové odkazy a bibliografie se vytvoří společně. Pro větší kapitolu
lze stejným způsobem přidat další soubory.

## Sestavení

### Místní TeX Live

Z kořene repozitáře spusť následující příkaz. Potřebuješ TeX Live
s českými jazykovými balíčky, latexmk a Biber.

```sh
scripts/latex
```

Pokud univerzální Biber na macOS nedokáže vybrat architekturu procesoru,
skript použije `lipo` a dočasnou kopii Biberu pro aktuální architekturu.
Po sestavení ji odstraní. Systémová instalace se nezmění.

### Docker a CI

GitHub Actions i GitLab CI používají stejný postup v kontejneru.
Potřebuješ Docker s podporou `linux/amd64`, na Apple Silicon také emulaci.
Při prvním spuštění Docker stáhne obraz s TeX Live.

```sh
python3 -m scripts.workspace thesis
```

Oba postupy zapisují do `dist/docs/bod-dokumentace.pdf`. Počkej na úspěšné
dokončení příkazu. PDF může vzniknout už před zpracováním citací a obsahu.
V dokumentu zkontroluj obě zadání, obě autorské kapitoly i seznam zdrojů.
CI ukládá PDF jako artefakt. PDF a pomocné soubory se necommitují.

## Šablona a obsah

Základ tvoří školní balíček `DMP_a_RP_sablona` z 31. 8. 2026. Školní sazba
a logo zůstávají zachované; styl má pouze doplněný nastavitelný popisek
autorů. Vstupní soubor ho mění na „Autoři práce“. Dokument zahrnuje obě zadání z `../assignments`
a místo pro podpisy obou autorů.

Anotace a osnovy jsou pracovní verze. Autorské části jsou označené přímo
v textu; společná analýza a návrh jsou oddělené od vlastní implementace.
Datum na titulní straně je datum sestavení.

Zdroje přidávej do `.bib` a cituj pomocí `\cite{klíč}`. Klíče křížových
odkazů pojmenovávej například `fe:...` a `be:...`, aby se nesrážely.
Před odevzdáním uprav anotaci a prohlášení podle skutečné práce a potvrď
formální náležitosti s vedoucím.
