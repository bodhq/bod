# Spolupráce

bod je maturitní práce Eliáše Jana Procházky a Filipa Nagye. Na práci se
podílejí pouze oba autoři. Externí příspěvky ani pull requesty během
zpracování maturitní práce nepřijímáme.

Nápad můžeš nejdřív probrat na [Discordu](https://discord.gg/EVzeUAKp7c).
Reprodukovatelnou chybu nebo návrh změny zapiš do
[GitHub Issues](https://github.com/bodhq/bod/issues/new/choose).
Používej fiktivní příklady. [Bezpečnostní chyby](.github/SECURITY.md) řešíme soukromě.

## Postup pro autory projektu

Začni v [návodu pro vývoj](docs/content/development/setup.md).
Změny začleňuj přes Pull Request do `develop` nebo `main`. Před sloučením
vyžádej review podle `.github/CODEOWNERS`. Vynucení review a povinných kontrol
se nastavuje v pravidlech větví na GitHubu; samotný CODEOWNERS je nezapíná.

## Commity

Pro všechny nové commity i názvy PR je povinný Conventional Commits formát:

```text
<type>(<scope>): <imperative description>
```

Scope je volitelný: `docs: document installation prerequisites` je platné.
Celá hlavička má nejvýše **72 znaků**, včetně typu a scope. Používej angličtinu,
rozkazovací způsob (`add`, `fix`, `remove`, nikoli `added` nebo `fixes`), malé
první písmeno popisu a žádnou tečku na konci. Zbytek zprávy piš také anglicky.
Popis pojmenuje konkrétní změnu a její účel. `update`, `wip`, `tmp`, `changes`
a `fix bug` nestačí. Delší vysvětlení důvodu patří do těla za prázdný řádek.

| Povolený typ | Použití                                  |
| ------------ | ---------------------------------------- |
| `feat`       | Nová funkce                              |
| `fix`        | Oprava chování                           |
| `refactor`   | Změna struktury bez změny chování        |
| `docs`       | Dokumentace                              |
| `test`       | Testy a jejich scénáře                   |
| `chore`      | Údržba repozitáře a závislostí           |
| `ci`         | Automatické kontroly a vydávání          |
| `perf`       | Zrychlení nebo menší spotřeba prostředků |
| `build`      | Sestavení a balení                       |

Scope píš malými písmeny, začíná písmenem a může obsahovat číslice a pomlčky.
Odpovídá vlastníkovi změny, například `api`, `web`, `core-api`, `core-web`,
`auth`, `db`, `school`, `rooms`, `timetable`, `classbook`, `grading`,
`communication`, `assignments`, `calendar`, `forms`, `reservations`,
`deploy`, `deps`, `repo`, `ci` nebo `docs`. Není to uzavřený seznam.

```text
feat(timetable): show conflicts before placing a lesson
fix(auth): preserve the destination after signing in
ci: validate commit messages before merging
```

Commity rozděl podle ucelených změn a jejich závislostí. Nemíchej nesouvisející
úpravy. Opravy z review začleň do příslušného commitu před mergem. Při opravě
GitHub issue přidej do patičky commitu nebo popisu PR `Fixes #123` nebo
`Closes #123`, se skutečným číslem issue. Automatické uzavření nastává po
začlenění do výchozí větve GitHubu, nikoli už pouhým pushem do `develop`.

### Breaking changes

Nekompatibilní změna musí mít **obě** označení: `!` za typem nebo scope a
patičku `BREAKING CHANGE:`. Patička vysvětlí dopad a potřebný migrační postup.

```text
feat(api)!: require explicit school year selection

BREAKING CHANGE: Send school_year_id when creating a teaching group.

Fixes #123
```

### Lokální kontrola a CI

Po klonování zapni verzované hooky. Totéž automaticky provede `pnpm dev:setup`.
Potřebuješ Git a Python 3; validátor nemá externí závislosti.

```sh
pnpm hooks:install
```

`commit-msg` odmítne neplatnou zprávu před vytvořením commitu. `pre-push`
zkontroluje nové commity před odesláním, včetně commitů vytvořených při vypnutých
hoocích. U nové větve porovnává dosažitelnost s lokálními referencemi cílového
pojmenovaného remote; nejprve je aktualizuj přes `git fetch origin`. Mazání
větví se zprávami commitů nesouvisí. Existující historii nepřepisujeme.

Stejný validátor používá rychlý job `metadata` ve workflow Pull request pro
název PR a nové commity vůči cílové větvi. Nepotřebuje npm ani API prostředí.
Kontrolu lze spustit přímo:

```sh
python3 scripts/commit_conventions.py range origin/develop HEAD
python3 scripts/checks.py unit --suite metadata
```

Automatická kontrola ověřuje formát, délku, běžné nesprávné tvary sloves,
vágní zprávy a označení breaking changes. Smysl popisu, úplnou anglickou
gramatiku a souvislost změn musí ověřit autor a reviewer.

## Větve a Pull Requesty

Používej `feat/short-description`, `fix/short-description`, `chore/...` nebo
jiný výše uvedený typ. Název má 5–50 znaků, popis obsahuje jen malá písmena,
číslice a pomlčky. Starší `infra/...` zůstává podporované; nové CI změny patří
do `ci/...`. `main`, `develop` a automatické větve `dependabot/...` mají výjimku
z názvu větve, nikoli z formátu nových commitů a PR.

Název PR má stejná pravidla jako hlavička commitu. U breaking PR uveď také
`BREAKING CHANGE:` v jeho popisu a zachovej jej v následném squash commitu.
Popis stručně vysvětlí problém, výsledné chování, skutečně provedené kontroly
a podstatná omezení. Review vyžádej podle `.github/CODEOWNERS`.

Formát sjednotíš přes `pnpm format`. Kontrolu bez zápisu spustíš přes `pnpm lint`.
Příkazy `format:web`, `format:python` a `format:docs` lze spustit samostatně přes pnpm.

- Biome spravuje JS, TS, JSX, TSX, JSON a CSS včetně Tailwindu. Používáme dvě mezery,
  šířku 100 znaků a oddělené skupiny importů. `scripts/lint/layout.mjs` doplní prázdný
  řádek kolem samostatných funkcí, tříd a větších deklarací na úrovni souboru
  a mezi pravidly CSS. Souvislé deklarace vlastností nechává u sebe.
- Ruff řadí importy a formátuje Python se čtyřmi mezerami a šířkou 88 znaků.
  Uvnitř funkce odděluj samostatné kroky jedním prázdným řádkem podle významu.
- Prettier spravuje Markdown a YAML. Zachovává zalomení odstavců a obsah ukázek
  kódu. Zámek závislostí aktualizuje pnpm. Podklady maturitní práce jsou mimo formátování.
- TOML a shellové skripty včetně Git hooků kontrolujeme syntakticky bez spuštění.
  U SQL, HTML, Astro, pravidel Grit, jq, Dockerfile a jednotek systemd hlídáme
  UTF-8, ukončení řádků a koncové mezery.

Před **každým commitem** prohlédni `git diff --staged` a spusť lint, typecheck
a relevantní testy. Standardní příkazy z kořene jsou:

```sh
pnpm lint
pnpm typecheck
pnpm test
```

Pro úzce vymezenou změnu použij odpovídající cílené kontroly podle
[testování](docs/content/development/testing.md) a uveď jejich rozsah v PR.
Změna samotných pravidel commitů potřebuje jejich jednotkové testy a lint
Python skriptů, nikoli generování rozvrhu nebo build všech agend.

### Vynucení na GitHubu

Lokální hooky lze vypnout a CI běží až po přijetí pushe. Pro `main` a `develop`
proto nastav GitHub ruleset: povinný PR, úspěšné joby `metadata` a `check`,
review podle CODEOWNERS, zákaz force pushů a mazání, bez běžných bypassů.
Používej squash merge s výchozí hlavičkou z názvu PR a tělem z popisu PR;
před potvrzením ověř výslednou zprávu. Nastavení serveru není součástí hooků.

Pokud chceš neplatné zprávy odmítat **při přijetí pushe i do pracovních větví**,
použij serverové pravidlo **Restrict commit metadata / commit message pattern**
pro všechny příslušné větve. Dostupnost ověř v nastavení GitHubu. Pravidlo
kontroluje i příchozí commity při squash merge; nenahrazuje náš úplný validátor.
Na vlastním Git serveru lze použít `pre-receive` hook. Samotný soubor v tomto
repozitáři nemůže zaručit serverové odmítnutí ani zabránit `--no-verify`.
Podrobnosti: [GitHub rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository).

## Release poznámky

Každý GitHub Release musí před publikováním obsahovat krátký, srozumitelný
souhrn pro uživatele: nové možnosti, podstatné opravy a případné kroky při
aktualizaci. Veřejný changelog čerpá z těchto poznámek. Automaticky generovaný
seznam PR je podklad, nikoli hotový text. Nepublikuj interní poznámky,
samotné hashe ani nevysvětlené technické názvy.

Současné CI vytváří draft s generovanými poznámkami; před jeho zveřejněním je
uprav. Postup shrnuje [CI a vydávání](docs/content/development/releases.md).

## Závislosti

Dependabot seskupuje běžné minor/patch aktualizace npm, uv a GitHub Actions
měsíčně, se sedmidenním cooldownem. Bezpečnostní aktualizace mají vlastní
skupiny. Automatické slučování není nastavené.

React/React DOM a Vitest/coverage se aktualizují společně;
kompatibilitu hlídají peer dependencies při instalaci a testy.
Verze a lockfiles měň ve stejném PR.

## Dokumentace

- Piš česky, stručně a přímo. Bez emoji, výplně a zbytečných anglicismů.
- Návod má jeden H1. Hlavní části používají H2, podnadpisy jen tam, kde pomáhají.
- Odděluj nadpisy, odstavce, seznamy, tabulky a bloky kódu prázdným řádkem.
- Příklady mají jazyk bloku, například `sh`, `ts` nebo `mermaid`.
- Odkazuj relativně na skutečné soubory a sekce. Nepoužívej prázdné odkazy `#`.
- Každý údaj má jedno hlavní místo. README představuje projekt, návody řeší postupy.
- HTML používej jen pro hlavičku README. Technické texty piš v Markdownu.
- Dokumentace popisuje dostupné funkce, skutečné kontrakty a reprodukovatelné postupy.
  Návrhy budoucího nasazení, produktové plány a průběžné výsledky práce patří do
  lokálních poznámek, nikoli do verzovaného obsahu.
- Pracovní audity, screenshoty a poznámky ke konkrétním instalacím uchovávej mimo
  repozitář. Do `docs` patří trvalé návody a pravidla.
- `.gitignore` již sledovaný soubor neodstraní. Pokud byly lokální poznámky
  omylem verzované, ponech je na disku a odeber pouze ze sledování Gitem
  pomocí `git rm --cached`.

Tón značky je přímočarý: „Nová generace školních systémů. Navrženo pro lepší
školu. Od studentů, pro studenty. #myslimenabudoucnost“.
V technických návodech mají přednost konkrétní kroky.

## Společná pravidla kódu

Používej anglické identifikátory, PascalCase pro komponenty a pohledy,
snake_case pro soubory Pythonu a stručné komentáře vysvětlující důvod.
Dodržuj .editorconfig a formátovač projektu. Uživatelské texty piš
s diakritikou a respektuj lokalizaci.

Jádro rozhraní nepřebírá kontrakty agend. Vzhled ovladačů definuj v jádře, specifické vizualizace v agendě. Před úpravou společných prvků přečti vývojový návod k architektuře a systému rozhraní.

Z kořene repozitáře spusť `python3 .github/standards.py`. Stejnou kontrolu
spouští CI. Pravidla v `.github/standards.json` určují kontrolované oblasti,
vyžadované soubory a otisky. Při změně otisku nejprve ověř zdroj a popiš
důvod změny v PR. Kontrola struktury doplňuje lint, kontrolu typů a revizi.
