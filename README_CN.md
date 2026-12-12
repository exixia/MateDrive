<div align="center">
  <img src="docs/screenshots/hero-banner-cn.png" alt="MateDrive Hero Banner" width="100%" />
  <h1>MateDrive</h1>
  <p><strong>面向自托管 <a href="https://github.com/teslamate-org/teslamate">TeslaMate</a> 的极简移动端辅助看板。</strong></p>
  <p><a href="README.md">English</a> · <a href="README_CN.md">简体中文</a> · <a href="README_TW.md">繁體中文</a> · <a href="README_DE.md">Deutsch</a></p>
  <p>
    <a href="https://matedrive.vercel.app"><img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E6%BC%94%E7%A4%BA-Live%20Demo-10B981?logo=vercel&logoColor=white" alt="在线演示" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
    <a href="https://github.com/exixia/matedrive/pkgs/container/matedrive"><img src="https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED?logo=docker&logoColor=white" alt="Docker" /></a>
    <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-16-000000?logo=next.js&logoColor=white" alt="Next.js 16" /></a>
    <img src="https://img.shields.io/badge/TeslaMate%20DB-100%25%20只读零侵入-10B981" alt="Read-Only DB" />
  </p>
  <p>🚀 <strong>零数据库在线互动演示（免登录即点即用）：</strong><a href="https://matedrive.vercel.app">https://matedrive.vercel.app</a></p>
</div>

---

MateDrive 直连你现有的 TeslaMate PostgreSQL 数据库（**对 TeslaMate 原表 100% 只读零侵入**），采用极简无框画廊风格与明暗双主题设计，支持**零 `.env` 一键部署 + 网页两步初始化引导**、**免 Key 全球地图与高德地图双引擎切换**、中英双语与自动单位换算，以及完整的 PWA 主屏幕安装体验。

> **开源来源说明**：本项目基于 [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard)（MIT License）进行深度重构与二次开发，升级至 Next.js 16 + React 19，重绘全部移动端页面与交互，并新增零 `.env` 本地加密持久化配置、两步引导初始化、动态车漆着色、充电 AC/DC 汇总与峰谷分时电价、温度-能耗分析、足迹飞线/热力双模式、中英双语与多单位换算、Leaflet/高德双地图引擎、轻量级 GitHub 版本检测与完整 PWA 体验。

## 界面预览

<p align="center">
  <img src="docs/screenshots/showcase-light-cn.png" alt="MateDrive 移动端界面总览" width="100%" />
</p>

<details>
<summary><b>展开查看单屏高清截图（iPhone 14 Pro 实机视口，地点已脱敏）</b></summary>
<br />
<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/screenshots/01-home-light.png" alt="车况主页（浅色）" width="210" />
      <br />
      <sub><b>车况主页（浅色）</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/07-home-dark.png" alt="车况主页（深色）" width="210" />
      <br />
      <sub><b>车况主页（深色）</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/02-charges-light.png" alt="充电汇总与记录" width="210" />
      <br />
      <sub><b>充电汇总与记录</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/03-charge-detail-light.png" alt="充电详情与峰谷电费" width="210" />
      <br />
      <sub><b>充电详情与峰谷电费</b></sub>
    </td>
  </tr>
</table>
<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/04-analytics-light.png" alt="温度与能耗分析" width="210" />
      <br />
      <sub><b>温度与能耗分析</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/05-footprint-light.png" alt="全屏行车足迹" width="210" />
      <br />
      <sub><b>全屏行车足迹</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/06-trip-detail-light.png" alt="行程详情与轨迹" width="210" />
      <br />
      <sub><b>行程详情与轨迹</b></sub>
    </td>
  </tr>
</table>
</details>

## 核心特性

- **极简画廊风与双主题 PWA**：全站无冗余卡片包裹、纯细线分隔，明暗双主题均通过 WCAG AA 对比度校准并同步 PWA 状态栏色；支持添加到主屏幕，离线时展示友好兜底页且绝不缓存敏感接口与认证页。
- **车况主页与动态车漆**：根据 TeslaMate `exterior_color` 与车型字段匹配本地去底 2D 车型图并叠加三段金属漆质感；支持五格分段电池条、驻车掉电感知、胎压异常静默提醒（正常时隐藏，偏低时醒目展开四轮数据）与多车切换。
- **充电记录、电池健康与峰谷电价**：按全局周期统计总充入电量、次数、时长与 AC/DC 占比；详情页提供可拖动双轴功率/电量曲线与时间刻度；支持基于 TeslaMate 地理围栏配置峰谷分时电价、手动补录费用，以及高电量样本反推电池健康衰减趋势。
- **温度与能耗分析**：过滤短途噪点统计 6 个温区（`<-10°` 至 `>30°`）的平均能耗与续航达成率，汇总四维驾驶评分及周期亮点行程。
- **双引擎全屏足迹与行程地图**：
  - **全球免费地图（默认免 Key）**：基于 Leaflet + OpenStreetMap（明暗双主题自适应底图配色），无需申请任何 API Key 即可开箱使用；
  - **高德地图（中国大陆推荐）**：组件内隔离 `WGS-84 → GCJ-02` 偏移转换，安全密钥由服务端 `/_AMapService/*` 代理注入；
  - 完整支持「城市足迹（流动跨城飞线 + 中心枢纽光环）」与「轨迹热力（城市对数热力光晕 + 发光橙色走廊）」双模式及底部可上拉行程抽屉。
