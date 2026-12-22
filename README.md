<div align="center">
  <img src="docs/screenshots/hero-banner-en.png" alt="MateDrive Hero Banner" width="100%" />
  <h1>MateDrive</h1>
  <p><strong>A minimalist, mobile-first companion dashboard for self-hosted <a href="https://github.com/teslamate-org/teslamate">TeslaMate</a>.</strong></p>
  <p><a href="README.md">English</a> · <a href="README_CN.md">简体中文</a> · <a href="README_TW.md">繁體中文</a> · <a href="README_DE.md">Deutsch</a></p>
  <p>
    <a href="https://matedrive.vercel.app"><img src="https://img.shields.io/badge/Live%20Demo-Try%20Now-10B981?logo=vercel&logoColor=white" alt="Live Demo" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
    <a href="https://github.com/exixia/matedrive/pkgs/container/matedrive"><img src="https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED?logo=docker&logoColor=white" alt="Docker" /></a>
    <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-16-000000?logo=next.js&logoColor=white" alt="Next.js 16" /></a>
    <img src="https://img.shields.io/badge/TeslaMate%20DB-100%25%20Read--Only-10B981" alt="Read-Only DB" />
  </p>
  <p>🚀 <strong>Interactive Live Demo (No Database Required):</strong> <a href="https://matedrive.vercel.app">Global (Vercel)</a> · <a href="https://matedrive.aimac.me">Mainland China (Cloudflare)</a></p>
</div>

---

MateDrive connects directly to your existing TeslaMate PostgreSQL database (**100% read-only to all TeslaMate tables — no separate vehicle database created**). Built with a clean, frameless gallery aesthetic, light/dark themes, and full PWA support, it features **native AI Agent read-only API access (16 endpoints + live `/api/docs`)**, **zero-`.env` deployment** with a 2-step web setup wizard, **4-language i18n** (`English` / `简体中文` / `繁體中文` / `Deutsch`), and **API-key-free global maps** out of the box.

> **Open-Source Attribution**: Deeply refactored and expanded from [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard) (MIT License). Upgraded to Next.js 16 + React 19 with completely redesigned mobile UI/UX, multi-token AI Agent read-only API & live `/api/docs`, zero-`.env` local encrypted configuration, 2-step onboarding, dynamic vehicle paint rendering, AC/DC charging breakdown & time-of-use (TOU) electricity pricing, temperature-efficiency analytics, province-linked footprint maps & heatmaps, 4-language i18n, automatic unit localization, 4 privacy-first share poster templates, dual map engines, lightweight update notifications, and full PWA experience.

## Screenshots

<p align="center">
  <img src="docs/screenshots/showcase-light-en.png" alt="MateDrive Mobile UI Showcase" width="100%" />
</p>

<details>
<summary><b>View individual full-resolution screenshots (iPhone 14 Pro viewport, anonymized)</b></summary>
<br />
<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/screenshots/en/01-home-light.png" alt="Home (Light)" width="210" />
      <br />
      <sub><b>Home (Light)</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/en/07-home-dark.png" alt="Home (Dark)" width="210" />
      <br />
      <sub><b>Home (Dark)</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/en/02-charges-light.png" alt="Charging Summary" width="210" />
      <br />
      <sub><b>Charging Summary</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/en/03-charge-detail-light.png" alt="Charge Detail & TOU Cost" width="210" />
      <br />
      <sub><b>Charge Detail &amp; TOU Cost</b></sub>
    </td>
  </tr>
</table>
<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/en/04-analytics-light.png" alt="Efficiency & Driving Analytics" width="210" />
      <br />
      <sub><b>Efficiency &amp; Analytics</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/en/05-footprint-light.png" alt="Full-Screen Footprint Map" width="210" />
      <br />
      <sub><b>Full-Screen Footprint</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/en/06-trip-detail-light.png" alt="Trip Detail & Route" width="210" />
      <br />
      <sub><b>Trip Detail &amp; Route</b></sub>
    </td>
  </tr>
