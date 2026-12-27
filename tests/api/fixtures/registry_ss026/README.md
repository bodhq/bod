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

## Přílohy M8 v revizi pravidel 3

- [Struktura SSa.026](https://msmt.gov.cz/media/wp-content/uploads/2026/09/stru_SSa.026.pdf)
  má SHA-256 `6e62ef21ed1b12fbf2a7283303ea66712bfc14d32ee51d161ea71d8b2dd748cb`.
- [Struktura PO.026](https://msmt.gov.cz/media/wp-content/uploads/2026/09/stru_PO.026.pdf)
  má SHA-256 `6df9208253b2558b11ea1a502f462c8a9279449806bace539b766a0fc5515f3e`.
- [Metodika 2026](https://msmt.gov.cz/media/wp-content/uploads/2026/09/2026_metodicke_poznamky.pdf)
  popisuje společný okamžik vytvoření na str. 6 a vztahy položek na str. 23–31.

Pro přílohy se ze stejného ověřeného sešitu vybírají platné kódy pro SŠ
z listů NAZP, RAIP, RAPP, RATT, RAZN a RAZP. V aplikaci je uložen jen seznam
kódů. Číselníky hlavního souboru zůstávají beze změny.

```sh
scripts/run uv run --no-project --with xlrd python \
  tests/api/fixtures/registry_ss026/extract_supplements.py /cesta/ciselniky.xls \
  > /tmp/supplement_codes.json
cmp modules/school/api/bod_school/registry/data/supplement_codes.json \
  /tmp/supplement_codes.json
```

### Jak zopakovat místní zkoušku

Spusťte `tests/api/modules/school/test_registry_supplements.py` podle návodu
pro testy API. Syntetická data obsahují jednu větu a jedno opatření.
Zkouška na PostgreSQL vyžaduje samostatnou testovací databázi.
Žádný z těchto testů neodesílá soubory mimo instalaci.

1. Načtěte `GET /api/v1/registry/report-profiles` a použijte novou revizi
   profilu `cz_ss_026`. Škola v `supplementary_files` rozhodne o obou souborech.
   Pro `ssa_026` i `po_026` vždy uveďte `required` a neprázdný `reason`.
   Pokud škola požaduje PO.026, musí požadovat i SSa.026. Pouze při obou
   záporných odpovědích nastavte `primary_file_only_applicable` na `true`.
   Staré souhrnné potvrzení před dalším exportem obnovte s novým `command_id`.
   Dřívější snímky zůstávají čitelné. Přidělený expert potvrzuje profil
   bez rozhodnutí o přílohách.
2. V cestách pod `/api/v1/registry/collections/{collection_id}` odešlete
   `POST /snapshot-preview` s objektem `supplements`. Pole `ssa_026` a `po_026`
   obsahují seznamy objektů s `record_id` aktuální verze věty SS.026
   a s `attributes`. Vkládejte pouze položky s `generated=false` ze
   `supplementary_layouts` a data v ISO formátu. Vzor je ve funkci
   `setup_supplements` v uvedeném testu. Pro samotný hlavní soubor
   lze nadále použít náhled bez těla.
3. Při potvrzení pomocí `POST /snapshots` zopakujte stejný objekt
   `supplements` spolu s `command_id` a `expected_source_revision`.
   Náhled i potvrzení s přílohami vyžadují práva k zápisu a schválení.
   Chyba povinné přílohy zablokuje celou sadu. PO.026 vyžaduje příslušnou
   platnou větu SSa.026, z níž se odvozují společné údaje.
4. Výsledek `supplementary_exports` vrací metadata a otisky. Při oprávnění
   k exportu použijte `GET /snapshots/{snapshot_id}/export?file_type=SSa.026`
   nebo `file_type=PO.026`. Výchozí typ je SS.026. Soubory zůstávají
   v šifrovaném snímku. Čtení historie neposkytuje jejich obsah.
5. Na `POST /test-preflight` předejte `file_type` a `content_base64`
   původních bajtů každého souboru. Před předáním ověřte celou sadu
   přes `POST /snapshots/{snapshot_id}/test-check`. Zadejte
   `collection_revision`, `snapshot_revision` a objekt `files`. Jeho klíče
   jsou `SS.026` a všechny přílohy požadované školou (`SSa.026`, `PO.026`).
   Hodnotou je SHA-256 skutečného souboru v malých šestnáctkových číslicích
   bez převodu Windows-1250. Pro každý soubor použijte výsledek předkontroly
   nebo místní výpočet nad původními bajty.
6. Kontrola vyžaduje čtení i historii výkazu. Při záměně či vynechání
   souboru vrací 422. Po změně revize či potvrzení vrací 409. V tom případě
   zkontrolujte podklady a připravte nový snímek. Starý export zůstane čitelný.
7. Po skutečné externí zkoušce uchovejte původní protokol u školy a doplňte na
   `POST /external-test-results` typ souboru, revize sběru i snímku a
   otisk příslušného souboru spolu s časem, výsledkem a odkazem na doklad.
   Zopakujte `test-check` a porovnejte vrácená ID záznamů, časy i výsledky
   s protokolem. Chybějící záznam má hodnotu `null`. Místní kontrola ani
   ručně zaznamenaný výsledek nepotvrzují přijetí na portálu.

Kód žáka vzniká z IZO, stálého interního ID žáka a klíče instalace.
Obnova musí zachovat tyto hodnoty. Při přechodu z jiného systému nebo
výměně klíče předem ověřte návaznost kódů se školou. Automatické převzetí
původních kódů z cizího systému tento postup neposkytuje.
