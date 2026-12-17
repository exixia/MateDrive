# MateDrive 架构与模块说明

本文档说明 MateDrive 的目录组织、页面与接口设计、零 `.env` 本地持久化配置、动态车漆着色、数据库零侵入边界以及缓存/安全策略，便于本地调试与后续扩展。

## 1. 整体架构

```mermaid
flowchart TD
    Browser["浏览器 / PWA 客户端 (useCachedFetch + SWR 内存缓存)"]
    Proxy["proxy.ts 会话认证、两步初始化拦截与缓存头控制"]
    Pages["App Router 页面 (4 主 Tab + 二级推入页 + /setup)"]
    API["API Routes (/api/* + 三层内存水位缓存)"]
    LocalData[("本地持久目录 /app/data (.secret + config.json)")]
    AmapProxy["高德代理 (/_AMapService -> /amap-service)"]
    PG[("TeslaMate PostgreSQL (原表 100% 只读)")]
    AmapAPI["高德 restapi.amap.com"]
    GitHub["GitHub Releases API (6h 缓存 + 3s 超时)"]

    Browser --> Proxy
    Proxy --> Pages
    Proxy --> API
    Proxy --> AmapProxy
    Proxy -.读取引导状态.-> LocalData
    Pages --> API
    API --> LocalData
    API --> PG
    API --> AmapAPI
    API --> GitHub
    AmapProxy --> AmapAPI
    AmapProxy --> LocalData
    AmapProxy --> PG
```

## 2. 页面路由

- **一级主页面（底部浮动毛玻璃胶囊导航，顶栏不放 Logo）**：
  | 路由 | 对应文件 | 说明 |
  | --- | --- | --- |
  | `/` | `app/(main)/page.tsx` | 极简车况画廊：明暗双主题切换（同步 `theme-color`）、五格分段电池条、本地去底三段金属漆车型图、驻车掉电感知、方案 B 胎压异常提醒、页脚刷新时间与条件式更新胶囊 |
  | `/charges` | `app/(main)/charges/page.tsx` | 充电页（`SegmentedControl` 切换「充电记录 \| 电池健康」）：周期汇总、AC/DC 占比条、联动柱状图、峰谷电费展示与键盘可访问的电池衰减趋势 |
  | `/analytics` | `app/(main)/analytics/page.tsx` | 分析页：4 项原生摘要、双 Y 轴温度-能耗关联图（过滤短途噪点、支持键盘点选）、驾驶分析四维进度条与亮点行程 |
  | `/footprint` | `app/(main)/footprint/page.tsx` | 足迹页：全屏高德地图（「城市足迹」流动贝塞尔飞线 + 枢纽光环 / 「轨迹热力」城市对数热力光晕 + 发光橙色走廊）、全局日期浮层与 GPU 动效上拉行程抽屉 |

- **二级页面与引导页（隐藏底部导航，二级页统一使用半透明毛玻璃 `SecondaryTopBar`）**：
  | 路由 | 对应文件 | 说明 |
  | --- | --- | --- |
  | `/charges/[id]` | `app/(main)/charges/[id]/page.tsx` | 充电详情：交互式双轴功率/电量曲线（去边缘瞬态尖峰 + 平滑 SOC 虚线）、核心指标网格、唯一电费明细区（原库 / 峰谷切分 / 手动补录） |
  | `/trip/[id]` | `app/(trip)/trip/[id]/page.tsx` | 行程详情：底部渐隐高德轨迹地图、斜纹电量消耗条、三列核心 KPI、对称次级遥测网格（含续航达成率、峰值回收功率、条件海拔变化）与驾驶评分 |
  | `/settings` | `app/(main)/settings/page.tsx` | 设置页：峰谷电价规则、高德地图密钥、TeslaMate 数据库热重载连接、车型底图版本指定、修改密码、条件 PWA 引导、退出登录与「关于」区块 |
  | `/login` | `app/login/page.tsx` | 极简无框单密码登录页（含 28px 品牌 Logo 与本地版本号水印） |
  | `/setup` | `app/setup/page.tsx` | 两步强制初始化引导页（步骤 1：重置内置密码并重登；步骤 2：填写并测试 TeslaMate 数据库连接 + 选填高德密钥） |