- **多语言与智能单位体系**：无路由前缀轻量级多语言切换（`English` / `简体中文` / `繁體中文` / `Deutsch`），支持跟随浏览器自动匹配；里程（`km`/`mi`）、温度（`°C`/`°F`）与胎压（`bar`/`psi`）默认自动继承 TeslaMate 数据库 `settings` 表配置，并支持在设置页手动覆写及自定义货币符号与 12/24 小时制。
- **零 `.env` 启动与安全隔离**：
  - 挂载 `/app/data` 即可启动，无需提前手写 `.env`；首次自动生成随机主密钥 `.secret` 并以初始密码 `matedrive` 启动，登录后强制修改密码并引导填写数据库连接（内置连通性测试，保存即热重载无需重启容器）；
  - 所有数据库密码与地图密钥均采用 **AES-256-GCM** 加密存储；
  - 首页仅在有新 Release 时展示可忽略的轻量更新胶囊（服务端缓存 6 小时，3 秒超时静默降级）。

## 快速开始

### 1. Docker Compose 零 `.env` 部署（推荐）

只需将下面的 `matedrive` 服务加入你现有的 TeslaMate `docker-compose.yml`（或使用本仓库的 [docker-compose.yml](docker-compose.yml)），直接拉取多架构预构建镜像（支持 `amd64` / `arm64`）并挂载 `/app/data` 即可启动：

```yaml
services:
  matedrive:
    image: ghcr.io/exixia/matedrive:latest
    container_name: matedrive
    restart: always
    ports:
      - "3333:3333"
    volumes:
      # 支持 Docker 命名卷，或直接映射 NAS 本地目录（如 ./matedrive-data:/app/data）
      - matedrive-data:/app/data
    environment:
      - TZ=Asia/Shanghai

volumes:
  matedrive-data:
```

启动服务：

```bash
docker compose up -d
docker compose logs -f matedrive
```

首次启动后会进入**两步引导初始化**：
1. 打开 `http://<你的IP>:3333`，使用默认初始密码 `matedrive` 登录（终端日志也会打印提示）；
2. 强制设置你的个人登录密码并自动退出，使用新密码重新登录；
3. 填写 TeslaMate PostgreSQL 连接信息（与 TeslaMate 同 Compose 直接填 `database`；若独立部署请填 NAS 局域网 IP 并开放 `5432` 端口），点击「测试连接」通过后点击「保存并进入」即可立即生效。

> **持久化提示**：请务必保留 `/app/data` 挂载目录或卷（其中包含自动生成的 `.secret` 主密钥与加密后的 `config.json`）。容器升级或重建时只要 `/app/data` 数据不变，所有密码、数据库连接与地图密钥都会自动保留；镜像启动时会自动修正 `/app/data` 权限并降权运行，兼容飞牛 / 群晖等 NAS 的本地目录挂载。

### 2. 独立 Docker 运行 / 本地源码构建

```bash
docker run -d \
  --name matedrive \
  --restart always \
  -p 3333:3333 \
  -v matedrive-data:/app/data \
  -e TZ=Asia/Shanghai \
  ghcr.io/exixia/matedrive:latest
```

如需从源码自行构建镜像：

```bash
docker build -t matedrive:local .
```

### 3. 地图源配置（支持免 Key 全球地图 / 高德地图）

- **全球免费地图（默认）**：内置 OpenStreetMap 极简底图（自适应明暗主题），无需填写任何 Key 即可直接查看足迹与行程轨迹。
- **高德地图（中国大陆推荐）**：如需更精细的国内路网与中文地址解析，可在初始化引导页或「设置 → 地图源」切换至高德地图并填入：
  - **JS API Key**（高德开放平台 Web 端 JS API 密钥）
  - **安全密钥 jscode**（由服务端 `/_AMapService/*` 代理转发，绝不暴露给浏览器）
  - **Web 服务 Key**（用于服务端逆地理编码与中文地名缓存）

### 4. 反向代理配置建议

