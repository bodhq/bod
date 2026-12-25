---
title: Jak psát dokumentaci
description: Jeden zdroj obsahu pro dokumentační web, GitHub a orientaci v kódu.
---

Dokumentační aplikace v `apps/docs` používá Starlight a načítá články
z `docs/content`. Následující postup popisuje přidání článku a jeho sestavení.

## Lokální spuštění

Po instalaci závislostí stačí:

```sh
pnpm --filter @bod/docs dev
```

Web je dostupný na [localhost:4321](http://localhost:4321).
Vyhledávání potřebuje produkční index; pro jeho ověření sestavte web a spusťte náhled:

```sh
pnpm --filter @bod/docs build
pnpm --filter @bod/docs preview
```

Statické soubory vzniknou v `apps/docs/dist`. Proměnná `DOCS_SITE` nastavuje
základní URL pro kanonické odkazy a sitemapu. Bez ní se použije místní adresa
`http://localhost:4321`.

## Nový článek

Přidejte Markdown nebo MDX do příslušné složky pod `docs/content` s metadaty:

```yaml
---
title: Jednoznačný název
description: Komu článek pomůže a s čím.
---
```

Hlavní nadpis na webu vytvoří šablona. Existující články mohou ponechat H1
pro čtení na GitHubu. Web ho při sestavení odstraní. Používejte relativní
cesty, aby odkazy fungovaly i při čtení v repozitáři. Web je převede na
stránky příručky nebo na soubory na GitHubu podle
[revize použité při sestavení](releases.md#revize-zdrojových-souborů).

Návody pro běžnou práci patří do `guides`, správa instalace do `operations`
a technické popisy do `development`. Postupy dostupné pouze ve vývojovém
sestavení patří do `preview`. Při vydání je přesuňte k příslušné agendě,
ověřte tabulku dostupnosti a aktualizujte navigaci v `apps/docs/src/navigation.ts`.

Pište podle potřeby čtenáře: průvodce prvním postupem, návod ke konkrétnímu
úkolu, přesná reference nebo vysvětlení principů. Nevydávejte plánovanou funkci
za dokončené chování.

## Jak napsat návod pro školu

1. Název i mezititulky formulujte jako otázky člověka, který chce něco zařídit.
   V nabídce použijte krátké sloveso, například **Omluvit absenci**.
2. Na začátku uveďte, kam má čtenář v aplikaci přejít. Pokud záleží
   na oprávnění nebo výběru dítěte, upozorněte na to před prvním krokem.
3. Používejte vykání a krátké číslované kroky. Názvy ovládacích prvků
   ověřte ve vydané české verzi a zvýrazněte je tučně.
4. Vysvětlete, kde je vidět výsledek a co případně ještě musí udělat
   někdo jiný. Na závěr pomozte s nejčastějším problémem.

Jeden návod řeší jednu úlohu. Například podání omluvenky a rozhodnutí
učitele patří na samostatné stránky. Názvy oprávnění v kódu, příkazy
serveru a rozhraní API patří do technické dokumentace.

## Popis souboru a rozhraní

Úvodní komentář nebo Python docstring stručně vysvětlí odpovědnost souboru,
pokud není z názvu jasná. U veřejného rozhraní popište vstupy, výstupy,
vedlejší účinky a důležitá omezení. Kód používá anglické identifikátory;
vysvětlující komentáře píšeme česky, malými písmeny a bez diakritiky.

```python
"""provozni operace jedne skolni instalace.

spravuje sluzby a vyber agend; jejich skolni zaznamy nemaze.
"""
```

Samostatný článek vysvětluje spolupráci souborů, například celý průchod
aktualizací. [Mapa kódu](code-map.md) spojuje popis odpovědností se zdrojáky.

## Vzhled a ověření

Dokumentace používá Starlight a jeho navigační a obsahové komponenty.
Brandové hodnoty a písmo přebírá z existujících zdrojů bodu.
Nepřidávejte druhou produktovou paletu ani vlastní kopie běžných ovládacích prvků.

Před změnou zkontrolujte sestavení, odkazy, úzké zobrazení, světlý/tmavý režim
a ovládání klávesnicí.

```sh
pnpm --filter @bod/docs check
```
