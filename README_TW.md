<div align="center">
  <img src="docs/screenshots/hero-banner-cn.png" alt="MateDrive Hero Banner" width="100%" />
  <h1>MateDrive</h1>
  <p><strong>專為自架 <a href="https://github.com/teslamate-org/teslamate">TeslaMate</a> 打造的極簡行動端輔助儀表板。</strong></p>
  <p><a href="README.md">English</a> · <a href="README_CN.md">简体中文</a> · <a href="README_TW.md">繁體中文</a> · <a href="README_DE.md">Deutsch</a></p>
  <p>
    <a href="https://matedrive.vercel.app"><img src="https://img.shields.io/badge/%E7%B7%9A%E4%B8%8A%E6%BC%94%E7%A4%BA-Live%20Demo-10B981?logo=vercel&logoColor=white" alt="線上演示" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
    <a href="https://github.com/exixia/matedrive/pkgs/container/matedrive"><img src="https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED?logo=docker&logoColor=white" alt="Docker" /></a>
    <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-16-000000?logo=next.js&logoColor=white" alt="Next.js 16" /></a>
    <img src="https://img.shields.io/badge/TeslaMate%20DB-100%25%20唯讀零侵入-10B981" alt="Read-Only DB" />
  </p>
  <p>🚀 <strong>零資料庫線上互動演示（免登入即點即用）：</strong><a href="https://matedrive.vercel.app">海外線路（Vercel）</a> · <a href="https://matedrive.aimac.me">中國大陸直連（Cloudflare）</a></p>
</div>

---

MateDrive 直連你現有的 TeslaMate PostgreSQL 資料庫（**對 TeslaMate 原表 100% 唯讀零侵入**），採用極簡無框畫廊風格與明暗雙主題設計，支援**零 `.env` 一鍵部署 + 網頁兩步初始化引導**、**免 Key 全球地圖與高德地圖雙引擎切換**、多語系（繁體中文 / 簡體中文 / English / Deutsch）與自動單位換算，以及完整的 PWA 主畫面安裝體驗。

> **開源來源說明**：本專案基於 [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard)（MIT License）進行深度重構與擴展，升級至 Next.js 16 + React 19，重繪全部行動端頁面與互動，並新增零 `.env` 本地加密持久化設定、兩步引導初始化、動態車漆著色、充電 AC/DC 彙整與尖離峰分時電價、溫度-能耗分析、足跡飛線/熱力雙模式與行程排序、多語系與多單位換算、Leaflet/高德雙地圖引擎、輕量級 GitHub 版本偵測與完整 PWA 體驗。

## 介面預覽

<p align="center">
  <img src="docs/screenshots/showcase-light-cn.png" alt="MateDrive 行動端介面總覽" width="100%" />
</p>

<details>
<summary><b>展開檢視單頁高解析截圖（iPhone 14 Pro 實機視口，地點已去識別化）</b></summary>
<br />
<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/screenshots/01-home-light.png" alt="車況首頁（淺色）" width="210" />
      <br />
      <sub><b>車況首頁（淺色）</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/07-home-dark.png" alt="車況首頁（深色）" width="210" />
      <br />
      <sub><b>車況首頁（深色）</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/02-charges-light.png" alt="充電彙整與紀錄" width="210" />
      <br />
      <sub><b>充電彙整與紀錄</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/03-charge-detail-light.png" alt="充電詳情與尖離峰電費" width="210" />
      <br />
      <sub><b>充電詳情與尖離峰電費</b></sub>
    </td>
  </tr>
</table>
<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/04-analytics-light.png" alt="溫度與能耗分析" width="210" />
      <br />
      <sub><b>溫度與能耗分析</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/05-footprint-light.png" alt="全螢幕行車足跡" width="210" />
      <br />
      <sub><b>全螢幕行車足跡</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/06-trip-detail-light.png" alt="行程詳情與軌跡" width="210" />
      <br />
      <sub><b>行程詳情與軌跡</b></sub>
    </td>
  </tr>