## 3. API 路由清单

除 `/api/auth/login` 外，所有 `/api/*` 均受 `proxy.ts` 登录态拦截保护，且响应头默认附带 `Cache-Control: no-store`。只读业务查询接口支持 `?refresh=1` 强制穿透服务端缓存，并返回 `X-MateDrive-Cache: HIT | MISS`。

| 路由 | 方法 | 职责 |
| --- | --- | --- |
| `/api/auth/login` | `POST` | 密码校验、签发 `md_session` `HttpOnly` Cookie；支持反代真实 IP 识别与限流（15 分钟 8 次）；返回当前是否需要进入 `/setup` |
| `/api/auth/logout` | `POST` | 清除 `md_session` Cookie |
| `/api/setup/status` | `GET` | 查询两步初始化状态（`mustChangePassword`、`dbConfigured`、脱敏后的当前数据库/高德配置） |
| `/api/setup/password` | `POST` | 首次强制修改初始密码，写入本地配置并主动清除会话 Cookie 要求重新登录 |
| `/api/setup/test-db` | `POST` | 使用临时连接实时测试 PostgreSQL 连通性并校验 TeslaMate `cars` 表是否存在，返回中文错误诊断 |
| `/api/setup/db` | `POST` | 测试并保存 AES-256-GCM 加密的数据库配置（及可选高德密钥），调用 `resetPool()` 热重载连接池并初始化辅助表 |
| `/api/version` | `GET` | 读取 `package.json` 版本号并查询 GitHub Releases Latest API（服务端缓存 6 小时，3 秒超时静默降级，并发请求去重） |
| `/api/vehicles` | `GET` | 获取车辆基础信息列表（已过滤 `vin` / `eid` / `vid`，附带用户手动指定的 `model_override`） |
| `/api/status` | `GET` | 获取实时电量、续航、温湿度、空调状态、胎压（兼容旧库）、软件版本、位置、当前驻车掉电感知与电池健康度 |
| `/api/trips` | `GET` | 分页获取行程列表（CTE 先分页再按主键关联坐标），支持车辆、时间范围与归一化城市筛选 |
| `/api/trips/[id]/score` | `GET` | 计算并缓存行程驾驶评分（加速、刹车、平稳度、能效、综合分） |
| `/api/charges` | `GET` | 获取周期全量充入电量、次数、总时长、AC/DC 电量占比、联动柱状图分桶及列表（含原库/手动/峰谷费用计算） |
| `/api/charges/[id]/cost` | `PUT` | 保存或清除单次充电的手动补录费用（写入 `dashboard_settings`，零侵入原表） |
| `/api/battery-health` | `GET` | 基于历史高电量（≥75%）充电记录反推满电续航基准与长期电池健康衰减趋势 |
| `/api/analytics` | `GET` | 周期原生摘要、温度-能耗 6 温区分桶分析（含 `<-10°` / `-10~0°`）、驾驶评分聚合与亮点行程 |
| `/api/footprint` | `GET` | 归一化城市足迹聚合（含访问次数、总里程、经纬度）与命中部分索引 `positions_car_id_date__ideal_battery_range_km_IS_NOT_NULL_index` 的轨迹点位 |
| `/api/geofences` | `GET` | 只读读取 TeslaMate 原库 `geofences` 列表供设置页配置峰谷规则 |
| `/api/settings` | `GET` / `PUT` | 读取/更新密码、高德密钥、数据库连接（热重载）、语言与单位偏好、地图源、峰谷电价规则与车型底图覆盖配置 |
| `/api/preferences` | `GET` / `PUT` | 读取/更新界面语言、里程/温度/货币/时间制及地图源偏好，自动同步 `md_locale` Cookie 与 `/app/data/config.json` |
| `/api/map-config` | `GET` | 返回当前地图引擎（`osm` / `amap`）与高德 JS API Key |
| `/_AMapService/*` | `GET` / `POST` | 通过 `next.config.js` 重写至 `app/amap-service/[...path]/route.ts`，服务端解密注入 `jscode` 后转发至高德接口 |

