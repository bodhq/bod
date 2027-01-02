# Testy bodu

Příkazy spouštějte z kořene repozitáře. Závislosti a služby popisuje
[nastavení prostředí](../docs/content/development/setup.md).
Pro scénáře se zápisem použijte oddělenou školu se syntetickými daty.

| Co ověřujete                                      | Kam scénář patří                                                                                                      |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Chování obrazovky a práce s daty                  | `web/application`, `web/core` nebo `web/modules/<agenda>` podle vlastníka kódu. Sdílená data patří do `web/fixtures`. |
| Hranice balíčků a generované smlouvy              | `web/architecture` nebo `api/architecture`                                                                            |
| API, oprávnění a databáze                         | `api/core`, `api/application` nebo `api/modules/<agenda>`. Pro postup přes více agend použijte `api/workflows`.       |
| Přihlášení a směrování v prohlížeči               | `e2e/application`                                                                                                     |
| Ovládání klávesnicí, dotykem a rozložení ovladačů | `e2e/controls`                                                                                                        |
| Pravidla vzhledu, přístupnost a obrazové rozdíly  | `e2e/visual`. Sdílené měření patří do `e2e/support/visual-scan.ts`.                                                   |
| Průchod školou s více účty                        | `e2e/demo`. Opakované kroky patří do `e2e/scenarios`.                                                                 |
| Instalátor, obnova a ověření balíčku              | `deploy`                                                                                                              |
| Kontrolní skripty, CI a zpracování reportů        | `tooling`                                                                                                             |

## Ověření před sloučením

- `BOD_COVERAGE_TARGET=main pnpm test` použije hranici pro hlavní větev.
  Web a API musí každý samostatně dosáhnout alespoň 80 % řádků.
  Jednotlivé vybrané testy slouží k ladění. Pro pokrytí použijte úplný běh.
- `pnpm test:e2e --list` vypíše výběr pro Chromium.
  `BOD_WEBKIT_UI=1 pnpm test:e2e --list` přidá i projekt WebKit.
  Při přesunu souborů porovnejte názvy scénářů pro každý prohlížeč.
- `BOD_WEBKIT_UI=1 pnpm test:visual` ověří oba prohlížeče.
  Chráněná část vyžaduje relaci správce podle
  [návodu pro vizuální kontroly](../docs/content/development/releases.md).
  Soubor s relací i výstupy prohlížeče ponechte mimo repozitář.
- Zkouška aktualizace a návratu v `deploy/rehearse.sh` patří na jednorázový
  linuxový runner pracovního postupu Deployment rehearsal.
