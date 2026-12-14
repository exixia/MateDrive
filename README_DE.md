<div align="center">
  <img src="docs/screenshots/hero-banner-en.png" alt="MateDrive Hero Banner" width="100%" />
  <h1>MateDrive</h1>
  <p><strong>Ein minimalistisches, Mobile-First-Dashboard für selbst gehostetes <a href="https://github.com/teslamate-org/teslamate">TeslaMate</a>.</strong></p>
  <p><a href="README.md">English</a> · <a href="README_CN.md">简体中文</a> · <a href="README_TW.md">繁體中文</a> · <a href="README_DE.md">Deutsch</a></p>
  <p>
    <a href="https://matedrive.vercel.app"><img src="https://img.shields.io/badge/Live%20Demo-Jetzt%20testen-10B981?logo=vercel&logoColor=white" alt="Live Demo" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
    <a href="https://github.com/exixia/matedrive/pkgs/container/matedrive"><img src="https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED?logo=docker&logoColor=white" alt="Docker" /></a>
    <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-16-000000?logo=next.js&logoColor=white" alt="Next.js 16" /></a>
    <img src="https://img.shields.io/badge/TeslaMate%20DB-100%25%20Read--Only-10B981" alt="Read-Only DB" />
  </p>
  <p>🚀 <strong>Interaktive Live-Demo (ohne Datenbank):</strong> <a href="https://matedrive.vercel.app">Global (Vercel)</a> · <a href="https://matedrive.aimac.me">China-Mirror (Cloudflare)</a></p>
</div>

---

MateDrive verbindet sich direkt mit Ihrer bestehenden TeslaMate-PostgreSQL-Datenbank (**100 % lesend und nicht-invasiv gegenüber allen TeslaMate-Originaltabellen**). Im reduzierten, rahmenlosen Galerie-Design mit Hell-/Dunkelmodus und vollwertiger PWA-Unterstützung bietet es ein **Zero-`.env`-Deployment** mit 2-stufigem Web-Einrichtungsassistenten sowie **API-Key-freie Weltkarten** direkt ab dem Start.

> **Open-Source-Hinweis**: Grundlegend überarbeitet und erweitert auf Basis von [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard) (MIT-Lizenz). Aktualisiert auf Next.js 16 + React 19 mit komplett neu gestalteter mobiler UI/UX, lokaler verschlüsselter Zero-`.env`-Konfiguration, 2-stufigem Onboarding, dynamischer Fahrzeuglack-Darstellung, AC/DC-Ladeauswertung & Zeittarif-Abrechnung (TOU), Temperatur-Verbrauchs-Analyse, animierten Karten-Fluglinien & Heatmaps, Fahrten-Sortierung, Mehrsprachigkeit (EN / ZH / ZH-TW / DE), automatischer Einheiten-Lokalisierung, Dual-Karten-Engine, schlanker Update-Prüfung und vollwertigem PWA-Erlebnis.

## Screenshots

<p align="center">
  <img src="docs/screenshots/showcase-light-en.png" alt="MateDrive Mobile UI Showcase" width="100%" />
</p>

<details>
<summary><b>Einzelne Vollbild-Screenshots anzeigen (iPhone 14 Pro Viewport, anonymisiert)</b></summary>
<br />
<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/screenshots/en/01-home-light.png" alt="Startseite (Hell)" width="210" />
      <br />
      <sub><b>Startseite (Hell)</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/en/07-home-dark.png" alt="Startseite (Dunkel)" width="210" />
      <br />
      <sub><b>Startseite (Dunkel)</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/en/02-charges-light.png" alt="Ladeübersicht" width="210" />
      <br />
      <sub><b>Ladeübersicht</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/en/03-charge-detail-light.png" alt="Ladedetails & Zeittarif" width="210" />
      <br />
      <sub><b>Ladedetails &amp; Zeittarif</b></sub>
    </td>
  </tr>
</table>
<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/en/04-analytics-light.png" alt="Verbrauchs- & Fahrstilanalyse" width="210" />
      <br />
      <sub><b>Verbrauch &amp; Analyse</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/en/05-footprint-light.png" alt="Vollbild-Streckenkarte" width="210" />
      <br />
      <sub><b>Vollbild-Karte</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/en/06-trip-detail-light.png" alt="Fahrtdetails & Route" width="210" />
      <br />
      <sub><b>Fahrtdetails &amp; Route</b></sub>
    </td>
  </tr>