</table>
</details>

## Key Features

- **Native AI Agent Read-Only Access (`/api/docs` Self-Discovery & Scoped Privacy)**: Create up to 10 independently labeled read-only tokens under **Settings → AI Agent Access** (stored strictly as SHA-256 hashes, never in plaintext) with **privacy-by-default base-only permissions**, optional Charging & Parking / Live Location & Trips groups, per-vehicle scoping on multi-car setups, configurable expiry (`24h` / `7d` / `30d` default / `90d` / `Never`), and in-place renewal. Exposes **16 strictly read-only `GET` endpoints** with a 1-click prompt pointing agents to dynamically tailored `GET /api/docs` (disabled routes are hidden and rejected with `403`).
- **Minimalist Gallery UI & Dual-Theme PWA**: Frameless layout separated by hairline dividers with WCAG AA calibrated light and dark themes. Supports instant local-snapshot boot, iOS/Android home screen installation with synchronized status bar colors, and an offline fallback page (sensitive APIs and auth routes are never cached).
- **Live Vehicle Overview & Dynamic Paint**: Matches local 2D vehicle artwork to TeslaMate's `exterior_color` and model data with 65-step metallic paint shading and true perspective contact shadows. Includes a 5-segment color-coded battery bar, current parking drain indicator, silent low-TPMS alert, and multi-vehicle switching.
- **Charging, Battery Health & TOU Pricing**: Global period summaries for total energy added, session count, duration, and AC/DC split. Interactive monotone-cubic power/SoC curves with silent peak callouts, geofence-based TOU electricity pricing, manual cost entry, honest priced/unpriced split stats, and battery degradation trend estimation.
- **Temperature & Efficiency Analytics**: Filters short-trip noise to analyze average consumption and rated range efficiency across 6 temperature bands (`<-10°C` to `>30°C`, automatically converted for `°F`), paired with 4-axis driving scores and period highlights.
- **4 Privacy-First Share Posters & Annual Recap**: Choose from 4 frameless templates (Travel Poster, Pure Gallery, Dark Telemetry, Minimal Journal) with hide-map, city-only/hidden address, and hide-time toggles, plus 3x Retina PNG export and native mobile sharing.
- **Dual Map Engines (Global Keyless + AMap)**:
  - **Global Free Map (Default)**: Powered by Leaflet + OpenStreetMap with automatic light/dark styling — **zero API key required**;
  - **AMap / Gaode (Optional for Mainland China)**: Built-in `WGS-84 → GCJ-02` isolation and server-side security key proxy (`/_AMapService/*`);
  - Supports **City Footprints** and **Trajectory Heatmap**, province-linked viewport focusing, and an expandable trip drawer.
- **4-Language i18n & Smart Unit Localization**: Seamless switching between `English`, `简体中文`, `繁體中文`, and `Deutsch` without URL prefixes. Automatically inherits distance, temperature, and tire pressure units from TeslaMate's `settings` table with optional overrides in Settings.
- **Zero-`.env` Deployment & Hardened Security**: Mount `/app/data` and start immediately; auto-generates `.secret`, enforces changing the initial password, encrypts credentials at rest with **AES-256-GCM**, and checks GitHub releases quietly every 6 hours.

## Quick Start

### 1. Docker Compose — Zero `.env` (Recommended)

Add the `matedrive` service to your existing TeslaMate `docker-compose.yml` (or use the included [docker-compose.yml](docker-compose.yml)). Multi-arch images (`amd64` / `arm64`) are published to GHCR:

```yaml
services:
  matedrive:
    image: ghcr.io/exixia/matedrive:latest
    container_name: matedrive
    restart: always
    ports:
      - "3333:3333"
    volumes:
      # Named volume or bind mount (e.g. ./matedrive-data:/app/data)
      - matedrive-data:/app/data
    environment:
      - TZ=UTC # Change to your local timezone, e.g. America/Los_Angeles

volumes:
  matedrive-data:
```

