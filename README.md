# MateDrive

MateDrive 是一个面向国内使用场景的轻量级 **TeslaMate** 移动端面板，直连现有 TeslaMate PostgreSQL 数据库，提供简洁直观的实时车况、行程轨迹、驾驶评分、充电曲线与行车足迹体验，并支持 PWA 安装到手机主屏幕。

> **开源来源说明**：本项目基于 [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard)（MIT License）进行深度重构与二次开发，在保留原有 TeslaMate 行程查询、驾驶评分算法与高德坐标转换等核心逻辑的基础上，升级至 Next.js 16 + React 19，并全面重绘了移动端界面，新增单密码登录认证、数据库加密密钥管理、高德安全密钥服务端代理、充电记录与功率曲线、车况与四轮胎压以及 PWA 支持。

## 核心特性

- **极简移动端体验与 PWA**：专为手机日常查看设计的卡片式布局，支持添加到主屏幕，离线时自动展示友好提示且绝不缓存敏感接口与认证页面。
- **实时车况与多车切换**：直观展示车辆外观图（含本地图片回退）、电量与续航、车内外温度、四轮胎压与低压提示、总里程与软件版本；多车账号自动显示车辆切换器。
- **行程与驾驶评分**：支持今日/昨日/近7日/本月/上月/全部/自定义周期统计，结合高德地图绘制行程轨迹、解析中文地址并计算驾驶评分。
- **充电记录与功率曲线**：按周期汇总充入电量，详情页展示交互式功率/电量双曲线、电表用电量、续航增加与费用。
- **行车足迹**：结合高德地图展示城市访问统计与行车轨迹，针对百万级 `positions` 表优化了索引查询。
- **安全与自托管友好**：
  - 单密码登录 + HMAC-SHA256 `HttpOnly` 会话 Cookie（`md_session`），登录接口支持反向代理真实 IP 识别与限流；
  - 高德 JS API Key、安全密钥与 Web 服务 Key 均在登录后通过设置页配置，服务端使用 AES-256-GCM 加密持久化至 PostgreSQL；
  - 高德安全密钥通过 `/_AMapService/*` 服务端代理注入，不暴露到前端代码。

## 快速开始

### 1. Docker Compose 部署（推荐）

如果你已经在运行 TeslaMate，只需将下面的 `matedrive` 服务加入现有 `docker-compose.yml`，并将 `DB_HOST`、`DB_PASSWORD` 指向已有的 TeslaMate 数据库即可（无需重复启动 PostgreSQL，也无需将数据库端口暴露到宿主机）。

启动前请先设置并**持久化保存**登录密码和加密主密钥（建议写入同级 `.env` 文件）：

```bash
export MATEDRIVE_PASSWORD='你的初始登录密码'
export MATEDRIVE_SECRET='一串足够长的随机字符串_请持久化保存切勿随意修改'
```

> **关于 `MATEDRIVE_SECRET` 的持久化说明**：
> - `MATEDRIVE_PASSWORD` 仅在首次启动、数据库 `dashboard_settings` 表中尚无密码时写入；之后修改密码请直接在面板「设置」页操作。
> - `MATEDRIVE_SECRET` 作为 AES-256-GCM 主密钥用于加密保存在数据库中的高德密钥，同时用于签名登录会话。**容器重建或升级时必须保持该值不变**，否则数据库里已加密的高德密钥将无法解密（需在设置页重新填写）。
> - 代码层同时向后兼容旧环境变量名 `DASHBOARD_PASSWORD` / `DASHBOARD_SECRET`。

```yaml
services:
  matedrive:
    build: .
    image: matedrive:local
    restart: always
    depends_on:
      - database
    ports:
      - "3333:3333"
    environment:
      - DB_HOST=database
      - DB_PORT=5432
      - DB_NAME=teslamate
      - DB_USER=teslamate
      - DB_PASSWORD=your_teslamate_db_password
      - MATEDRIVE_PASSWORD=${MATEDRIVE_PASSWORD:?set MATEDRIVE_PASSWORD}
      - MATEDRIVE_SECRET=${MATEDRIVE_SECRET:?set MATEDRIVE_SECRET}
      - TZ=Asia/Shanghai
```

构建并启动：

```bash
docker compose up -d --build
docker compose logs -f matedrive
```

完整编排示例可参考仓库根目录的 [docker-compose.yml](docker-compose.yml)。

### 2. 独立 Docker 运行

