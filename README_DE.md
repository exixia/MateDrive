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

MateDrive verbindet sich direkt mit Ihrer bestehenden TeslaMate-PostgreSQL-Datenbank (**100 % lesend gegenüber allen TeslaMate-Originaltabellen — keine eigene Fahrzeugdatenbank**). Im reduzierten, rahmenlosen Galerie-Design mit Hell-/Dunkelmodus und vollwertiger PWA-Unterstützung bietet es **nativen Nur-Lese-API-Zugang für KI-Agenten (16 Endpunkte + Live-`/api/docs`)**, ein **Zero-`.env`-Deployment** mit 2-stufigem Web-Assistenten, **4 Sprachen** (`English` / `简体中文` / `繁體中文` / `Deutsch`) sowie **API-Key-freie Weltkarten** direkt ab dem Start.

> **Open-Source-Hinweis**: Grundlegend überarbeitet und erweitert auf Basis von [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard) (MIT-Lizenz). Aktualisiert auf Next.js 16 + React 19 mit komplett neu gestalteter mobiler UI/UX, Multi-Token-KI-Agent-API & Live-`/api/docs`, lokaler verschlüsselter Zero-`.env`-Konfiguration, 2-stufigem Onboarding, dynamischer Fahrzeuglack-Darstellung, AC/DC-Ladeauswertung & Zeittarif-Abrechnung (TOU), Temperatur-Verbrauchs-Analyse, Provinz-Fokus & animierten Karten-Fluglinien/Heatmaps, 4 Sprachen (EN / ZH / ZH-TW / DE), automatischer Einheiten-Lokalisierung, 4 datenschutzfreundlichen Poster-Vorlagen, Dual-Karten-Engine, schlanker Update-Prüfung und vollwertigem PWA-Erlebnis.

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

- **Nativer KI-Agent-Zugriff (`/api/docs` Self-Discovery & Datenschutz-Gruppen)**: Erstellen Sie unter **Einstellungen → KI-Agent-Zugriff** bis zu 10 benannte Nur-Lese-Tokens (nur SHA-256-Hash gespeichert) mit **Minimalprinzip-Standard (nur Basis-Statistiken)**, optionalen Gruppen für Laden/Parken sowie Standort/Fahrten, Fahrzeug-Auswahl bei mehreren Autos, wählbarer Laufzeit (`24 Std.` / `7 T.` / `30 T.` Standard / `90 T.` / `Unbegrenzt`) und direkter Verlängerung ohne Token-Wechsel. Bietet **16 strikte `GET`-Endpunkte** samt dynamisch gefilterter Live-Doku unter `GET /api/docs`.
- **Minimalistische Galerie-UI & Dual-Theme-PWA**: Rahmenloses Layout mit feinen Trennlinien sowie WCAG-AA-kalibriertem Hell- und Dunkelmodus. Sofortiger Start per lokalem Snapshot, Startbildschirm-Installation und Offline-Fallback-Seite (sensible APIs werden nie gecacht).
- **Live-Fahrzeugübersicht & dynamische Lackierung**: Lokale 2D-Fahrzeugillustrationen mit 65-stufiger Metallic-Lackierung und realistischem Perspektiv-Schatten, 5-stufiger Batterieanzeige, Parkverlust-Anzeige, stiller Reifendruck-Warnung und Mehrfahrzeug-Wechsel.
- **Laden, Batteriezustand & Zeittarife (TOU)**: Globale Zeitraum-Auswertung, glatte monotone kubische Leistungs-/SoC-Kurven mit Peak-Markierung, Geofence-Zeittarife, manuelle Kostenerfassung, ehrliche Trennung bepreister/unbepreister Ladevorgänge sowie Degradationsverlauf.
- **Temperatur- & Verbrauchsanalyse**: Filtert Kurzstreckenrauschen heraus und analysiert 6 Temperaturbereiche (`<-10 °C` bis `>30 °C`), 4-Achsen-Fahrstil-Score und Zeitraum-Highlights.
- **4 Datenschutz-Poster & Jahresrückblick**: 4 rahmenlose Vorlagen (Reiseposter, Galerie, Dunkle Telemetrie, Minimal-Journal) mit Karte-/Adress-/Zeit-Anonymisierung, 3x-HD-PNG-Export und nativem mobilem Teilen.
- **Dual-Karten-Engine (Kostenlose Weltkarte + AMap)**:
  - **Freie Weltkarte (Standard)**: Leaflet + OpenStreetMap mit automatischer Hell-/Dunkel-Darstellung — **kein API-Key erforderlich**;
  - **AMap / Gaode (optional für Festlandchina)**: `WGS-84 → GCJ-02`-Isolierung und serverseitiger Security-Key-Proxy (`/_AMapService/*`);
  - **Städte-Ansicht**, **Heatmap**, Provinz-Fokus-Filterung und ausklappbare Fahrtenliste.