Start the container:

```bash
docker compose up -d
docker compose logs -f matedrive
```

**First-Time 2-Step Web Setup:**
1. Open `http://<your-host>:3333` and sign in with the default initial password `matedrive`.
2. Set your personal password (forces re-login for security).
3. Enter your TeslaMate PostgreSQL credentials (use `database` as host if sharing TeslaMate's Compose network; otherwise use your NAS/server IP with port `5432` exposed). Click **Test Connection**, then **Save & Launch** — takes effect immediately.

> **Persistence Note**: Always preserve the `/app/data` volume/directory (stores the auto-generated `.secret` master key and encrypted `config.json`). Container upgrades preserve all settings automatically, and the entrypoint handles directory permissions automatically for NAS bind mounts.

### 2. Deploy with an AI Agent (Copy-Paste Prompts)

Prefer letting an AI coding/ops agent (such as Claude Code, Codex, OpenClaw, or Cursor) handle Docker setup for you? Pick the prompt matching your setup:

#### Option A: Merge into your existing TeslaMate `docker-compose.yml` (Recommended — no need to expose port 5432)

```text
Please add MateDrive to my existing TeslaMate Docker Compose stack with these constraints:
1. Locate my existing TeslaMate docker-compose.yml (or compose.yml) and create a backup before editing.
2. Do NOT modify the existing teslamate, database, grafana, or mosquitto services or their volumes.
3. Add a new matedrive service in the same compose file:
   - image: ghcr.io/exixia/matedrive:latest
   - container_name: matedrive
   - restart: always
   - ports: "3333:3333" (if port 3333 is in use, tell me or pick a free port)
   - volumes: persist /app/data via a named volume (e.g. matedrive-data:/app/data) or bind mount
   - environment: TZ=UTC (set to my server's local timezone)
   - If the compose file defines custom networks, attach matedrive to the same network as database.
4. Run `docker compose up -d matedrive` and verify container health plus `http://127.0.0.1:3333/api/health`.
5. (Optional hardening) If I approve, create a least-privilege PostgreSQL user `matedrive_ro` inside TeslaMate's PostgreSQL container with SELECT-only access on all TeslaMate tables (never altering TeslaMate tables).
6. Report the URL, initial password (`matedrive`), and the database hostname (usually `database`) + credentials to enter in the web setup wizard.
```

#### Option B: Deploy with a standalone `docker-compose.yml` (Decoupled from TeslaMate's folder)

```text
Please deploy MateDrive in its own standalone directory (e.g. ~/matedrive) with a dedicated docker-compose.yml without touching my existing TeslaMate files:
1. Use image `ghcr.io/exixia/matedrive:latest`, container_name `matedrive`, `restart: always`, ports `"3333:3333"`, persistent volume `./matedrive-data:/app/data`, and my local `TZ`.
2. Inspect how my existing TeslaMate PostgreSQL container is networked:
   - If MateDrive and TeslaMate are on the same host, prefer declaring TeslaMate's existing Docker network (`external: true`) in this standalone compose file so port 5432 stays private (use TeslaMate's DB container/service name as DB host);
   - If deployed on a separate host, note the LAN IP and port 5432 required to connect.
3. Start it with `docker compose up -d`, verify clean container logs and `http://127.0.0.1:3333/api/health`.
4. (Optional hardening) Without modifying TeslaMate's compose/config, run `scripts/setup-readonly-db.sh` (or equivalent SQL) against TeslaMate's PostgreSQL container to create a least-privilege `matedrive_ro` user that is 100% read-only on all TeslaMate tables.
5. Return the URL, initial password (`matedrive`), DB host, and read-only DB credentials for the web setup wizard.
```

### 3. Standalone Docker / Build from Source

```bash
docker run -d \
  --name matedrive \
  --restart always \
  -p 3333:3333 \
  -v matedrive-data:/app/data \
  -e TZ=UTC \
  ghcr.io/exixia/matedrive:latest
