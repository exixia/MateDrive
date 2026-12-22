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
  <p>🚀 <strong>零数据库在线互动演示（免登录即点即用）：</strong><a href="https://matedrive.aimac.me">中国大陆直连（Cloudflare）</a> · <a href="https://matedrive.vercel.app">海外线路（Vercel）</a></p>
</div>

---

MateDrive 直连你现有的 TeslaMate PostgreSQL 数据库（**对 TeslaMate 原表 100% 只读零侵入，不另建独立业务库**），采用极简无框画廊风格与明暗双主题设计，内置 **AI Agent 原生只读接入（16 个只读接口 + 动态 `/api/docs` 自述文档）**、**零 `.env` 一键部署 + 网页两步初始化引导**、**免 Key 全球地图与高德地图双引擎切换**、四语种（简体中文 / 繁體中文 / English / Deutsch）与自动单位换算，以及完整的 PWA 主屏幕安装体验。

> **开源来源说明**：本项目基于 [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard)（MIT License）进行深度重构与二次开发，升级至 Next.js 16 + React 19，重绘全部移动端页面与交互，并新增 AI Agent 多令牌只读 API 与动态 `/api/docs`、零 `.env` 本地加密持久化配置、两步引导初始化、动态车漆着色、充电 AC/DC 汇总与峰谷分时电价、温度-能耗分析、足迹省份聚焦与飞线/热力双模式、四语种与多单位换算、Leaflet/高德双地图引擎、4 套隐私分享海报模板、轻量级 GitHub 版本检测与完整 PWA 体验。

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

- **AI Agent 原生只读接入（`/api/docs` 自发现与隐私分级）**：在「设置 → AI Agent 接入」创建多把独立命名的只读令牌（仅存 SHA-256 哈希，零明文落盘），**默认最小权限仅开放基础统计**，按需勾选「充电与驻车」「实时位置与行程轨迹」并支持多车范围控制、有效期（24 小时 / 7 天 / 30 天默认 / 90 天 / 永不过期）与原地续期；开放 **16 个严格只读 `GET` 接口**，一键复制极简指令引导 Agent 自动读取动态裁剪的 `GET /api/docs`（未授权接口自动隐藏并以 `403` 明确阻止试探）。
- **极简画廊风与双主题 PWA**：全站无冗余卡片包裹、纯细线分隔，明暗双主题均通过 WCAG AA 对比度校准并同步 PWA 状态栏色；支持本地快照秒开、添加到主屏幕，离线时展示友好兜底页且绝不缓存敏感接口与认证页。
- **车况主页与动态车漆**：根据 TeslaMate `exterior_color` 与车型字段匹配本地去底 2D 车型图并叠加 65 阶金属漆质感与真实贴地透视阴影；支持五格分段电池条、驻车掉电感知、胎压异常静默提醒与多车切换。
- **充电记录、电池健康与峰谷电价**：按全局周期统计总充入电量、次数、时长与 AC/DC 占比；详情页提供单调三次样条平滑双轴功率/电量曲线与静默峰值标注；支持基于 TeslaMate 地理围栏配置峰谷分时电价、手动补录费用与已计价/未计价诚实分离统计，以及高电量样本反推电池健康衰减趋势。
- **温度与能耗分析**：过滤短途噪点统计 6 个温区（`<-10°` 至 `>30°`）的平均能耗与续航达成率，汇总四维驾驶评分及周期亮点行程。
- **4 套隐私分享海报与年度回顾**：内置航旅海报、纯净画廊、暗夜遥测、极简纪事 4 套无框模板，支持隐藏地图底图、地址脱敏（仅城市 / 全隐藏）与隐藏时间，提供 3x 高清 PNG 导出及移动端原生分享。
- **双引擎全屏足迹与行程地图**：
  - **全球免费地图（默认免 Key）**：基于 Leaflet + OpenStreetMap（明暗双主题自适应底图配色），无需申请任何 API Key 即可开箱使用；
  - **高德地图（中国大陆推荐）**：组件内隔离 `WGS-84 → GCJ-02` 偏移转换，安全密钥由服务端 `/_AMapService/*` 代理注入；
  - 支持「城市足迹（跨城流动飞线）」与「轨迹热力」双模式、省份联动筛选聚焦与底部可上拉行程抽屉。