</table>
</details>

## Hauptfunktionen

- **Minimalistische Galerie-UI & Dual-Theme-PWA**: Rahmenloses Layout mit feinen Trennlinien sowie WCAG-AA-kalibriertem Hell- und Dunkelmodus. Unterstützt iOS-/Android-Startbildschirm-Installation mit angepasster Statusleistenfarbe und Offline-Fallback-Seite (sensible APIs und Login-Routen werden niemals zwischengespeichert).
- **Live-Fahrzeugübersicht & dynamische Lackierung**: Ordnet lokale 2D-Fahrzeugillustrationen anhand von TeslaMates `exterior_color` (inkl. neuer & älterer Lackcodes) und Modellinformationen mit mehrschichtiger Metallic-Darstellung zu. Enthält 5-stufige Batterieanzeige, Parkverlust-Anzeige, stille Reifendruck-Warnung (bei Normaldruck ausgeblendet, bei Unterdruck mit allen 4 Reifen ausklappbar) und Mehrfahrzeug-Wechsel.
- **Laden, Batteriezustand & Zeittarife (TOU)**: Globale Zeitraum-Auswertung für geladene Energie, Anzahl, Dauer und AC/DC-Verhältnis. Interaktive Zwei-Achsen-Kurven (Leistung/SoC), Geofence-basierte Strom-Zeittarife, manuelle Kostenerfassung sowie Degradationsverlauf aus Hoch-SoC-Ladevorgängen.
- **Temperatur- & Verbrauchsanalyse**: Filtert Kurzstreckenrauschen heraus und analysiert Durchschnittsverbrauch und Reichweitenquote über 6 Temperaturbereiche (`<-10 °C` bis `>30 °C`, automatisch in `°F` umgerechnet), kombiniert mit 4-Achsen-Fahrstil-Score und Zeitraum-Highlights.
- **Datenschutzfreundliche Share-Poster & Jahresrückblick**: Erstellt anonymisierte Fahrt-Poster und Jahresrückblick-Karten mit 3x-HD-PNG-Export sowie nativem mobilem Teilen (`navigator.share`, mit Download-Fallback am Desktop).
- **Dual-Karten-Engine (Kostenlose Weltkarte + AMap)**:
  - **Freie Weltkarte (Standard)**: Basiert auf Leaflet + OpenStreetMap mit automatischer Hell-/Dunkel-Darstellung — **kein API-Key erforderlich**;
  - **AMap / Gaode (optional für Festlandchina)**: Integrierte `WGS-84 → GCJ-02`-Isolierung und serverseitiger Security-Key-Proxy (`/_AMapService/*`);
  - Unterstützt **Städte-Ansicht** (animierte Fluglinien + Hub-Puls) und **Heatmap** (logarithmischer Städte-Glow + leuchtende Korridore) sowie eine ausklappbare Fahrtenliste mit SQL-Sortierung (Neueste / Längste / Älteste).
- **Mehrsprachigkeit & automatische Einheiten**: Nahtloser Wechsel zwischen `English`, `简体中文`, `繁體中文` und `Deutsch` ohne URL-Präfixe, inkl. automatischer Browser-Spracherkennung. Übernimmt Distanz- (`km`/`mi`), Temperatur- (`°C`/`°F`) und Reifendruckeinheiten (`bar`/`psi`) direkt aus TeslaMates `settings`-Tabelle, jederzeit überschreibbar samt Währungssymbol (`€` / `$` / `£` / `¥` / benutzerdefiniert) und 12h/24h-Format.
- **Zero-`.env`-Deployment & Sicherheit**:
  - Einfach `/app/data` einbinden und starten — keine `.env`-Datei erforderlich. Erzeugt beim ersten Start automatisch einen `.secret`-Schlüssel, erzwingt den Wechsel des Startpassworts `matedrive` und führt mit integriertem Verbindungstest und Hot-Reload durch die PostgreSQL-Einrichtung (ohne Container-Neustart);
  - Alle sensiblen Zugangsdaten werden mit **AES-256-GCM** verschlüsselt gespeichert;
  - Dezenter, ausblendbarer Update-Hinweis auf der Startseite bei neuen GitHub-Releases (6h Server-Cache, 3s Timeout mit lautlosem Fallback).