若通过 Nginx / Caddy / Cloudflare 等反向代理暴露到公网（HTTPS），请透传真实客户端 IP 与协议头，确保登录限流与 `Secure` Cookie 正常工作：

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
```

### 5. 部署在线互动演示（Cloudflare Workers / Pages + 自定义域名）

仓库已内置 `@opennextjs/cloudflare` 适配器配置（`open-next.config.ts` 与 `wrangler.jsonc`），与 Docker 自托管构建完全隔离互不干扰，推荐用于搭建中国大陆也可稳定直连的公开互动演示站：

1. 进入 **Cloudflare Dashboard → Workers & Pages → 创建 → Workers → 连接到 Git**，选择你的 `MateDrive` 仓库。
2. 填写构建与部署配置：
   - **构建命令（Build command）**：`npm run cf:build`
   - **部署命令（Deploy command）**：`npx wrangler deploy`（自动读取 `wrangler.jsonc`，入口为 `.open-next/worker.js`，静态资源目录为 `.open-next/assets`）
3. 配置必填环境变量：
   - `DEMO_MODE=true`
   - `NEXT_PUBLIC_DEMO_MODE=true`
   - `SKIP_DB_CONNECTION=true`
   - `NODE_VERSION=22`
4. **绑定自定义域名（强烈推荐）**：部署完成后，在 **设置 → 域和路由（Custom Domains）** 中绑定你自己的域名（如 `demo.yourdomain.com`）替代默认的 `*.workers.dev` / `*.pages.dev`，可大幅提升中国大陆地区直连访问稳定性。
5. 域名生效后，将本 README 顶部的演示链接替换为你的自定义域名即可（示例：`https://demo.yourdomain.com`）。

## 环境变量说明（全部可选）

默认通过 `/app/data` 与网页端配置，无需配置环境变量；如需自动化部署或跳过引导，可按需传入：

| 变量名 | 默认值 | 说明 |
| --- | --- | --- |
| `MATEDRIVE_DATA_DIR` | 容器 `/app/data`，本地 `./data` | 本地持久化配置目录（存放 `.secret` 与 `config.json`） |
| `DB_HOST` | — | TeslaMate PostgreSQL 主机地址（传入后优先于本地配置并跳过数据库向导） |
| `DB_PORT` | `5432` | PostgreSQL 端口 |
| `DB_NAME` | `teslamate` | 数据库名 |
| `DB_USER` | `teslamate` | 数据库用户名 |
| `DB_PASSWORD` | — | 数据库密码 |
| `MATEDRIVE_PASSWORD` | 首次默认 `matedrive` | 环境变量指定的初始登录密码（传入后跳过首次强制改密） |
| `MATEDRIVE_SECRET` | 自动生成并持久化 | AES-256-GCM 主密钥与会话签名密钥 |
| `MATEDRIVE_GITHUB_REPO` | `lib/version.ts` 常量 | 版本更新检测使用的 GitHub 仓库（`<owner>/<repo>`） |
| `BASE_PATH` / `NEXT_PUBLIC_BASE_PATH` | `""`（根路径 `/`） | 可选的子路径反向代理前缀（如 `/matedrive`，默认根路径部署无需配置） |
| `DEMO_MODE` / `NEXT_PUBLIC_DEMO_MODE` | `false` | 设为 `true` 可开启零数据库公开互动演示模式（内置双车模拟数据，适合直接部署至 Vercel / Cloudflare Pages 作为在线预览） |
| `ALLOWED_DEV_ORIGINS` | 自动放行局域网 IPv4 | 开发模式额外允许访问的来源（逗号分隔） |
| `TZ` | `Asia/Shanghai` | 时区 |

## 本地开发

```bash
npm install
npm run dev
```

访问 `http://localhost:3000`。若本地已创建 `.env`（可参考 [.env.example](.env.example)），应用会自动直连对应数据库并跳过初始化向导。

校验命令：

```bash
npx tsc --noEmit
npm run lint
npm run build
```

## 目录结构

```text
.
├── app/
│   ├── (main)/                 # 一级 Tab 页面（车况 / 充电 / 分析 / 足迹）与设置、充电详情
│   ├── (trip)/trip/[id]/       # 行程详情页（双引擎地图）
│   ├── login/                  # 单密码登录页
│   ├── setup/                  # 两步强制初始化引导页（改密 + 连库与地图）
│   ├── amap-service/[...path]/ # 高德安全密钥服务端代理
│   └── api/                    # 业务、认证、初始化与版本检测 API
├── components/                 # 导航框架、车图着色、图表、双引擎地图、语言/单位 Context 与基础组件
├── hooks/                      # 客户端 SWR 请求、车辆选择与全局日期范围 Hook
├── lib/                        # 本地加密配置、动态连接池、缓存、峰谷计费、评分、i18n 与单位换算
├── locales/                    # 轻量级多语言词典（en.json / zh.json / zh-TW.json / de.json）
├── public/                     # 品牌 Logo、PWA 图标、去底车型图与 Service Worker
├── docs/ARCHITECTURE.md        # 详细架构与缓存/安全边界说明
├── Dockerfile
└── docker-compose.yml
```

更多模块与缓存/安全边界说明见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。