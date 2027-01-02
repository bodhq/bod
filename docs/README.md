# Dokumentace (`docs/`)

Zdrojové texty veřejné a vývojářské dokumentace i podklady maturitního projektu.

## Struktura

- `content/` — Markdown a MDX stránky publikované aplikací `apps/docs` (Astro / Starlight, `https://docs.bodhq.cz`):
  - `getting-started/` — úvod, přehled modulů, první nastavení školy;
  - `guides/` — uživatelské návody pro účet, rozvrh, suplování, třídnici, učebny a docházku;
  - `development/` — architektura, mapa kódu, vývojové prostředí, tvorba modulů, API, design systém, testování a vydávání;
  - `operations/` — nasazení, zálohování a obnova;
  - `preview/` — ukázkové průchody.
- `assets/` — responzivní SVG bannery pro `README.md`.
- `project/` — zadání a LaTeX zdroje maturitní práce (sestavení PDF přes `python3 -m scripts.workspace thesis`, odděleno od webu `apps/docs`).

Místní náhled webové dokumentace spustíš z kořene repozitáře příkazem `pnpm docs:dev`.
