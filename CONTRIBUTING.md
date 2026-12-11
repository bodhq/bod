# Spolupráce

Změny začleňuj přes Pull Request do `develop` nebo `main`. Před sloučením
vyžádej review podle `.github/CODEOWNERS`. Vynucení review a povinných kontrol
se nastavuje v pravidlech větví na GitHubu; samotný CODEOWNERS je nezapíná.

## Větve a commity

Název větve má formát `prefix/kratky-popis`, malými písmeny, číslicemi
a pomlčkami, celkem nejvýše 50 znaků. Kontrola `python3 scripts/ci.py metadata` připouští:

| Prefix | Účel |
| --- | --- |
| `feat/` | Nová funkce |
| `fix/` | Oprava chyby |
| `docs/` | Dokumentace |
| `chore/` | Údržba repozitáře |
| `refactor/` | Změna struktury kódu |
| `test/` | Testy |
| `infra/` | Infrastruktura a CI |

Commity rozděl podle ucelených změn a jejich závislostí. Opravy vzniklé při
review sluč do příslušného commitu; odděluj API kontrakt, frontend, provoz
a dokumentaci, pokud to pomůže kontrole. Větev `dependabot/…` spravuje automatizace.

## Pull Request

Název používá Conventional Commits: `typ(scope): popis`, například
`feat(timetable): přidat výběr týdne` nebo `refactor(core-api): oddělit migrace`.
Scope je volitelný a pojmenovává vlastníka změny; seznam agend není natvrdo
v CI. `!` označuje nekompatibilní změnu. Popis musí být neprázdný.

V popisu uveď řešený problém, výsledné chování a skutečně provedené ověření.
Lokální kontroly popisuje [testování](docs/content/development/testing.md); pipelines a vydávání
shrnuje [CI příručka](docs/content/development/releases.md).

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
- Pracovní audity, screenshoty a poznámky ke konkrétním instalacím ukládej lokálně
  do ignorované `.local-notes/`. Do `docs` patří trvalé návody a pravidla.
- Kontrola PR odmítá verzované soubory v `.local-notes/`. Samotné pravidlo
  v `.gitignore` již sledovaný soubor neodstraní; ponech jej lokálně a odeber
  pouze z indexu pomocí `git rm --cached`.

Tón značky je přímočarý: „Nová generace školních systémů. Navrženo pro lepší
školu. Od studentů, pro studenty. #myslimenabudoucnost“.
V technických návodech mají přednost konkrétní kroky.