## Schnellstart

### 1. Docker Compose — Ohne `.env` (Empfohlen)

Fügen Sie den Dienst `matedrive` zu Ihrer bestehenden TeslaMate-`docker-compose.yml` hinzu (oder nutzen Sie die enthaltene [docker-compose.yml](docker-compose.yml)). Multi-Arch-Images (`amd64` / `arm64`) liegen auf GHCR bereit:

```yaml
services:
  matedrive:
    image: ghcr.io/exixia/matedrive:latest
    container_name: matedrive
    restart: always
    ports:
      - "3333:3333"
    volumes:
      # Named Volume oder Bind-Mount (z. B. ./matedrive-data:/app/data)
      - matedrive-data:/app/data
    environment:
      - TZ=Europe/Berlin

volumes:
  matedrive-data:
```

Container starten:

```bash
docker compose up -d
docker compose logs -f matedrive
```

**2-stufige Web-Ersteinrichtung:**
1. Öffnen Sie `http://<Ihr-Host>:3333` und melden Sie sich mit dem Standardpasswort `matedrive` an.
2. Legen Sie Ihr persönliches Passwort fest (erzwingt aus Sicherheitsgründen eine erneute Anmeldung).
3. Geben Sie Ihre TeslaMate-PostgreSQL-Daten ein (`database` als Host im selben Compose-Netzwerk; ansonsten die NAS-/Server-IP mit freigegebenem Port `5432`). Klicken Sie auf **Verbindung testen** und anschließend auf **Speichern & starten** — sofort aktiv.

> **Hinweis zur Persistenz**: Bewahren Sie das Volume/Verzeichnis `/app/data` stets auf (enthält den automatisch generierten `.secret`-Masterkey sowie die verschlüsselte `config.json`). Bei Container-Updates bleiben alle Einstellungen automatisch erhalten; der Entrypoint korrigiert Verzeichnisrechte für NAS-Bind-Mounts automatisch.

### 2. Standalone Docker / Aus dem Quellcode bauen

```bash
docker run -d \
  --name matedrive \
  --restart always \
  -p 3333:3333 \
  -v matedrive-data:/app/data \
  -e TZ=Europe/Berlin \
  ghcr.io/exixia/matedrive:latest
```

Lokal bauen:

```bash
docker build -t matedrive:local .
```

### 3. Kartenanbieter konfigurieren

- **Weltweit (Standard)**: Funktioniert sofort mit **OpenStreetMap** — ohne API-Keys oder Konto.
- **Festlandchina (Optional)**: Wechseln Sie während der Einrichtung oder unter **Einstellungen → Kartenanbieter** zu **AMap (Gaode)** und hinterlegen Sie Ihren Web JS API Key, Security Key (`jscode`, serverseitig über `/_AMapService/*` weitergeleitet) sowie Web Service Key.

### 4. Reverse Proxy (HTTPS)

