# Nasazení a provoz (`deploy/`)

Produkční a vývojová konfigurace jednoškolní instalace `bod` (Caddy, FastAPI, PostgreSQL 16, dočasný Redis 7, ClamAV 1.5).

## Struktura

- `compose.yml` — produkční sestava (read-only rootfs API, interní síť `data` pro DB a Redis, síť `scanner` pro ClamAV, read-only `/extensions` a `/run/bod-audit`).
- `compose.dev.yml` — lokální vývojové služby (`db` `:5433`, `redis` `:6379`, `clamav` `:3310`, vše na `127.0.0.1`).
- `Caddyfile` — reverzní proxy, bezpečnostní hlavičky a roční `immutable` cache pro `/modules/*` a `/assets/*`.
- `manager/` — zdrojový kód binárního správce `bod` (`install`, `update`, `export`, `backup`, `archive`, `restore`, `verify`, `status`, `modules`).
- `Dockerfile` a `install.sh` — sestavení samostatného binárního správce (PyInstaller + ORAS) a ověřená instalace z GitHub Releases.
- `systemd/` — ukázkové jednotky a časovače pro pravidelné zálohy Restic a kontrolu jejich zdraví.
- `VERSION` — verze instalační sestavy.

Podrobný provozní postup najdeš v `docs/content/operations/deployment.md`.