</table>
</details>

## 核心特色

- **極簡畫廊風與雙主題 PWA**：全站無冗餘卡片包裹、純細線分隔，明暗雙主題均通過 WCAG AA 對比度校準並同步 PWA 狀態列色；支援加入主畫面，離線時顯示友善兜底頁且絕不快取敏感 API 與登入頁。
- **車況首頁與動態車漆**：依據 TeslaMate `exterior_color`（相容新舊款車漆名稱與官方 Paint Code）與車型欄位匹配本地去背 2D 車型圖並疊加三段金屬漆質感；支援五格分段電池條、駐車掉電感知、胎壓異常靜默提醒（正常時隱藏，偏低時展開四輪數值）與多車切換。
- **充電紀錄、電池健康與尖離峰電價**：依全域週期統計總充入電量、次數、時長與 AC/DC 占比；詳情頁提供互動式雙軸功率/電量曲線；支援基於 TeslaMate 地理圍欄設定尖離峰分時電價、手動補錄費用，以及高電量樣本反推電池健康衰減趨勢。
- **溫度與能耗分析**：過濾短途雜訊統計 6 個溫區（`<-10°` 至 `>30°`）的平均能耗與續航達成率，彙整四維駕駛評分及週期亮點行程。
- **隱私分享海報與年度回顧**：支援產生地址與時間可去識別化的行程分享海報與年度回顧卡片，提供 3x 高畫質匯出及行動端系統原生分享（桌面端自動降級為圖片下載）。
- **雙引擎全螢幕足跡與行程地圖**：
  - **全球免費地圖（預設免 Key）**：基於 Leaflet + OpenStreetMap（明暗雙主題自適應底圖配色），無須申請任何 API Key 即可開箱使用；
  - **高德地圖（中國大陸推薦）**：元件內隔離 `WGS-84 → GCJ-02` 偏移轉換，安全金鑰由服務端 `/_AMapService/*` 代理注入；
  - 完整支援「城市足跡（流動跨城飛線 + 中心樞紐光環）」與「軌跡熱力（城市對數熱力光暈 + 發光橙色走廊）」雙模式，以及底部可上拉行程抽屜（支援最近優先 / 最長距離 / 最早優先排序）。
- **多語系與智慧單位體系**：無路由前綴輕量級多語系（`English` / `简体中文` / `繁體中文` / `Deutsch`），自動跟隨瀏覽器語言即時生效；里程（`km`/`mi`）、溫度（`°C`/`°F`）與胎壓（`bar`/`psi`）預設自動繼承 TeslaMate 資料庫 `settings` 表設定，並支援在設定頁手動覆寫及自訂貨幣符號與 12/24 小時制。
- **唯讀 API 權杖與 AI Agent 資料分析**：支援於設定頁建立多把獨立命名的唯讀權杖（僅儲存 SHA-256 雜湊，零明文落盤），支援一鍵暫停/恢復/刪除與最近使用時間追蹤；嚴格放行 12 個車輛資料唯讀介面（含即時車況、單次充電曲線與電費、行程軌跡、能耗分析、足跡與電池健康），並支援一鍵複製 Agent 對接說明。
- **零 `.env` 啟動與安全隔離**：
  - 掛載 `/app/data` 即可啟動，無須提前手寫 `.env`；首次自動產生隨機主金鑰 `.secret` 並以預設密碼 `matedrive` 啟動，登入後強制修改密碼並引導填寫資料庫連線（內建連通性測試，儲存即熱重載無須重啟容器）；
  - 所有資料庫密碼與地圖金鑰均採用 **AES-256-GCM** 加密儲存；
  - 首頁僅於有新 Release 時展示可忽略的輕量更新提示（服務端快取 6 小時，3 秒逾時靜默降級）。

## 快速開始

### 1. Docker Compose 零 `.env` 部署（推薦）

