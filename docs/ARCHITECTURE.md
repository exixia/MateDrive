# MateDrive 架构与模块说明

本文档说明 MateDrive 的目录组织、页面与接口设计、数据库辅助表以及安全/缓存边界，便于本地调试与后续扩展。

## 1. 整体架构

```mermaid
flowchart TD
    Browser["浏览器 / PWA 客户端"]
    Proxy["proxy.ts 认证拦截与缓存头控制"]
    Pages["App Router 页面"]
    API["API Routes (/api/*)"]
    AmapProxy["高德代理 (/_AMapService -> /amap-service)"]
    PG[("TeslaMate PostgreSQL")]
    AmapAPI["高德 restapi.amap.com"]
    TeslaCDN["Tesla Compositor 外观图"]

    Browser --> Proxy
    Proxy --> Pages
    Proxy --> API
    Proxy --> AmapProxy
    Pages --> API
    Pages -.-> TeslaCDN
    API --> PG
    API --> AmapAPI
    AmapProxy --> AmapAPI
    AmapProxy --> PG
```

## 2. 页面路由

| 路由 | 对应文件 | 说明 |
| --- | --- | --- |
| `/login` | `app/login/page.tsx` | 单密码登录页，验证通过后跳回原目标页 |
| `/` | `app/(main)/page.tsx` | 首页：实时车况、车辆外观图（含本地图片回退）、多车切换、胎压示意、周期统计与行程列表 |
| `/trip/[id]` | `app/(trip)/trip/[id]/page.tsx` | 行程详情：高德轨迹地图、起终点信息、能耗/极速/功率数据与驾驶评分 |
| `/charges` | `app/(main)/charges/page.tsx` | 充电列表：周期总充入电量与单次充电概览 |
| `/charges/[id]` | `app/(main)/charges/[id]/page.tsx` | 充电详情：高德逆地理编码地址、充入/电表用电、费用、续航增加与交互式功率/电量双曲线 |
| `/footprint` | `app/(main)/footprint/page.tsx` | 行车足迹：城市访问聚合与高德轨迹地图 |
| `/settings` | `app/(main)/settings/page.tsx` | 设置页：修改密码、配置/清除高德三组密钥、PWA 安装提示与退出登录 |

## 3. API 路由清单

除 `/api/auth/login` 外，所有 `/api/*` 均受 `proxy.ts` 登录态拦截保护，且响应头默认附带 `Cache-Control: no-store`。

| 路由 | 方法 | 职责 |
| --- | --- | --- |
| `/api/auth/login` | `POST` | 密码校验、签发 `md_session` `HttpOnly` Cookie；按 `cf-connecting-ip` / `x-real-ip` / `x-forwarded-for` 识别客户端 IP 并限流（15 分钟 8 次） |
| `/api/auth/logout` | `POST` | 清除 `md_session` Cookie |
| `/api/vehicles` | `GET` | 获取车辆基础信息列表（已过滤 `vin` / `eid` / `vid` 等敏感字段） |
| `/api/status` | `GET` | 获取车辆最新电量、续航、温湿度、胎压（兼容无胎压列的旧版 TeslaMate 库）、状态、软件版本与位置 |
| `/api/stats` | `GET` | 获取周期内的行驶里程、行程次数、表显续航消耗与充入电量 |
| `/api/trips` | `GET` | 分页获取行程列表，支持按车辆和周期筛选 |
| `/api/trips/[id]/score` | `GET` | 计算并缓存行程驾驶评分（加速、刹车、平稳度、能效、综合分） |
| `/api/charges` | `GET` | 获取选定周期内的充电记录与总充入电量 |
| `/api/footprint` | `GET` | 获取城市足迹聚合（通过 `d.start_position_id = p.id` 主键关联）与按 `(car_id, date)` 索引分页的轨迹点 |
| `/api/settings` | `GET` / `PUT` | 读取高德配置状态（掩码/配置标记）；更新密码与高德密钥 |
| `/api/map-config` | `GET` | 返回高德 JS API Key 供前端按需加载高德 JS SDK |
| `/_AMapService/*` | `GET` / `POST` | 通过 `next.config.js` 重写至 `app/amap-service/[...path]/route.ts`，服务端解密注入 `jscode` 后转发至高德接口 |

## 4. 数据库表说明

MateDrive 直连 TeslaMate 既有 PostgreSQL 数据库，只读访问 `cars`、`drives`、`positions`、`states`、`updates`、`charging_processes`、`charges`、`geofences`、`addresses`，并按需自动维护以下 3 张辅助表：

- `dashboard_settings`（`lib/settings.ts`）：保存登录密码 scrypt 哈希与 AES-256-GCM 加密后的高德密钥。
- `coordinate_addresses`（`lib/database.ts` / `lib/address-cache.ts`）：缓存高德逆地理编码结果，减少外部接口调用。
- `trip_driving_scores`（`lib/database.ts`）：缓存已计算完成的行程驾驶评分。

## 5. 安全与 PWA 缓存边界

1. **会话与密钥加密**：
   - 会话使用 HMAC-SHA256 签名，有效期 14 天，`HttpOnly` + `SameSite=Lax`，在 HTTPS 或反向代理 `X-Forwarded-Proto: https` 下自动启用 `Secure`。
   - 加密主密钥取自 `MATEDRIVE_SECRET`（向后兼容 `DASHBOARD_SECRET`），必须持久化保存，容器重建不可变更。
2. **PWA 缓存策略（`public/sw.js`）**：
   - 显式跳过 `/api/*`、`/_AMapService*`、`/amap-service*`、`/login`、`/settings` 以及 Next.js RSC 请求，杜绝敏感数据或旧登录态缓存。
   - 页面导航始终使用 `fetch(request, { cache: 'no-store' })`，仅在断网时回退到静态 `/offline.html`。
   - 仅对 `/_next/static/*`、`/icons/*`、`/cars/*` 和 `/manifest.json` 启用 Cache-First。
