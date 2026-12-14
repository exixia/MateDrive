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

MateDrive connects directly to your existing TeslaMate PostgreSQL database (**100% read-only and non-intrusive to TeslaMate tables**). Built with a clean, frameless gallery aesthetic, light/dark themes, and full PWA support, it offers **zero-`.env` deployment** with a 2-step web setup wizard and **API-key-free global maps** out of the box.

> **Open-Source Attribution**: Deeply refactored and expanded from [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard) (MIT License). Upgraded to Next.js 16 + React 19 with completely redesigned mobile UI/UX, zero-`.env` local encrypted configuration, 2-step onboarding, dynamic vehicle paint rendering, AC/DC charging breakdown & time-of-use (TOU) electricity pricing, temperature-efficiency analytics, animated footprint arcs & heatmaps, bilingual i18n, automatic unit localization, dual map engines, lightweight update notifications, and full PWA experience.

## Screenshots

<table>
  <tr>
    <td align="center" width="20%">
      <img src="docs/screenshots/en/home.png" alt="Minimalist Home" width="180" />
      <br />
      <sub><b>Home</b></sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/screenshots/en/drive-detail.png" alt="Trip Detail & Elevation Silhouette" width="180" />
      <br />
      <sub><b>Trip Detail</b></sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/screenshots/en/charging.png" alt="Charging Dual-Axis Curve" width="180" />
      <br />
      <sub><b>Charging Curve</b></sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/screenshots/en/analytics.png" alt="Temperature & Efficiency Analytics" width="180" />
      <br />
      <sub><b>Analytics</b></sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/screenshots/en/footprint.png" alt="Footprint Map" width="180" />
      <br />
      <sub><b>Footprint Map</b></sub>
    </td>
  </tr>
</table>

## Key Features

- **Minimalist Gallery UI & Dual-Theme PWA**: Frameless layout separated by hairline dividers with WCAG AA calibrated light and dark themes. Supports iOS/Android home screen installation with synchronized status bar colors and an offline fallback page (sensitive APIs and auth routes are never cached).
- **Live Vehicle Overview & Dynamic Paint**: Matches local 2D vehicle artwork to TeslaMate's `exterior_color` and model data with layered metallic paint shading. Includes a 5-segment color-coded battery bar, current parking drain indicator, silent low-TPMS alert (hidden when normal, expands all 4 tires when low), and multi-vehicle switching.
- **Charging, Battery Health & TOU Pricing**: Global period summaries for total energy added, session count, duration, and AC/DC split. Upgraded Charge Detail dual-axis curves combine a smoothed green power curve with a warm amber solid SoC line and dual cursor dots. The **Battery Health** sub-tab estimates 100% full-range benchmarks and degradation trends strictly read-only from high-SoC (`≥65%`) charging samples (with `charges` fallback, 95th-percentile baseline, and 7-sample median).
- **Trip Detail & Temperature-Efficiency Analytics**: Trip details feature a high-contrast amber-hatched battery consumption bar and an upgraded dual-axis chart pairing a soft warm-amber elevation terrain silhouette with a crisp blue speed line. Analytics filters short-trip noise across 6 temperature bands (`<-10°C` to `>30°C`, auto-converted for `°F`) with soft gallery column highlights, 4-axis driving scores, and period highlights.
- **Privacy-First Share Posters (3x Retina + Native Mobile Share)**: Generate crisp 3x+ Retina PNG posters for individual trips and annual recaps (`document.fonts.ready` synchronized) with 4 gallery templates and address/time privacy toggles. Prioritizes native `navigator.share` file sharing on iOS/Android for one-tap Save Image or messaging, with silent download fallback on desktop.
- **Dual Map Engines (Global Keyless + AMap)**:
  - **Global Free Map (Default)**: Powered by Leaflet + OpenStreetMap with automatic light/dark theme styling — **zero API key required**;
  - **AMap / Gaode (Optional for Mainland China)**: Built-in `WGS-84 → GCJ-02` isolation and server-side security key proxy (`/_AMapService/*`);
  - Supports both **City Footprints** (animated flight arcs + hub pulse) and **Trajectory Heatmap** (logarithmic city glow + amber corridor lines), plus an expandable trip drawer.
