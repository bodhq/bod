# Nasazení a instalátor (`deploy/`)

Produkční instalace, provozní správce a šablony Docker Compose pro jednu školní instanci systému `bod`:

- `compose.yml` a `Caddyfile` — produkční sestava služeb (API, PostgreSQL 16, Redis 7, ClamAV, Caddy).
- `compose.dev.yml` — lokální vývojová databáze, Redis a ClamAV (`pnpm db:dev`).
- `install.sh` a `Dockerfile` — stahovací a sestavovací skript samostatné binárky správce `bod`.
- `VERSION` — vydávaná verze instalátoru a katalogu `release.json`.
- `systemd/` — jednotky časovaných záloh a kontroly stáří záloh (`bod-archive`, `bod-backup-health`).
- `manager/` — Python CLI správce školní instalace:
  - `cli.py`, `console.py` — rozhraní příkazové řádky, výpis agend a výstup (text/JSON).
  - `deployment.py`, `installation.py`, `operations.py` — instalace, aktualizace, životní cyklus a údržba.
  - `backup.py`, `scheduled_backup.py` — zálohy, ověření, obnova a Restic archiv.
  - `release.py`, `runtime.py`, `artifacts.py`, `self_update.py` — OCI balíčky, katalog vydání a samoudržba.
  - `compose.py`, `service_logs.py`, `files.py`, `images.py`, `platforms.py` — Docker Compose, logy, soubory a platformy.

Podrobný provozní postup najdete v [docs/content/operations/deployment.md](../docs/content/operations/deployment.md).