## 4. 零 `.env` 持久化与动态连接池

- **本地配置目录（`lib/app-config.ts`）**：默认读写 `/app/data`（本地开发为 `./data`，可通过 `MATEDRIVE_DATA_DIR` 覆盖），所有文件采用临时文件 + `rename` 原子写入与 `0600` 权限：
  - `.secret`：未提供 `MATEDRIVE_SECRET` 时自动生成 32 字节随机十六进制主密钥。
  - `config.json`：保存登录密码 scrypt 哈希、`mustChangePassword` 标志、`sessionVersion`、使用 AES-256-GCM 加密的数据库连接配置与高德密钥，以及 `preferences`（界面语言、里程/温度/货币/时间制、地图引擎）。
- **轻量级国际化与单位体系（`lib/i18n/`、`lib/units.ts`、`lib/teslamate-settings.ts`）**：
  - 无 URL 路由前缀，采用 `locales/zh.json`、`locales/en.json` + 中央语言注册表 `SUPPORTED_LOCALES` + React Context（`PreferencesProvider`），在 `app/layout.tsx` 服务端结合 `config.json`、`md_locale` Cookie 与 `Accept-Language` 完成首屏 SSR 解析，避免闪烁；缺失或意外留空的词典键自动回退至 `locales/en.json`。
  - **新增语言包扩展清单（仅需 3 步）**：
    1. 在 `locales/` 新增 `<code >.json`（以 `locales/en.json` 为模板，保持同结构扁平 key 与 `{var}` 占位符一致，如 `ja.json`、`zh-TW.json`）。
    2. 在 `lib/i18n/config.ts` 的 `SUPPORTED_LOCALES` 追加元数据（`code`、`bcp47`、`nativeLabel`、`shortLabel`、`defaultCurrency`、`matchPrefixes`；按前缀长度降序匹配，区域变体如 `zh-tw` / `zh-hant` 自动优先于 `zh`）。
    3. 在 `lib/i18n/messages.ts` 的 `LOADERS` 注册对应的动态 `import()`（`Record<SupportedLocale, ...>` 提供编译期漏配检查）。
    - 完成以上 3 步后，设置页「界面语言」选项、登录/引导页 `LanguageSwitch`（≥3 语种自动切换为下拉菜单）、SSR `Accept-Language` 解析、客户端 `navigator.languages` 匹配及 API 校验均自动生效，无需改动业务页面。
  - 默认只读继承 TeslaMate `settings` 表的 `unit_of_length`、`unit_of_temperature`、`unit_of_pressure`（缺失时按 `mi→psi`/`km→bar` 兜底），支持在设置页覆写并即时生效；时间与数字统一使用原生 `Intl.DateTimeFormat` / `Intl.NumberFormat`。
- **双引擎多地图源切换（`components/maps/`）**：
  - 所有后端 API 与数据库查询严格保持原始 WGS-84 坐标；仅在 `AmapCanvas.tsx` / `AmapTripMap.tsx` 内部执行 `WGS-84 → GCJ-02` 偏移转换。
  - `FootprintMapCanvas.tsx` 与 `TripMap.tsx` 通过 `next/dynamic({ ssr: false })` 按需加载高德或免 Key 的 `LeafletCanvas.tsx` / `LeafletTripMap.tsx`（OpenStreetMap 瓦片 + 明暗主题滤镜自适应，自定义 Canvas 图层 1:1 复刻城市流动贝塞尔飞线、枢纽呼吸光环、离屏密度热力光晕与琥珀橙发光走廊线，并支持屏幕空间标签防碰撞）。
- **环境变量兜底兼容**：若显式传入 `DB_HOST` / `MATEDRIVE_PASSWORD` / `MATEDRIVE_SECRET`，服务端自动读取并跳过对应初始化步骤。
- **连接池热重载（`lib/database.ts`）**：通过延迟初始化的 `getPool()` 与 `pool` Proxy 替代启动写死连接池；用户在引导页或设置页修改数据库参数后调用 `resetPool()` 平滑释放旧池并清空服务端缓存，无需重启容器。