- **4 Sprachen & automatische Einheiten**: Nahtloser Wechsel zwischen `English`, `简体中文`, `繁體中文` und `Deutsch`; Einheiten werden aus TeslaMates `settings`-Tabelle übernommen und lassen sich überschreiben.
- **Zero-`.env`-Deployment & 3-stufige Sicherheit**: `/app/data` mounten und starten; automatischer `.secret`-Schlüssel, erzwungener Passwortwechsel, **AES-256-GCM**-Verschlüsselung und stille Update-Prüfung alle 6 Stunden.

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

### 2. Deployment per KI-Agent (Prompt zum Kopieren)

Wenn Sie `docker-compose.yml` nicht selbst bearbeiten möchten, kopieren Sie einfach den passenden Prompt für Ihren KI-Agenten (z. B. Claude Code, Codex, OpenClaw oder Cursor):

#### Option A: In bestehende TeslaMate-`docker-compose.yml` integrieren (Empfohlen — Port 5432 bleibt privat)

```text
Bitte integriere MateDrive in meinen bestehenden TeslaMate-Docker-Compose-Stack:
1. Finde meine bestehende TeslaMate docker-compose.yml (oder compose.yml) und erstelle vorab ein Backup.
2. Ändere die bestehenden Dienste teslamate, database, grafana, mosquitto und deren Volumes NICHT.
3. Füge den neuen Dienst matedrive hinzu:
   - image: ghcr.io/exixia/matedrive:latest
   - container_name: matedrive
   - restart: always
   - ports: "3333:3333" (falls belegt, melde es oder schlage einen freien Port vor)
   - volumes: persistentes Volume oder Bind-Mount nach /app/data (z. B. matedrive-data:/app/data)
   - environment: TZ=Europe/Berlin
   - Falls benutzerdefinierte Netzwerke existieren, verbinde matedrive mit demselben Netzwerk wie database.
4. Starte per `docker compose up -d matedrive` und prüfe Container-Status sowie `http://127.0.0.1:3333/api/health`.
5. (Optionale Härtung) Falls ich zustimme, lege im TeslaMate-PostgreSQL-Container den Minimalrechte-Benutzer `matedrive_ro` an (nur SELECT auf alle TeslaMate-Tabellen, keine Änderungen an Originaltabellen).
6. Nenne mir anschließend URL, Startpasswort (`matedrive`), DB-Hostnamen (meist `database`) und Zugangsdaten für den Web-Assistenten.
```

#### Option B: Eigenständige `docker-compose.yml` (Unabhängig vom TeslaMate-Ordner)

```text
Bitte deploye MateDrive in einem eigenen Verzeichnis (z. B. ~/matedrive) mit einer separaten docker-compose.yml, ohne meine TeslaMate-Dateien anzufassen:
1. Image `ghcr.io/exixia/matedrive:latest`, container_name `matedrive`, `restart: always`, Port `"3333:3333"`, Volume `./matedrive-data:/app/data`, Zeitzone `TZ=Europe/Berlin`.
2. Prüfe das Netzwerk meines TeslaMate-PostgreSQL-Containers:
   - Auf demselben Host bevorzugt Beitritt zum bestehenden Docker-Netzwerk (`external: true`), sodass Port 5432 privat bleibt (DB-Host ist der TeslaMate-DB-Container-/Dienstname);
   - Bei getrenntem Host gib die benötigte LAN-IP mit Port 5432 an.