- **四语种与智能单位体系**：无路由前缀轻量级切换（`English` / `简体中文` / `繁體中文` / `Deutsch`），自动继承 TeslaMate `settings` 表单位并支持手动覆写里程、温度、胎压、货币符号与 12/24 小时制。
- **零 `.env` 启动与三层安全隔离**：挂载 `/app/data` 即可启动，首次自动生成 `.secret` 主密钥并强制修改初始密码；所有数据库密码与地图密钥均采用 **AES-256-GCM** 加密存储；首页轻量更新胶囊每 6 小时静默检查新版本。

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

### 2. 让 AI Agent 帮你一键部署（不会写 Docker 配置也适用）

如果你不想手动编辑 `docker-compose.yml`，可以直接把下面对应场景的指令复制给具备终端权限的 AI Agent（如 Claude Code、Codex、OpenClaw、Cursor 等），按你的环境二选一：

#### 方案 A：合并到现有 TeslaMate `docker-compose.yml`（推荐，无需对外暴露 5432 端口）

```text
请帮我把 MateDrive 合并部署到我现有的 TeslaMate Docker Compose 中，要求如下：
1. 先定位我机器上现有的 TeslaMate docker-compose.yml（或 compose.yml），操作前先备份一份；
2. 绝对不要修改原有的 teslamate、database、grafana、mosquitto 服务及数据卷；
3. 在同一份 compose 文件中新增 matedrive 服务：
   - image: ghcr.io/exixia/matedrive:latest
   - container_name: matedrive
   - restart: always
   - ports: 映射 3333:3333（若 3333 端口已被占用请先告诉我或改为其他空闲端口）
   - volumes: 挂载持久化目录或命名卷到 /app/data（如 matedrive-data:/app/data）
   - environment: TZ=Asia/Shanghai
   - 若原 compose 定义了自定义 networks，让 matedrive 加入与 database 相同的网络；
4. 运行 docker compose up -d matedrive 启动服务，并验证容器状态和 http://127.0.0.1:3333/api/health 返回正常；
5. （推荐安全加固）如果我同意，请帮我在 TeslaMate 的 PostgreSQL 容器中创建一个仅对 TeslaMate 原表拥有 SELECT 权限的最小权限账号 matedrive_ro（不改任何 TeslaMate 原表），并把账号密码和数据库主机名（通常是 database）一起告诉我；
6. 完成后告诉我访问地址、初始密码（matedrive），以及在网页初始化向导里应填写的数据库连接信息。
```

#### 方案 B：使用独立 `docker-compose.yml` 单独部署（与 TeslaMate 目录解耦）

```text
请帮我在独立目录（例如 ~/matedrive）创建一份单独的 docker-compose.yml 来部署 MateDrive，不要修改我现有的 TeslaMate 配置，要求如下：
1. 拉取镜像 ghcr.io/exixia/matedrive:latest，容器名 matedrive，restart: always，映射 3333:3333，持久化挂载 ./matedrive-data:/app/data，设置 TZ=Asia/Shanghai；
2. 检查我当前运行的 TeslaMate PostgreSQL（database）容器所在网络或宿主机 5432 端口是否可达：
   - 若 MateDrive 与 TeslaMate 在同一台机器，优先在独立 compose 里声明该既有网络（external: true）让 matedrive 加入互通，避免对外暴露 5432 端口（主机名填 TeslaMate 数据库容器名或服务名）；
   - 若跨机器部署，说明需要通过 TeslaMate 宿主机局域网 IP:5432 连接；
3. 运行 docker compose up -d 启动服务，验证容器日志无报错且 http://127.0.0.1:3333/api/health 健康检查正常；
4. （推荐安全加固）无需修改 TeslaMate 配置，直接在 TeslaMate 的 PostgreSQL 容器中运行 scripts/setup-readonly-db.sh 或对应 SQL，创建对 TeslaMate 原表 100% 物理只读的最小权限账号 matedrive_ro；
5. 完成后告诉我访问地址、初始登录密码（matedrive）以及网页向导中要填写的数据库主机名与只读账号信息。
```

### 3. 独立 Docker 运行 / 本地源码构建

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

### 4. 地图源配置（支持免 Key 全球地图 / 高德地图）

- **全球免费地图（默认）**：内置 OpenStreetMap 极简底图（自适应明暗主题），无需填写任何 Key 即可直接查看足迹与行程轨迹。
- **高德地图（中国大陆推荐）**：如需更精细的国内路网与中文地址解析，可在初始化引导页或「设置 → 地图源」切换至高德地图并填入：
  - **JS API Key**（高德开放平台 Web 端 JS API 密钥）
  - **安全密钥 jscode**（由服务端 `/_AMapService/*` 代理转发，绝不暴露给浏览器）
  - **Web 服务 Key**（用于服务端逆地理编码与中文地名缓存）

