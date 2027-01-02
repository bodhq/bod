# Nástroje pracovního prostoru (`scripts/`)

Skripty pro lokální vývoj, kontrolu kvality, sestavení, balení a vydávání. Všechny hlavní vstupy jsou dostupné přes kořenové `package.json` (`pnpm run help`).

## Rozdělení

- `run` — spouštěč izolující `.venv` a mezipaměti mimo pracovní kopii (`$BOD_CACHE_DIR` / `$XDG_CACHE_HOME/bod/<hash>`).
- `workspace.py`, `checks.py`, `build.py`, `ci.py` — jednotný spouštěč příkazů `dev`, `lint`, `typecheck`, `test`, `build`, `check` a výběru CI.
- `lint/` — statické kontroly konfigurace, repozitáře (tajemství, cesty, ignorované soubory), CSS, rozložení a e-mailových šablon.
- `quality/` — společný běh kontrol, pravidla pokrytí a hlášení.
- `playground/` a `demo` — lokální ukázková škola (`./scripts/demo --help`).
- `release/` a `packages.py` — sestavení a ověření OCI balíčků agend, obrazů API a podpisů.
- `school_calendar/` — kontrola oficiálních termínů českých prázdnin.
- `serve_modules.py` — místní server modulů (`:8080`) pro režim `BOD_FEDERATED=1`.
- `commit_conventions.py` — kontrola Conventional Commits pro `.githooks/` a CI.
