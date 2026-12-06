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
pro čtení na GitHubu; web ho při sestavení odstraní. Relativní odkazy mezi
články se převedou na stránky a odkazy do kódu na konkrétní vydání na GitHubu.

Pište podle potřeby čtenáře: průvodce prvním postupem, návod ke konkrétnímu
úkolu, přesná reference nebo vysvětlení principů. Nevydávejte plánovanou funkci
za dokončené chování.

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