### 5. 反向代理配置建议

若通过 Nginx / Caddy / Cloudflare 等反向代理暴露到公网（HTTPS），请透传真实客户端 IP 与协议头，确保登录限流与 `Secure` Cookie 正常工作：

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
```

## AI Agent 只读数据接入（AI Agent Access）

MateDrive 内置**多令牌只读 API 鉴权**，方便你让 AI Agent、自动化脚本或快捷指令安全读取车辆数据做深度分析，而无需交出主账号登录密码或直接暴露 PostgreSQL 数据库：

1. 进入 **「设置 → AI Agent 接入」**（默认折叠），输入备注名点击「生成令牌」，在居中弹窗中选择**有效期**（24 小时 / 7 天 / 30 天默认 / 90 天 / 永不过期）、**可访问车辆**（多车时显示）与 **3 组隐私权限**（默认仅开放基础统计；充电驻车与实时位置/行程轨迹默认关闭，按需开启）；
2. **零明文落盘**：服务端仅保存令牌的 SHA-256 哈希与掩码（`md_ro_••••XXXX`），明文仅在生成瞬间展示一次；若遇弱网中断自动核对服务端并引导撤销未送达明文的令牌；
3. **随时一键续期 / 暂停 / 恢复 / 删除**：支持原地调整有效期或续期已过期令牌（无需更换 Agent 内的令牌字符串），支持一键暂停（立即 `401` 拦截）、删除确认弹窗与最近使用时间追踪；
4. **一键复制给 Agent 的指令（`/api/docs` 动态裁剪）**：生成后紧贴表单下方展示明文区，点「复制给 Agent 的指令（含令牌）」即可粘贴给 AI Agent；Agent 调用 `GET <你的实际入口>/api/docs`（支持 `?format=json`）时，服务端按令牌实际授权动态裁剪文档并标明禁用路由，未授权访问直接返回 `403 SCOPE_FORBIDDEN`（未开位置权限时 `/api/status` 自动脱敏隐藏 `place`）。

调用方式支持标准 `Authorization: Bearer <token>`（同时兼容 `X-API-Key: <token>`）：

```bash
curl -H "Authorization: Bearer md_ro_your_token" \
  "http://<你的IP>:3333/api/docs"