## 5. 本地车型资产与动态车漆着色

- `public/cars/` 内置 8 款车型去底透明 PNG（`<id>.png`）及 7 张车身漆面 Alpha 遮罩（`<id>-mask.png`，排除车窗、车灯、轮毂与轮廓线；Cybertruck 保持不锈钢原色）。
- 前端组件 `components/CarIllustration.tsx` 采用三层合成渲染全系 14 款官方金属/珠光车漆（`isolation: isolate` 防混合穿透，Cybertruck 无遮罩跳过第 2、3 层直出原图）：第 1 层为去底透明车辆 PNG；第 2 层在 `mask-image` 裁切容器内对底图副本施加内联 SVG 滤镜（`sRGB` 下 `feColorMatrix` Rec.709 感知亮度提取 → `0.55px` 微高斯降噪 → 65 阶 `feComponentTransfer` 金属清漆 LUT 映射 → `feComposite` 锁定原始 Alpha）；第 3 层叠加受遮罩裁切的 `mix-blend-mode: soft-light` 棚拍柔光箱与垂直地平线反射渐变。年度回顾海报（`components/RecapShareModal.tsx`）同步使用 `getPaintCanvasLut256` 256 阶像素级 LUT 与 `soft-light` 渐变，保证 iOS Safari 与桌面端导出质感 1:1 一致；深色主题棚拍背光与地面投影仍由纯 CSS 驱动，避免 SSR/CSR 水合闪烁。

## 6. 数据库表与零侵入边界

MateDrive 对 TeslaMate 原有表（`cars`、`drives`、`positions`、`states`、`updates`、`charging_processes`、`charges`、`geofences`、`addresses`）**100% 只读**，仅按需维护 3 张辅助表：

- `dashboard_settings`（`lib/settings.ts`）：保存同步的密码哈希、高德密钥及 JSON 业务配置（`tariff_rules` 峰谷电价规则、`manual_charge_costs` 手动补录电费、`car_model_overrides` 车型版本覆盖）。
- `coordinate_addresses`（`lib/database.ts` / `lib/address-cache.ts`）：通过 `UNNEST` 批量读写缓存高德逆地理编码结果（并发上限 3）。
- `trip_driving_scores`（`lib/database.ts`）：缓存行程驾驶评分。

## 7. 缓存策略、复用组件与安全边界

1. **客户端请求与复用组件**：
   - `hooks/use-cached-fetch.ts` 统一封装客户端 SWR 内存缓存、`AbortController` 竞态清理与失败重试状态。
   - 公共基础组件 `components/SegmentedControl.tsx`、`components/Stat.tsx`、`components/SecondaryTopBar.tsx`、`components/DateFilterSheet.tsx` 收口交互热区与 6 档字阶（`11 / 12 / 14 / 16 / 22 / 32px`）。
2. **服务端三层有界内存缓存（`lib/server-cache.ts`）**：
   - 第 1 层（不可变详情，24h LRU）：已结束的单条行程轨迹与充电曲线。
   - 第 2 层（数据水位版本号 + 30min 兜底）：`getCarDataVersion(carId)`（20s 缓存）感知新行程/新充电，未变动时历史列表/统计/分析/足迹直接命中内存。
   - 第 3 层（基础/实时）：车辆与围栏 5min，实时车况 5s 并发合并防抖。
3. **会话与密钥加密**：
   - 会话使用 HMAC-SHA256 签名，有效期 14 天，`HttpOnly` + `SameSite=Lax`，HTTPS 下自动 `Secure`；改密后递增 `sessionVersion` 使旧会话失效。
4. **PWA 缓存策略（`public/sw.js`，`v5`）**：
   - 显式跳过 `/api/*`、`/_AMapService*`、`/amap-service*`、`/login`、`/setup`、`/settings` 以及 Next.js RSC 请求；页面导航使用 `cache: 'no-store'`；仅对 `/_next/static/*`、`/cars/*`、`/logo.svg`、`/apple-touch-icon.png`、`/icon-192.png`、`/icon-512.png` 与 `/manifest.json` 启用 Cache-First。