只需將下方的 `matedrive` 服務加入你現有的 TeslaMate `docker-compose.yml`（或使用本倉庫的 [docker-compose.yml](docker-compose.yml)），直接拉取多架構預建映像檔（支援 `amd64` / `arm64`）並掛載 `/app/data` 即可啟動：

```yaml
services:
  matedrive:
    image: ghcr.io/exixia/matedrive:latest
    container_name: matedrive
    restart: always
    ports:
      - "3333:3333"
    volumes:
      # 支援 Docker 命名卷，或直接映射 NAS 本地目錄（如 ./matedrive-data:/app/data）
      - matedrive-data:/app/data
    environment:
      - TZ=Asia/Taipei

volumes:
  matedrive-data:
```

啟動服務：

```bash
docker compose up -d
docker compose logs -f matedrive
```

首次啟動後會進入**兩步引導初始化**：
1. 開啟 `http://<你的IP>:3333`，使用預設初始密碼 `matedrive` 登入（終端日誌亦會提示）；
2. 強制設定你的個人登入密碼並自動登出，使用新密碼重新登入；
3. 填寫 TeslaMate PostgreSQL 連線資訊（與 TeslaMate 同 Compose 直接填 `database`；若獨立部署請填 NAS 區網 IP 並開放 `5432` 連接埠），點擊「測試連線」通過後點擊「儲存並進入」即可立即生效。

> **持久化提示**：請務必保留 `/app/data` 掛載目錄或卷（內含自動產生的 `.secret` 主金鑰與加密後的 `config.json`）。容器升級或重建時只要 `/app/data` 資料不變，所有密碼、資料庫連線與地圖金鑰都會自動保留；映像檔啟動時會自動修正 `/app/data` 權限並降權執行，相容 Synology / QNAP / 飛牛等 NAS 的本地目錄掛載。

### 2. 讓 AI Agent 幫你一鍵部署（不會寫 Docker 設定也適用）

若不想手動編輯 `docker-compose.yml`，可直接將以下對應情境的指令複製給具備終端機權限的 AI Agent（如 Claude Code、Codex、OpenClaw、Cursor 等），依需求二選一：

#### 方案 A：合併到現有 TeslaMate `docker-compose.yml`（推薦，免對外開放 5432 連接埠）

```text
請幫我把 MateDrive 合併部署到我現有的 TeslaMate Docker Compose 中，要求如下：
1. 先定位本機現有的 TeslaMate docker-compose.yml（或 compose.yml），修改前先備份；
2. 絕對不要更動原有的 teslamate、database、grafana、mosquitto 服務與資料卷；
3. 在同一份 compose 檔案中新增 matedrive 服務：
   - image: ghcr.io/exixia/matedrive:latest
   - container_name: matedrive
   - restart: always
   - ports: 對應 3333:3333（若 3333 已被佔用請告知或改用其他空閒連接埠）
   - volumes: 掛載持久化目錄或命名卷到 /app/data（如 matedrive-data:/app/data）
   - environment: TZ=Asia/Taipei
   - 若原 compose 有自訂 networks，請讓 matedrive 加入與 database 相同的網路；
4. 執行 docker compose up -d matedrive 啟動服務，並確認容器健康及 http://127.0.0.1:3333/api/health 正常回應；
5. 完成後告訴我存取網址、預設密碼（matedrive），以及網頁初始化精靈中應填寫的資料庫主機名稱（通常為 database）。
```

#### 方案 B：使用獨立 `docker-compose.yml` 單獨部署（與 TeslaMate 目錄解耦）