```

- **严格只读白名单（仅允许 `GET` / `HEAD`，共 16 个接口）**：`/api/docs`、`/api/vehicles`、`/api/status`、`/api/daily`、`/api/charges`、`/api/charges/[id]`、`/api/trips`、`/api/trips/[id]`、`/api/trips/[id]/score`、`/api/parking`、`/api/updates`、`/api/analytics`、`/api/footprint`、`/api/battery-health`、`/api/recap`、`/api/geofences`（全部支持 `?from=YYYY-MM-DD&to=YYYY-MM-DD` 免 `preset` 日期过滤与 `?coord=gcj02|wgs84` 坐标系切换）。
- **三层防写硬边界**：网关层对所有携带令牌的请求强制降权锁定只读（即使同带 Cookie 也绝不提权），所有写操作（`POST`/`PUT`/`PATCH`/`DELETE`）、配置/密码/令牌管理接口、高德安全密钥代理 `/_AMapService/*` 与 Demo 态写接口均会直接返回 `403`。

## 进阶安全：PostgreSQL 最小权限只读账号（TeslaMate 原表内核级物理只读）

MateDrive 本身不修改任何 TeslaMate 原始表，也不内置修改数据库账号的逻辑。如果你希望在**数据库内核层**彻底锁死对 TeslaMate 原始表的任何写入可能（**无论 MateDrive 与 TeslaMate 是合并部署还是独立 `docker-compose.yml` 单独部署均适用**），只需在 **TeslaMate 所在的 PostgreSQL 容器**中创建一个专用的 `matedrive_ro` 账号：

### 方式 1：一键 Shell 脚本自动化创建（推荐）

在运行 TeslaMate 数据库的宿主机（NAS / Linux 服务器）上执行本仓库内置的 [scripts/setup-readonly-db.sh](scripts/setup-readonly-db.sh)（自动识别 TeslaMate 的 PostgreSQL 容器、生成随机强密码、赋权并自检只读权限）：

```bash
# 克隆仓库或直接下载单文件后执行（默认：TeslaMate 原表 100% 只读，仅保留 MateDrive 3 张辅助表缓存写入）
bash scripts/setup-readonly-db.sh

# 若存在多个 postgres 容器，可手动指定容器名：
bash scripts/setup-readonly-db.sh --container teslamate-database-1

# 如需整库 100% 纯只读（开启 default_transaction_read_only = on，连辅助表也禁止写入）：
bash scripts/setup-readonly-db.sh --strict-readonly
```

执行完成后，进入 MateDrive **「设置 → TeslaMate 数据库」**，将用户名与密码替换为脚本输出的 `matedrive_ro` 账号，点「测试连接」通过后「保存并热重载」即可（同机独立 Compose 建议按脚本提示加入 TeslaMate 的 `external` 网络，无需对外暴露 `5432`）。

### 方式 2：让 AI Agent 帮你一键完成数据库只读加固（适合已独立部署的用户）

```text
请帮我为已部署的 MateDrive 配置 PostgreSQL 最小权限只读账号（我的 MateDrive 可能是独立 docker-compose 部署，未与 TeslaMate 合并），要求如下：
1. 先定位正在运行的 TeslaMate PostgreSQL 容器名、数据库名与管理员用户，绝对不要修改 TeslaMate 现有的 docker-compose.yml、配置或任何原始表结构；
2. 在该 PostgreSQL 容器内创建专用账号 matedrive_ro（使用随机 24 位强密码）：
   - 对 public schema 下所有现有表及未来升级新增表（ALTER DEFAULT PRIVILEGES）严格仅授予 SELECT；
   - 仅当 MateDrive 自身的 3 张辅助表（dashboard_settings、coordinate_addresses、trip_driving_scores）已存在时，仅对这 3 张表授予读写权限（切勿给任何 TeslaMate 原表写权限）；
3. 用 matedrive_ro 连接数据库做只读校验，确认 cars/drives/charging_processes 的 INSERT/UPDATE/DELETE 权限全为 false 且 SELECT 正常；
4. 检查 MateDrive 容器与 TeslaMate PostgreSQL 是否在同一 Docker 网络（若是独立 compose 且同机部署，可指导我通过 external 网络直连以避免暴露 5432）；
5. 最后把生成的用户名、密码与数据库主机名整理给我，供我在 MateDrive 网页「设置 → TeslaMate 数据库」中测试并热重载切换。
```

## 数据隐私与安全架构

- **不另建独立业务库，不复制或上传任何车辆数据**：所有行程、充电、电量、胎压与位置均直接从你自托管的 TeslaMate PostgreSQL 实时读取，零第三方云端上报或遥测；
- **对 TeslaMate 原表 100% 零写入**：MateDrive 仅在你的 PostgreSQL 中按需维护 3 张轻量辅助表（`dashboard_settings` 存电价与车型覆写、`coordinate_addresses` 存高德地址缓存、`trip_driving_scores` 存驾驶评分缓存）；即便使用 `--strict-readonly` 禁用这 3 张表写入，主看板仍可完整只读运行；
- **`/app/data` 仅存加密配置，不含任何行车记录**：仅保存主密钥 `.secret` 与 `config.json`（数据库密码与地图密钥均以 **AES-256-GCM** 加密，登录密码加盐慢哈希，AI Agent 令牌仅存 **SHA-256 哈希**），内存缓存重启即清空；
- **网关层三层防写与密钥隔离**：登录态使用 `HttpOnly + SameSite=Lax` 签名 Cookie；API 令牌在网关层强制锁定只读白名单且永不提权；高德安全密钥仅由服务端代理注入，绝不暴露给浏览器或 Agent。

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
├── scripts/setup-readonly-db.sh # PostgreSQL 最小权限只读账号一键初始化脚本
├── docs/ARCHITECTURE.md        # 详细架构与缓存/安全边界说明
├── Dockerfile
└── docker-compose.yml
```

更多模块与缓存/安全边界说明见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 开源协议与致谢

- **开源协议**：本项目基于 [MIT License](LICENSE) 开源，版权归属于 **MateDrive Contributors (mima)**，完整归属与署名说明见 [NOTICE](NOTICE)。
- **镜像说明**：本仓库源码 100% 采用 MIT 协议开源，可自行构建纯社区版；官方预构建的 `ghcr.io/exixia/matedrive` 镜像额外内置了专有商业许可的 Pro 模块，需有效离线 License Key 解锁。
- **品牌与 Logo 声明（保留所有权利）**：MIT 协议仅适用于源代码；**MateDrive** / **MateDrive.app** 名称、定制 Logo 与品牌视觉资产归官方项目作者所有（**不适用 MIT 授权**）。第三方基于本项目修改、构建或二次分发时，必须更换独立的项目名称与图标，避免与官方版本混淆。
- **致谢**：早期部分基础数据模块受 [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard)（MIT License）启发，特此致谢。