```bash
docker build -t matedrive:local .
docker run -d \
  --name matedrive \
  -p 3333:3333 \
  -e DB_HOST=your_database_host \
  -e DB_PORT=5432 \
  -e DB_NAME=teslamate \
  -e DB_USER=teslamate \
  -e DB_PASSWORD=your_password \
  -e MATEDRIVE_PASSWORD=your_login_password \
  -e MATEDRIVE_SECRET=your_long_random_secret \
  -e TZ=Asia/Shanghai \
  matedrive:local
```

### 3. 配置高德地图密钥

启动后访问 `http://localhost:3333` 登录，进入右上角「设置」页填写：

- **JS API Key**（用于行程轨迹与足迹地图展示）
- **安全密钥**（由服务端 `/_AMapService/*` 代理转发，不暴露给浏览器）
- **Web 服务 Key**（用于逆地理编码与中文地址解析）

### 4. 反向代理配置建议

若通过 Nginx / Caddy / Cloudflare 等反向代理暴露到公网（HTTPS），请透传客户端真实 IP 与协议头，以确保登录限流按真实客户端生效以及 `Secure` Cookie 正常工作：

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
```

## 环境变量说明

| 变量名 | 必填 | 说明 |
| --- | --- | --- |
| `DB_HOST` | 是 | TeslaMate PostgreSQL 主机地址（Docker 内通常为 `database`） |
| `DB_PORT` | 否 | 数据库端口，默认 `5432` |
| `DB_NAME` | 否 | 数据库名，默认 `teslamate` |
| `DB_USER` | 否 | 数据库用户名，默认 `teslamate` |
| `DB_PASSWORD` | 是 | 数据库密码 |
| `MATEDRIVE_PASSWORD` | 是 | 首次启动写入数据库的初始登录密码（兼容 `DASHBOARD_PASSWORD`） |
| `MATEDRIVE_SECRET` | 是 | AES-256-GCM 主密钥与会话签名密钥，需持久化保存（兼容 `DASHBOARD_SECRET`） |
| `ALLOWED_DEV_ORIGINS` | 否 | 开发模式允许访问的来源，逗号分隔，默认 `127.0.0.1` |
| `TZ` | 否 | 时区，建议 `Asia/Shanghai` |

## 项目目录结构

```text
.
├── app/                   # Next.js App Router 页面与 API 路由
│   ├── (main)/            # 主视图（首页 / 充电 / 足迹 / 设置）
│   ├── (trip)/            # 行程详情页
│   ├── amap-service/      # 高德安全密钥服务端代理
│   ├── api/               # 后端数据与认证接口
│   └── login/             # 登录页
├── components/            # 页面 UI 组件（地图、胎压、充电曲线、筛选等）
├── hooks/                 # 客户端 React Hooks（车辆选择状态等）
├── lib/                   # 数据库查询、高德封装、加密、会话与评分算法
├── public/                # 静态资源（车型本地回退图、字体、PWA 图标与 sw.js）
├── docs/                  # 架构与接口说明文档
├── proxy.ts               # 全站登录态拦截与 API 缓存控制
├── docker-compose.yml     # Docker Compose 部署编排示例
└── Dockerfile             # 多阶段 Node 22 Alpine 生产镜像构建文件
```

更多模块说明、API 清单与安全/缓存设计请参阅 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 技术栈

- **框架**：Next.js 16 (App Router / Turbopack) + React 19
- **样式与组件**：Tailwind CSS + Radix UI
- **地图服务**：高德地图 JavaScript API 2.0 + Web 服务 API
- **数据库**：PostgreSQL（直连 TeslaMate 库，自动维护 `dashboard_settings`、`coordinate_addresses`、`trip_driving_scores` 辅助表）
- **语言**：TypeScript 5

## 本地开发

```bash
# 安装依赖
npm install

# 复制环境变量模板并按需修改（.env 已被忽略，切勿提交）
cp .env.example .env

# 启动开发服务器
npm run dev

# 代码检查与构建验证
npm run lint
npx tsc --noEmit
SKIP_DB_CONNECTION=true npm run build
```

## 致谢与许可证

- 感谢 [TeslaMate](https://github.com/teslamate-org/teslamate) 提供强大的数据采集基础。
- 感谢 [FelixHsp/tesla-dashboard](https://github.com/FelixHsp/tesla-dashboard) 作为本项目的初始代码基础。
- 本项目遵循 [MIT License](LICENSE) 开源。