```text
請幫我在獨立目錄（例如 ~/matedrive）建立一份獨立的 docker-compose.yml 來部署 MateDrive，不要修改我現有的 TeslaMate 設定，要求如下：
1. 使用映像檔 ghcr.io/exixia/matedrive:latest，容器名稱 matedrive，restart: always，對應 3333:3333，持久化掛載 ./matedrive-data:/app/data，設定 TZ=Asia/Taipei；
2. 檢查現有 TeslaMate database 容器所屬的 Docker 網路或主機 5432 連接埠：
   - 若可透過 external: true 加入既有網路互通，優先採用以避免暴露 5432 連接埠；
   - 否則說明需使用區網 IP:5432 連線；
3. 執行 docker compose up -d 啟動服務，確認容器日誌正常且 http://127.0.0.1:3333/api/health 回應正常；
4. 完成後提供存取網址、預設登入密碼（matedrive）以及網頁精靈要填寫的資料庫主機名稱。
```

### 3. 獨立 Docker 執行 / 本地原始碼建置

```bash
docker run -d \
  --name matedrive \
  --restart always \
  -p 3333:3333 \
  -v matedrive-data:/app/data \
  -e TZ=Asia/Taipei \
  ghcr.io/exixia/matedrive:latest
```

如需從原始碼自行建置映像檔：

```bash
docker build -t matedrive:local .
```

### 4. 地圖來源設定（支援免 Key 全球地圖 / 高德地圖）

- **全球免費地圖（預設）**：內建 OpenStreetMap 極簡底圖（自適應明暗主題），無須填寫任何 Key 即可直接檢視足跡與行程軌跡。
- **高德地圖（中國大陸推薦）**：如需中國大陸路網與中文地址解析，可在初始化引導頁或「設定 → 地圖來源」切換至高德地圖並填入：
  - **JS API Key**（高德開放平台 Web 端 JS API 金鑰）
  - **安全金鑰 jscode**（由服務端 `/_AMapService/*` 代理轉發，絕不暴露給瀏覽器）
  - **Web 服務 Key**（用於服務端逆地理編碼與中文地名快取）

### 5. 反向代理設定建議

若透過 Nginx / Caddy / Cloudflare 等反向代理對外提供服務（HTTPS），請透傳真實用戶端 IP 與協定標頭，確保登入限流與 `Secure` Cookie 正常運作：

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
```

## AI Agent 唯讀資料存取（Read-Only API Tokens）

MateDrive 內建**多權杖唯讀 API 驗證**，讓 AI Agent、自動化腳本或手機捷徑安全讀取車輛資料進行分析，無須提供主帳號密碼或開放 PostgreSQL：

1. 前往 **「設定 → 唯讀 API 權杖」**（預設收合），輸入備註名稱即可建立獨立權杖（最多 10 把）；
2. **零明文落盤**：伺服器僅儲存 SHA-256 雜湊與遮罩（`md_ro_••••XXXX`），明文僅於建立當下顯示一次；
3. **即時暫停 / 恢復 / 刪除**：隨時一鍵暫停（立即回傳 `401`）或恢復，並記錄最近使用時間；
4. **一鍵複製 Agent 對接說明**：內附執行個體網址、請求標頭與 12 個唯讀介面清單，直接貼給 Agent 即可使用。

支援 `Authorization: Bearer <token>` 與 `X-API-Key: <token>`：

```bash
curl -H "Authorization: Bearer md_ro_your_token" \
  "http://<你的IP>:3333/api/analytics?preset=month"
