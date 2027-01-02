# Nástroje pracovního prostoru (`scripts/`)

Vývojové, kontrolní a vydávací skripty pro celé monorepo `bod`, sjednocené na **Python 3** (workspace, CI, kvalita, vydání, demo) a **TypeScript pod Node 22** (webové/CSS kontroly):

- `workspace.py` — jednotný vstup pro `pnpm dev`, `pnpm demo`, `pnpm test`, `pnpm build`, `pnpm check`, `pnpm bodx` a `python3 -m scripts.workspace thesis`.
- `checks.py`, `ci.py`, `build.py`, `packages.py` — orchestrátor lokálních a CI kontrol, sestavení webu a vydávání OCI balíčků včetně generování tabulky agend (`modules-table`).
- `lint/` — kontroly konfigurace, repozitáře (Python), CSS/Stylelint/rozestupů/e-mailů (TypeScript) a Biome pravidlo `localized-ui.grit`.
- `quality/` — spouštěč testovacích sad, hlášení a prahy pokrytí.
- `release/` — sestavení wheelů, OCI artefaktů, ověření obrazů a registru.
- `playground/` — lokální ukázková škola (`pnpm demo -- --help`).
- `school_calendar/` — kontrola veřejných zdrojů českého školního kalendáře.
- `latex` — pomocný skript spouštěný přímo uvnitř kontejneru TeX Live (`python3 -m scripts.workspace thesis`).

Podrobný přehled příkazů z kořene najdete v [docs/content/development/setup.md](../docs/content/development/setup.md).