- **Multi-Language i18n & Smart Unit Localization**: Seamless switching between `English`, `简体中文`, `繁體中文`, and `Deutsch` without URL prefixes, with instant browser language detection. Automatically inherits distance (`km` / `mi`), temperature (`°C` / `°F`), and tire pressure (`bar` / `psi`) units from TeslaMate's `settings` table, with manual overrides in Settings alongside currency symbols (`$` / `€` / `£` / `¥` / `NT$` / custom) and 12h/24h time formats.
- **Zero-`.env` Deployment & Security**:
  - Mount `/app/data` and start immediately—no `.env` file needed. Generates a local `.secret` key on first boot, enforces password change from the initial `matedrive` password, and guides you through PostgreSQL setup with built-in connection testing and hot-reload (no container restart needed);
  - All sensitive credentials are encrypted at rest with **AES-256-GCM**;
  - Subtle, dismissible update pill on the home screen when a newer GitHub release is available (1-hour server cache with resilient GitHub API → `HEAD /releases/latest` redirect → jsDelivr CDN fallback).

## Quick Start

### 1. Docker Compose — Zero `.env` or Read-Only `DATABASE_URL` (Recommended)

Use the standalone [docker-compose.example.yml](docker-compose.example.yml) to attach directly to your existing TeslaMate `teslamate_default` network (or add `matedrive` to your TeslaMate [docker-compose.yml](docker-compose.yml)). Multi-arch images (`amd64` / `arm64`) are published to GHCR:

```bash
cp docker-compose.example.yml docker-compose.yml
# Edit DATABASE_URL (recommended: use a read-only PostgreSQL user) or comment it out to use the web wizard
docker compose up -d
docker compose logs -f matedrive
```

> **Read-Only Database Tip**: MateDrive never writes to TeslaMate core tables. For extra peace of mind, create a dedicated read-only PostgreSQL role (`GRANT SELECT ON ALL TABLES IN SCHEMA public TO teslamate_ro;`) and pass it via `DATABASE_URL`.

**First-Time 2-Step Web Setup:**
1. Open `http://<your-host>:3333` and sign in with the default initial password `matedrive`.
2. Set your personal password (forces re-login for security).
3. Enter your TeslaMate PostgreSQL credentials (use `database` as host if sharing TeslaMate's Compose network; otherwise use your NAS/server IP with port `5432` exposed). Click **Test Connection**, then **Save & Launch** — takes effect immediately.

> **Persistence Note**: Always preserve the `/app/data` volume/directory (stores the auto-generated `.secret` master key and encrypted `config.json`). Container upgrades preserve all settings automatically, and the entrypoint handles directory permissions automatically for NAS bind mounts.

### 2. Standalone Docker / Build from Source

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

### 3. Map Provider Configuration

- **Global Users (Default)**: Works immediately with **OpenStreetMap**—no API keys or accounts required.
- **Mainland China Users (Optional)**: Switch to **AMap (Gaode)** during setup or in **Settings → Map Provider** and provide your Web JS API Key, Security Key (`jscode`, proxied server-side via `/_AMapService/*`), and Web Service Key (for Chinese reverse geocoding).

### 4. Reverse Proxy (HTTPS)

If exposing MateDrive behind Nginx, Caddy, or Cloudflare, forward client IP and protocol headers so login rate-limiting and `Secure` cookies work properly:

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
```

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
├── docs/ARCHITECTURE.md        # Detailed architecture, caching & security boundaries
├── Dockerfile
└── docker-compose.yml
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for detailed architecture and security boundaries.

## License & Acknowledgments

- **License**: Released under the [MIT License](LICENSE). Copyright (c) 2026 **MateDrive Contributors (mima)**. See [NOTICE](NOTICE) for full copyright and attribution details.
- **Brand Notice**: The **MateDrive** name and custom logo are reserved for the official project. If you fork or redistribute a modified version, please use a distinct project name and icon to avoid confusion with the official release.
- **Acknowledgments**: Early foundational modules were inspired by [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard) (MIT License).