```

- **嚴格唯讀白名單（僅限 `GET` / `HEAD`）**：`/api/vehicles`、`/api/status`、`/api/charges`、`/api/charges/[id]`、`/api/trips`、`/api/trips/[id]`、`/api/trips/[id]/score`、`/api/analytics`、`/api/footprint`、`/api/battery-health`、`/api/recap`、`/api/geofences`。
- **嚴格權限隔離**：所有寫入方法、設定/密碼/權杖管理介面與 `/_AMapService/*` 代理皆一律回傳 `403`。

## 環境變數說明（全部可選）

預設透過 `/app/data` 與網頁端設定，無須設定環境變數；如需自動化部署或跳過引導，可依需求傳入：

| 變數名稱 | 預設值 | 說明 |
| --- | --- | --- |
| `MATEDRIVE_DATA_DIR` | 容器 `/app/data`，本地 `./data` | 本地持久化設定目錄（存放 `.secret` 與 `config.json`） |
| `DB_HOST` | — | TeslaMate PostgreSQL 主機位址（傳入後優先於本地設定並跳過資料庫精靈） |
| `DB_PORT` | `5432` | PostgreSQL 連接埠 |
| `DB_NAME` | `teslamate` | 資料庫名稱 |
| `DB_USER` | `teslamate` | 資料庫使用者名稱 |
| `DB_PASSWORD` | — | 資料庫密碼 |
| `MATEDRIVE_PASSWORD` | 首次預設 `matedrive` | 環境變數指定的初始登入密碼（傳入後跳過首次強制改密） |
| `MATEDRIVE_SECRET` | 自動產生並持久化 | AES-256-GCM 主金鑰與工作階段簽章金鑰 |
| `MATEDRIVE_GITHUB_REPO` | `lib/version.ts` 常數 | 版本更新偵測使用的 GitHub 倉庫（`<owner>/<repo>`） |
| `BASE_PATH` / `NEXT_PUBLIC_BASE_PATH` | `""`（根路徑 `/`） | 選填，子路徑反向代理前綴（如 `/matedrive`），建置與執行期需保持一致 |
| `DEMO_MODE` / `NEXT_PUBLIC_DEMO_MODE` | `false` | 設為 `true` 時啟用零資料庫互動演示模式（內建高保真模擬資料，適合部署至 Vercel 等公開預覽） |
| `ALLOWED_DEV_ORIGINS` | 自動放行區網 IPv4 | 開發模式額外允許存取的來源（逗號分隔） |
| `TZ` | `Asia/Taipei` | 時區 |

## 本地開發

```bash
npm install
npm run dev
```

開啟 `http://localhost:3000`。若本地已建立 `.env`（可參考 [.env.example](.env.example)），應用會自動直連對應資料庫並跳過初始化精靈。

驗證指令：

```bash
npx tsc --noEmit
npm run lint
npm run build
```

## 目錄結構

```text
.
├── app/
│   ├── (main)/                 # 一級 Tab 頁面（車況 / 充電 / 分析 / 足跡）與設定、充電詳情
│   ├── (trip)/trip/[id]/       # 行程詳情頁（雙引擎地圖）
│   ├── login/                  # 單密碼登入頁
│   ├── setup/                  # 兩步強制初始化引導頁（改密 + 連庫與地圖）
│   ├── amap-service/[...path]/ # 高德安全金鑰服務端代理
│   └── api/                    # 業務、認證、初始化與版本偵測 API
├── components/                 # 導覽框架、車圖著色、圖表、雙引擎地圖、語言/單位 Context 與基礎元件
├── hooks/                      # 用戶端 SWR 請求、車輛選擇與全域日期範圍 Hook
├── lib/                        # 本地加密設定、動態連線池、快取、尖離峰計費、評分、i18n 與單位換算
├── locales/                    # 輕量級多語系詞典（en.json / zh.json / zh-TW.json / de.json）
├── public/                     # 品牌 Logo、PWA 圖示、去背車型圖與 Service Worker
├── docs/ARCHITECTURE.md        # 詳細架構與快取/安全邊界說明
├── Dockerfile
└── docker-compose.yml
```

更多模組與快取/安全邊界說明見 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 開源授權與致謝

- **開源授權**：本專案基於 [MIT License](LICENSE) 開源，版權歸屬於 **MateDrive Contributors (mima)**，完整歸屬與署名說明見 [NOTICE](NOTICE)。
- **品牌提示**：**MateDrive** 名稱與客製化視覺識別歸官方專案所有。第三方基於本專案修改並二次散佈時，建議更換獨立的專案名稱與圖示，避免與官方版本混淆。
- **致謝**：早期部分基礎資料模組受 [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard)（MIT License）啟發，特此致謝。