Wenn MateDrive hinter Nginx, Caddy oder Cloudflare betrieben wird, leiten Sie Client-IP und Protokoll-Header weiter, damit Login-Rate-Limiting und `Secure`-Cookies zuverlässig funktionieren:

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
```

## Umgebungsvariablen (Alle optional)

Alle Einstellungen lassen sich über die Web-Oberfläche verwalten und in `/app/data` speichern. Umgebungsvariablen werden nur für automatisierte Deployments oder zum Überspringen des Assistenten benötigt:

| Variable | Standard | Beschreibung |
| --- | --- | --- |
| `MATEDRIVE_DATA_DIR` | `/app/data` (Container), `./data` (lokal) | Persistentes Konfigurationsverzeichnis (`.secret` & `config.json`) |
| `DB_HOST` | — | TeslaMate-PostgreSQL-Host (überschreibt lokale Konfiguration & überspringt DB-Assistent) |
| `DB_PORT` | `5432` | PostgreSQL-Port |
| `DB_NAME` | `teslamate` | Datenbankname |
| `DB_USER` | `teslamate` | Datenbankbenutzer |
| `DB_PASSWORD` | — | Datenbankpasswort |
| `MATEDRIVE_PASSWORD` | `matedrive` (Erststart) | Voreingestelltes Login-Passwort (überspringt erzwungenen Passwortwechsel) |
| `MATEDRIVE_SECRET` | Automatisch generiert & gespeichert | AES-256-GCM-Verschlüsselungs- & Session-Signaturschlüssel |
| `MATEDRIVE_GITHUB_REPO` | Konstante in `lib/version.ts` | GitHub-Repository (`<owner>/<repo>`) für Update-Prüfungen |
| `BASE_PATH` / `NEXT_PUBLIC_BASE_PATH` | `""` (Stammpfad `/`) | Optionaler Subpfad-Präfix für Reverse-Proxies (z. B. `/matedrive`), muss zur Build- und Laufzeit übereinstimmen |
| `DEMO_MODE` / `NEXT_PUBLIC_DEMO_MODE` | `false` | Auf `true` setzen für den datenbankfreien interaktiven Demo-Modus (ideal für öffentliche Vorschauen auf Vercel) |
| `ALLOWED_DEV_ORIGINS` | Erlaubt LAN-IPv4 automatisch | Zusätzliche erlaubte Origins im Dev-Modus (kommagetrennt) |
| `TZ` | `Europe/Berlin` | Container-Zeitzone |

## Lokale Entwicklung

```bash
npm install
npm run dev
```

Öffnen Sie `http://localhost:3000`. Wenn eine lokale `.env`-Datei vorhanden ist (siehe [.env.example](.env.example)), verbindet sich MateDrive direkt und überspringt den Einrichtungsassistenten.

Prüfbefehle:

```bash
npx tsc --noEmit
npm run lint
npm run build
```

## Projektstruktur

```text
.
├── app/
│   ├── (main)/                 # Haupt-Tabs (Start / Laden / Analyse / Karte), Einstellungen & Ladedetails
│   ├── (trip)/trip/[id]/       # Fahrtdetails & Dual-Engine-Streckenkarte
│   ├── login/                  # Einzelpasswort-Login
│   ├── setup/                  # 2-stufiger Einrichtungsassistent (Passwort + DB & Karte)
│   ├── amap-service/[...path]/ # Serverseitiger AMap-Security-Key-Proxy
│   └── api/                    # Telemetrie-, Auth-, Setup- & Update-APIs
├── components/                 # Navigation, Fahrzeuglack-Renderer, Diagramme, Karten, i18n/Einheiten & UI-Bausteine
├── hooks/                      # SWR-Daten-Hooks, Fahrzeugauswahl & globaler Zeitraum
├── lib/                        # Verschlüsselte Konfiguration, dynamischer PG-Pool, Cache, Zeittarife, Score, i18n & Einheiten
├── locales/                    # Schlanke JSON-Wörterbücher (en.json / zh.json / zh-TW.json / de.json)
├── public/                     # Marken-SVG-Logo, PWA-Icons, 2D-Fahrzeuggrafiken & Service Worker
├── docs/ARCHITECTURE.md        # Detaillierte Architektur-, Cache- & Sicherheitsdokumentation
├── Dockerfile
└── docker-compose.yml
```

Weitere Details zu Architektur, Caching und Sicherheitsgrenzen finden Sie in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Lizenz & Danksagungen

- **Lizenz**: Veröffentlicht unter der [MIT-Lizenz](LICENSE). Copyright (c) 2026 **MateDrive Contributors (mima)**. Vollständige Urheberrechts- und Herkunftshinweise finden Sie in [NOTICE](NOTICE).
- **Markenhinweis**: Der Name **MateDrive** und das benutzerdefinierte Logo sind dem offiziellen Projekt vorbehalten. Wenn Sie eine modifizierte Version forken oder weiterverbreiten, verwenden Sie bitte einen eigenen Projektnamen und ein eigenes Icon, um Verwechslungen mit der offiziellen Version zu vermeiden.
- **Danksagungen**: Frühe grundlegende Module wurden von [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard) (MIT-Lizenz) inspiriert.