3. Starte mit `docker compose up -d`, prüfe Logs sowie `http://127.0.0.1:3333/api/health`.
4. (Optionale Härtung) Führe ohne Änderung an der TeslaMate-Konfiguration `scripts/setup-readonly-db.sh` (oder das entsprechende SQL) im TeslaMate-PostgreSQL-Container aus, um den strikt lesenden Benutzer `matedrive_ro` anzulegen.
5. Gib mir URL, Startpasswort (`matedrive`), DB-Host und die Nur-Lese-Zugangsdaten für den Web-Assistenten zurück.
```

### 3. Standalone Docker / Aus dem Quellcode bauen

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

### 4. Kartenanbieter konfigurieren

- **Weltweit (Standard)**: Funktioniert sofort mit **OpenStreetMap** — ohne API-Keys oder Konto.
- **Festlandchina (Optional)**: Wechseln Sie während der Einrichtung oder unter **Einstellungen → Kartenanbieter** zu **AMap (Gaode)** und hinterlegen Sie Ihren Web JS API Key, Security Key (`jscode`, serverseitig über `/_AMapService/*` weitergeleitet) sowie Web Service Key.

### 5. Reverse Proxy (HTTPS)

Wenn MateDrive hinter Nginx, Caddy oder Cloudflare betrieben wird, leiten Sie Client-IP und Protokoll-Header weiter, damit Login-Rate-Limiting und `Secure`-Cookies zuverlässig funktionieren:

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
```

## KI-Agent-Zugriff (Nur-Lese-API-Tokens)

MateDrive bietet **Multi-Token-Nur-Lese-Authentifizierung**, damit KI-Agenten, Skripte oder Kurzbefehle Fahrzeugdaten sicher analysieren können — ohne Ihr Login-Passwort oder einen direkten PostgreSQL-Zugang preiszugeben:

1. Öffnen Sie **Einstellungen → KI-Agent-Zugriff** (standardmäßig eingeklappt), geben Sie einen Namen ein und wählen Sie im Dialog **Gültigkeit** (`24 Std.` / `7 T.` / `30 T.` Standard / `90 T.` / `Unbegrenzt`), **freigegebene Fahrzeuge** (bei mehreren Autos) und **3 Datenschutz-Gruppen** (Standard: nur Basis-Statistiken; Laden/Parken und Standort/Fahrten sind optional).
2. **Kein Klartext auf der Festplatte**: Gespeichert werden ausschließlich SHA-256-Hash und Maske (`md_ro_••••XXXX`); bei Netzwerkabbruch prüft die Oberfläche automatisch, ob ein unzugestelltes Token erstellt wurde, und bietet direkten Widerruf an.
3. **Verlängern / Pausieren / Bestätigt löschen**: Laufzeit jederzeit direkt verlängern (ohne das Token in Ihren Agenten neu einzutragen), sofort pausieren (`401`) oder per Bestätigungsdialog dauerhaft löschen.
4. **1-Klick-Agent-Prompt (dynamisches `/api/docs`)**: `GET <BASE_URL>/api/docs` (auch `?format=json`) passt sich automatisch den Berechtigungen des Tokens an, blendet deaktivierte Routen aus, anonymisiert `place` in `/api/status` ohne Standort-Freigabe und liefert `403 SCOPE_FORBIDDEN`.

Authentifizierung via `Authorization: Bearer <token>` (oder `X-API-Key: <token>`):

```bash
curl -H "Authorization: Bearer md_ro_your_token" \
  "http://<Ihr-Host>:3333/api/docs"
```

- **Strikte Nur-Lese-Allowlist (nur `GET` / `HEAD`, 16 Endpunkte)**: `/api/docs`, `/api/vehicles`, `/api/status`, `/api/daily`, `/api/charges`, `/api/charges/[id]`, `/api/trips`, `/api/trips/[id]`, `/api/trips/[id]/score`, `/api/parking`, `/api/updates`, `/api/analytics`, `/api/footprint`, `/api/battery-health`, `/api/recap`, `/api/geofences` (unterstützt direkte `?from=YYYY-MM-DD&to=YYYY-MM-DD`-Filterung ohne `preset=custom` sowie `?coord=gcj02|wgs84`).
- **3-stufiger Schreibschutz**: Anfragen mit API-Token laufen zwingend im minimalen Nur-Lese-Pfad (selbst bei vorhandenen Cookies); alle Schreibmethoden (`POST`/`PUT`/`PATCH`/`DELETE`), Einstellungs-/Passwort-/Token-Endpunkte, Demo-Schreibzugriffe sowie der AMap-Proxy (`/_AMapService/*`) werden mit `403` abgelehnt.

## Erweiterte Härtung: PostgreSQL-Minimalrechte-Benutzer (Datenbank-Nur-Lese-Schutz)

MateDrive verändert keinerlei TeslaMate-Tabellen und enthält bewusst keine Logik zur Änderung von Datenbankrollen in der Web-App. Wenn Sie **auf PostgreSQL-Kernel-Ebene** jegliches Schreiben in TeslaMate-Originaltabellen ausschließen möchten (**funktioniert identisch bei integriertem oder eigenständigem `docker-compose.yml`**), legen Sie im **TeslaMate-PostgreSQL-Container** den dedizierten Benutzer `matedrive_ro` an:

### Methode 1: Automatisiertes 1-Befehl-Skript (Empfohlen)

Führen Sie das mitgelieferte Skript [scripts/setup-readonly-db.sh](scripts/setup-readonly-db.sh) auf dem Host des TeslaMate-PostgreSQL-Containers aus (erkennt den Container automatisch, erzeugt ein starkes Zufallspasswort, setzt Minimalrechte und prüft den Schreibschutz):

```bash
# Standard (empfohlen): 100 % SELECT-only auf alle TeslaMate-Tabellen,
# Schreibrechte nur auf die 3 MateDrive-Hilfstabellen (falls vorhanden)
bash scripts/setup-readonly-db.sh

# Bei mehreren Postgres-Containern explizit angeben:
bash scripts/setup-readonly-db.sh --container teslamate-database-1

# Striktes Nur-Lese-Limit für die gesamte DB (default_transaction_read_only = on):
bash scripts/setup-readonly-db.sh --strict-readonly
```

Tragen Sie anschließend unter **Einstellungen → TeslaMate-Datenbank** den Benutzer `matedrive_ro` samt Passwort ein, testen Sie die Verbindung und speichern Sie per Hot Reload.

### Methode 2: KI-Agent-Prompt zur Datenbank-Härtung (Für bestehende Standalone- oder Compose-Setups)

```text
Bitte härte meine bestehende MateDrive-PostgreSQL-Verbindung mit einem Minimalrechte-Nur-Lese-Benutzer (MateDrive läuft ggf. in einer separaten docker-compose.yml getrennt von TeslaMate):
1. Finde meinen laufenden TeslaMate-PostgreSQL-Container, DB-Namen und Admin-Benutzer. Ändere weder TeslaMates docker-compose.yml noch Konfiguration oder Originaltabellen.
2. Lege in diesem PostgreSQL-Container den dedizierten Benutzer `matedrive_ro` mit einem zufälligen 24-Zeichen-Passwort an:
   - Gewähre ausschließlich SELECT auf alle bestehenden und künftigen Tabellen im Schema public (`ALTER DEFAULT PRIVILEGES`);
   - Nur falls MateDrives 3 Hilfstabellen (`dashboard_settings`, `coordinate_addresses`, `trip_driving_scores`) bereits existieren, gewähre Lese-/Schreibrechte strikt auf diese 3 Tabellen (NIEMALS Schreibrechte auf TeslaMate-Tabellen).
3. Prüfe als `matedrive_ro`, dass SELECT auf `cars` funktioniert und INSERT/UPDATE/DELETE auf `cars`, `drives` und `charging_processes` sämtlich false sind.
4. Prüfe, ob MateDrive und TeslaMate-PostgreSQL ein Docker-Netzwerk teilen (bei eigenständigem Compose auf demselben Host empfiehl den Beitritt zum `external`-Netzwerk, damit Port 5432 privat bleibt).
5. Gib mir Benutzername, Passwort und DB-Host zurück, damit ich sie unter Einstellungen → TeslaMate-Datenbank per Hot Reload übernehmen kann.
```

## Datenschutz & Sicherheitsarchitektur

- **Keine eigene Fahrzeugdatenbank & keine Cloud-Telemetrie**: Alle Fahrten, Ladevorgänge, Akkudaten, Reifendrücke und Standorte werden direkt aus Ihrer eigenen TeslaMate-PostgreSQL-Datenbank gelesen — nichts wird kopiert oder an Dritte übertragen.
- **100 % nicht-invasiv für TeslaMate-Tabellen**: MateDrive schreibt niemals in TeslaMate-Originaltabellen und pflegt lediglich 3 schlanke Hilfstabellen (`dashboard_settings`, `coordinate_addresses`, `trip_driving_scores`) — selbst bei `--strict-readonly` bleibt das Dashboard voll lesbar.
- **Keine Fahrzeugdaten in `/app/data`**: Das Volume enthält ausschließlich `.secret` und `config.json` (DB-Passwort & Karten-Keys per **AES-256-GCM** verschlüsselt, gesalzener Passwort-Hash, **SHA-256**-Hashes der API-Tokens). Speicher-Caches werden beim Neustart geleert.
- **3-stufige Gateway-Isolation**: Signierte `HttpOnly` + `SameSite=Lax`-Cookies, strikter Nur-Lese-Pfad für API-Tokens (keine Rechteausweitung trotz Cookies) sowie serverseitige Proxy-Injektion für AMap-Sicherheitsschlüssel.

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
├── scripts/setup-readonly-db.sh # 1-Befehl-Skript für PostgreSQL-Minimalrechte-Benutzer
├── docs/ARCHITECTURE.md        # Detaillierte Architektur-, Cache- & Sicherheitsdokumentation
├── Dockerfile
└── docker-compose.yml
```

Weitere Details zu Architektur, Caching und Sicherheitsgrenzen finden Sie in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Lizenz & Danksagungen

- **Lizenz**: Veröffentlicht unter der [MIT-Lizenz](LICENSE). Copyright (c) 2026 **MateDrive Contributors (mima)**. Vollständige Urheberrechts- und Herkunftshinweise finden Sie in [NOTICE](NOTICE).
- **Hinweis zum Docker-Image**: Der gesamte Quellcode in diesem Repository steht zu 100 % unter der MIT-Lizenz und lässt sich als reine Community Edition selbst bauen; offizielle vorgefertigte `ghcr.io/exixia/matedrive`-Images enthalten zusätzlich proprietäre Pro-Module, die per Offline-Lizenzschlüssel freigeschaltet werden.
- **Marken- & Logo-Hinweis (Alle Rechte vorbehalten)**: Die MIT-Lizenz gilt ausschließlich für den Quellcode. Die Namen **MateDrive** / **MateDrive.app**, das benutzerdefinierte Logo sowie Marken-Grafiken sind dem Projektautor vorbehalten (**nicht unter der MIT-Lizenz lizenziert**). Forks, eigene Builds oder Weiterverbreitungen müssen einen eigenen Projektnamen und ein eigenes Icon verwenden, um Verwechslungen mit der offiziellen Version auszuschließen.
- **Danksagungen**: Frühe grundlegende Module wurden von [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard) (MIT-Lizenz) inspiriert.