```

Build locally:

```bash
docker build -t matedrive:local .
```

### 4. Map Provider Configuration

- **Global Users (Default)**: Works immediately with **OpenStreetMap**—no API keys or accounts required.
- **Mainland China Users (Optional)**: Switch to **AMap (Gaode)** during setup or in **Settings → Map Provider** and provide your Web JS API Key, Security Key (`jscode`, proxied server-side via `/_AMapService/*`), and Web Service Key (for Chinese reverse geocoding).

### 5. Reverse Proxy (HTTPS)

If exposing MateDrive behind Nginx, Caddy, or Cloudflare, forward client IP and protocol headers so login rate-limiting and `Secure` cookies work properly:

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
```

## AI Agent Access (Read-Only API Tokens)

MateDrive includes built-in **multi-token read-only API authentication**, letting your AI agents, scripts, or mobile shortcuts safely query vehicle analytics without sharing your login password or exposing PostgreSQL directly:

1. Open **Settings → AI Agent Access** (collapsed by default), enter a label, and click **Create Token** to configure **expiration** (`24h` / `7d` / `30d` default / `90d` / `Never`), **vehicle scope** (on multi-car setups), and **3 privacy permission groups** (Base Stats only by default; Charging & Parking and Live Location & Trip Tracks are opt-in).
2. **Zero Plaintext at Rest**: Only the SHA-256 hash and masked suffix (`md_ro_••••XXXX`) are persisted; the full token is shown once upon creation, with automatic network-interruption reconciliation if plaintext delivery fails.
3. **In-Place Renewal, Pause & Confirmed Delete**: Renew or adjust expiration anytime without rotating the token string in your agents, pause immediately (`401`), or revoke via a confirmation modal with last-used tracking.
4. **One-Click Agent Prompt (Scope-Aware `/api/docs`)**: Click **Copy Agent Prompt (with Token)** right below the form; when agents call `GET <BASE_URL>/api/docs` (or `?format=json`), MateDrive dynamically tailors the spec to the token's granted scopes and vehicles, hides disabled endpoints, redacts live `place` on `/api/status` when location scope is off, and returns `403 SCOPE_FORBIDDEN` to stop blind probing.

Authenticate via `Authorization: Bearer <token>` (or `X-API-Key: <token>`):

```bash
curl -H "Authorization: Bearer md_ro_your_token" \
  "http://<your-host>:3333/api/docs"
```

- **Strict Read-Only Allowlist (`GET` / `HEAD` only, 16 endpoints)**: `/api/docs`, `/api/vehicles`, `/api/status`, `/api/daily`, `/api/charges`, `/api/charges/[id]`, `/api/trips`, `/api/trips/[id]`, `/api/trips/[id]/score`, `/api/parking`, `/api/updates`, `/api/analytics`, `/api/footprint`, `/api/battery-health`, `/api/recap`, `/api/geofences` (supports direct `?from=YYYY-MM-DD&to=YYYY-MM-DD` date filtering without requiring `preset=custom`, plus `?coord=gcj02|wgs84`).
- **3-Layer Write Lockdown**: Any request carrying an API token is forced onto the lowest-privilege read-only path (even if cookies are also present); all write methods (`POST`/`PUT`/`PATCH`/`DELETE`), settings/password/token-management routes, Demo-mode writes, and the AMap security proxy (`/_AMapService/*`) are rejected with `403`.

## Advanced Hardening: Least-Privilege PostgreSQL User (Database-Level Read-Only)

MateDrive never modifies any TeslaMate table and intentionally omits any database-role mutation logic from the web app. If you want **PostgreSQL kernel-level enforcement** guaranteeing zero writes to TeslaMate's original tables (**works identically whether MateDrive shares TeslaMate's Compose stack or runs in its own standalone `docker-compose.yml`**), create a dedicated `matedrive_ro` user inside **TeslaMate's PostgreSQL container**:

### Method 1: Automated One-Command Script (Recommended)

Run the bundled [scripts/setup-readonly-db.sh](scripts/setup-readonly-db.sh) on the host running TeslaMate's PostgreSQL container (auto-detects the Postgres container, generates a strong random password, grants least privileges, and self-verifies zero write permissions on TeslaMate tables):

```bash
# Default (recommended): 100% SELECT-only on all TeslaMate tables,
# keeping RW only on MateDrive's 3 helper tables if already present
bash scripts/setup-readonly-db.sh

# If multiple Postgres containers exist, specify the container explicitly:
bash scripts/setup-readonly-db.sh --container teslamate-database-1

# Extreme isolation: 100% SELECT-only across the entire DB (sets default_transaction_read_only = on)
bash scripts/setup-readonly-db.sh --strict-readonly
```

Then open **Settings → TeslaMate Database** in MateDrive, switch the username and password to `matedrive_ro`, click **Test Connection**, and **Save & Hot Reload**.

### Method 2: AI Agent Hardening Prompt (For Existing Standalone or Merged Deployments)

```text
Please harden my existing MateDrive PostgreSQL connection with a least-privilege read-only role (my MateDrive may be deployed in a standalone docker-compose.yml separate from TeslaMate):
1. Locate my running TeslaMate PostgreSQL container, DB name, and admin user. Do NOT modify TeslaMate's docker-compose.yml, configuration, or any original tables.
2. Inside that PostgreSQL container, create a dedicated user `matedrive_ro` with a random 24-char password:
   - Grant SELECT-only on all current and future tables in schema public (`ALTER DEFAULT PRIVILEGES`);
   - Only if MateDrive's 3 helper tables (`dashboard_settings`, `coordinate_addresses`, `trip_driving_scores`) already exist, grant RW strictly on those 3 tables (NEVER grant write privileges on any TeslaMate table).
3. Verify as `matedrive_ro` that SELECT on `cars` succeeds while INSERT/UPDATE/DELETE privileges on `cars`, `drives`, and `charging_processes` are all false.
4. Check if MateDrive and TeslaMate's PostgreSQL share a Docker network (for same-host standalone Compose, advise joining TeslaMate's `external` network so port 5432 stays private).
5. Return the generated username, password, and DB host so I can update them in MateDrive Settings → TeslaMate Database.
```

## Data Privacy & Security Architecture

- **No Separate Vehicle Database & Zero Cloud Telemetry**: All trips, charges, battery metrics, TPMS, and locations are queried live from your own TeslaMate PostgreSQL instance. Nothing is duplicated or sent to third-party servers.
- **100% Non-Intrusive to TeslaMate Tables**: MateDrive never writes to any TeslaMate table. It only maintains 3 lightweight helper tables in your PostgreSQL database (`dashboard_settings` for tariffs/overrides, `coordinate_addresses` for geocode cache, and `trip_driving_scores` for cached scores) — and even with `--strict-readonly` disabling those writes, the dashboard remains fully readable.
- **Zero Vehicle Data in `/app/data`**: The mounted volume stores only `.secret` (master key) and `config.json` (DB password & map keys encrypted with **AES-256-GCM**, salted login password hash, and **SHA-256** hashes of AI Agent tokens). In-memory LRU caches clear on container restart.
- **3-Layer Gateway Isolation**: Signed `HttpOnly` + `SameSite=Lax` session cookies, strict read-only gateway lockdown for API tokens (never escalated even if cookies are present), and server-side proxy injection for AMap security keys so secrets never touch the browser or agents.

## Environment Variables (All Optional)

Everything can be configured via the web UI and persisted in `/app/data`. Environment variables are only needed for automated deployments or bypassing the setup wizard:

| Variable | Default | Description |
| --- | --- | --- |
| `MATEDRIVE_DATA_DIR` | `/app/data` (container), `./data` (local) | Persistent config directory (`.secret` & `config.json`) |
| `DB_HOST` | — | TeslaMate PostgreSQL host (overrides local config & skips DB wizard) |
| `DB_PORT` | `5432` | PostgreSQL port |
| `DB_NAME` | `teslamate` | Database name |
| `DB_USER` | `teslamate` | Database user |
| `DB_PASSWORD` | — | Database password |
| `MATEDRIVE_PASSWORD` | `matedrive` (first boot) | Preset login password (skips forced initial password change) |
| `MATEDRIVE_SECRET` | Auto-generated & persisted | AES-256-GCM encryption & session signing key |
| `MATEDRIVE_GITHUB_REPO` | Constant in `lib/version.ts` | GitHub repository (`<owner>/<repo>`) for update checks |
| `BASE_PATH` / `NEXT_PUBLIC_BASE_PATH` | `""` (root `/`) | Optional subpath prefix for reverse proxies (e.g. `/matedrive`; leave unset for default root deployment) |
| `DEMO_MODE` / `NEXT_PUBLIC_DEMO_MODE` | `false` | Set to `true` to launch zero-database interactive Demo Mode with built-in multi-car mock data (ideal for Vercel / Cloudflare Pages public previews) |
| `ALLOWED_DEV_ORIGINS` | Auto-allows LAN IPv4 | Extra allowed origins in dev mode (comma-separated) |
| `TZ` | `UTC` | Container timezone |

## Local Development

```bash
npm install
npm run dev
```

Visit `http://localhost:3000`. If a local `.env` exists (see [.env.example](.env.example)), MateDrive connects directly and skips the onboarding wizard.

Verification commands:

```bash
npx tsc --noEmit
npm run lint
npm run build
```

## Project Structure

```text
.
├── app/
│   ├── (main)/                 # Primary tabs (Home / Charges / Analytics / Footprint), Settings & Charge Detail
│   ├── (trip)/trip/[id]/       # Trip detail & dual-engine route map
│   ├── login/                  # Single-password login page
│   ├── setup/                  # 2-step onboarding wizard (Password + DB & Map)
│   ├── amap-service/[...path]/ # Server-side AMap security key proxy
│   └── api/                    # Telemetry, auth, setup & version check APIs
├── components/                 # Navigation, vehicle paint renderer, charts, dual-engine maps, locale/unit context & UI primitives
├── hooks/                      # SWR data hooks, vehicle switcher & global date range
├── lib/                        # Encrypted config, dynamic PG pool, cache, TOU pricing, scoring, i18n & units
├── locales/                    # Lightweight JSON dictionaries (en.json / zh.json / zh-TW.json / de.json)
├── public/                     # Brand SVG logo, PWA icons, 2D vehicle artwork & Service Worker
├── scripts/setup-readonly-db.sh # One-command PostgreSQL least-privilege read-only user setup
├── docs/ARCHITECTURE.md        # Detailed architecture, caching & security boundaries
├── Dockerfile
└── docker-compose.yml
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for detailed architecture and security boundaries.

## License & Acknowledgments

- **License**: Released under the [MIT License](LICENSE). Copyright (c) 2026 **MateDrive Contributors (mima)**. See [NOTICE](NOTICE) for full copyright and attribution details.
- **Docker Image Notice**: All source code in this repository is 100% MIT-licensed and can be built as a pure Community Edition; official prebuilt `ghcr.io/exixia/matedrive` images additionally bundle proprietary Pro modules that require a valid offline License Key to unlock.
- **Brand & Logo Notice (All Rights Reserved)**: The MIT License applies to the source code only. The **MateDrive** / **MateDrive.app** names, custom logo, and brand visual assets are reserved by the project author (**not licensed under MIT**). Third-party forks, builds, or redistributions must use a distinct project name and icon to avoid confusion with the official release.
- **Acknowledgments**: Early foundational modules were inspired by [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard) (MIT License).
