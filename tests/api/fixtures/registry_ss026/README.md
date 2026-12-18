# Reprodukovatelné podklady SS.026

`input.json` obsahuje výhradně syntetická data. `expected.xml` je přesný výstup
serializace pro 30. 9. 2026 10:00 UTC, v kódování Windows-1250. Identifikátory,
instituce, kontakty a potvrzení ve funkčních testech nepředstavují reálnou školu
ani skutečné odborné schválení. Žádný test neposílá data na portál MŠMT.

`official_sequences.json` přepisuje vybrané buňky veřejného oficiálního
[sešitu příkladů posloupnosti vět](https://msmt.gov.cz/media/wp-content/uploads/2025/08/Priklady_posloupnosti_vet-1.xlsx),
list `SŠ_KON_VOŠ`. Soubor obsahuje SHA-256 zdroje, názvy příkladů a původní čísla
řádků. Datum je normalizované na ISO, číselná hodnota na řetězec. Příklad 2,
varianta 2, řádky 19–21, zachycuje postup do vyššího ročníku. Příklad 9,
řádky 88–91, zachycuje neúspěšnou maturitu a pozdější úspěšný opravný termín.
Chybějící údaje doplňuje test synteticky; zdrojový sešit není úplným XML vzorkem.
Tyto testy proto nejsou důkazem přijetí exportu oficiálním validátorem.

Zdrojový SHA-256 sešitu je
`a30461ef18ffff852e5b33521ced499f4e2a5ce66582fb3def1d36d184036e3a`.

Primární specifikace:

- [Struktura SS.026](https://msmt.gov.cz/media/wp-content/uploads/2026/09/stru_SS.026.pdf),
  SHA-256 `2c6a4bbd4d9c1311ac236138eabafaefdf4b34266fbc4ed34e6c282386f57660`.
- [Metodika 2026](https://msmt.gov.cz/media/wp-content/uploads/2026/09/2026_metodicke_poznamky.pdf),
  SHA-256 `8512a85fa49b60405bb4496691362bd6ac750f50b6ceaab5eae9be0acc50a6db`.
- [Oficiální číselníky](https://sberdat.uiv.cz/login/ciselniky/ciselniky.xls),
  SHA-256 `0256ef6dc0308373ef4cc6f0e01d27f9e63497ff0d06d80b2d2c33e07ace05b2`.
  Obsah ověřené verze uvádí aktualizaci 25. 8. 2026.

Číselníky se reprodukují z přesně této verze sešitu:

```sh
scripts/run uv run --with xlrd python scripts/extract_registry_ss026_codes.py \
  /cesta/ciselniky.xls /tmp/ss_026_code_lists.json
cmp modules/school/api/bod_school/registry/data/ss_026_code_lists.json \
  /tmp/ss_026_code_lists.json
```

Skript pouze čte buňky, nevykonává makra ani nestahuje zdroj. Bere platné
položky jednotlivých listů a sloupec SŠ včetně hlavičky `SŠ *`. Zachovává
nuly v řetězcových kódech; číselnou buňku 2.0 převede na `2`. Uchovává označení
použitelnosti a u obce také okres. Zkratky použitelnosti jsou zdrojová metadata,
nikoli univerzální zákaz kombinace s kódem věty: oficiální příklady obsahují
například neúspěšnou zkoušku dosud studujícího žáka i pozdější absolvování
s dřívějším kódem ukončení. Kombinace se proto neposuzují pouhým porovnáním
těchto zkratek.

SHA-256 extrahovaného souboru je
`2c0e6ea5d1ac1a098e14a346b10a86dffb14662e28a5018b2872826985de12e1`.
Backend jej při načtení kontroluje. Balík obsahuje 24 číselníků, včetně 6 401
položek obcí; běžné vlastní číselníky se nikdy automaticky neoznačí jako ověřené.
