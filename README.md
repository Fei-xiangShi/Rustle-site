# Rustle 官网

[Rustle](https://github.com/Fei-xiangShi/Rustle) 的产品官网：Astro 静态页面 + Cloudflare Worker 数据接口。

- **Astro 7** 静态输出 + **Tailwind CSS v4**，CSS 内联、首屏入场动画纯 CSS 实现
- **歌词演示**：[AMLL](https://github.com/Steve-xmh/applemusic-like-lyrics) 的 `LyricPlayer` 与 `BackgroundRender`（按封面取色的网格渐变），接近视口时才按需加载
- **Lenis** 平滑滚动；滚动显现用单个 IntersectionObserver + CSS 过渡，视差 / 逐字点亮为轻量滚动驱动
- **音频引擎演示**：128 条对数频谱（柱状 / 折线）、L/R 电平、可拖拽 10 段 EQ（预设与应用 `EqualizerPreset` 一致）
- **中英双语**：`/` 为简体中文，`/en/` 为英文
- **动态发布信息**：首屏使用构建快照，JS 独立刷新最新正式版和仓库统计。请求失败保留快照；构建也失败时不显示版本号，使用 GitHub 最新发布链接。

## SEO

- 每种语言独立的 title / description / keywords、canonical、`hreflang`（含 `x-default`）、OG / Twitter 卡片（中英文各一张分享图）
- JSON-LD `@graph`：`WebSite`、`Person`、`SoftwareApplication`（版本、下载直链、截图、功能列表、免费 Offer）、`WebPage`、`FAQPage`
- 页面内常见问题（FAQ）可见文本，与结构化数据一致
- `robots` 允许大图预览与完整摘要；百度 `no-transform` / `applicable-device`；Atom 版本订阅
- `sitemap-index.xml`（含 hreflang、lastmod、changefreq、priority）、`robots.txt`、[`llms.txt`](https://llmstxt.org)
- IndexNow 密钥文件与推送脚本；可选百度普通收录推送
- 性能：中文标题字体按实际用字子集化（约 18 KB，`unicode-range` 限定 CJK）、拉丁字体度量匹配回退（无布局偏移）、首屏以下区块 `content-visibility: auto`、WebGL 与 AMLL 延迟到空闲或接近视口时初始化

## 开发

```bash
pnpm install
pnpm dev          # http://localhost:4321
pnpm check        # 类型检查
pnpm build        # 输出到 dist/
pnpm preview      # 预览 dist/
```

## 官网与客户端 API

生产站点默认域名为 `https://rustle.fxs.life`。使用 `pnpm preview:worker` 本地联调，单独运行 Astro 或仅部署 `dist/` 不提供以下接口。

### `GET /api/release`

`manifestUrl` 和 `signatureUrl` 分别指向该版本的原始清单和 Ed25519 分离签名。GitHub API 未列出时为 `null`；回退到正式版清单时返回按标签构造的预期地址，旧版本可能没有签名文件。客户端仅信任内置公钥，拒绝缺失或无效的签名，不使用历史缓存发起更新。

返回 GitHub 标记为 Latest 的正式版，边缘缓存 15 分钟。客户端用 `version`（不含 `v`）按语义版本比较，`tag` 保留原始标签。`publishedAt` 为 UTC ISO 时间，`pageUrl` 为该版发布页，`checksumsUrl` 为校验文件地址或 `null`。

`assets` 按 `windowsMsi`、`windowsExe`、`macArm`、`macIntel`、`linux` 索引，每项为 `{ name, url, size }`，大小单位为字节。缺失的安装包不返回对应键，请引导用户访问 `pageUrl`。官网不记录访客版本、不做更新提醒。

#### 客户端每日检查量（私有）

桌面端更新请求使用专属 User-Agent，例如 `Rustle/0.6.5 (windows; x86_64; daily; msi)`。Worker 在读取缓存前向 Analytics Engine 写入 `blob1` 检查方式（`daily` 自动或 `manual` 手动）、`blob2` 系统、`blob3` 构建架构、`blob4` 客户端版本、`blob5` 安装类型（`msi`、`portable`、`appimage`、`app`）。无法识别或旧格式未提供安装类型时记为 `unknown`。包含命中缓存和上游失败的请求，不写入 IP、设备 ID 或原始 UA。没有专属 User-Agent 的请求不计入统计。

部署 Worker 后，用新客户端手动检查一次以创建数据集。打开 Cloudflare → Workers & Pages → rustle-site → Metrics → Edit → Add panel → Build panel，选择 SQL 和时间序列图。在面板中选择时间范围（如最近 30 天），不要在 SQL 中重复添加时间过滤条件，否则会返回 422。此面板按系统显示自动检查趋势；验证手动检查时可暂时将 `daily` 改为 `manual`。

```sql
SELECT toStartOfDay(timestamp) AS day_utc, blob2 AS platform, COUNT(*) AS checks
FROM events.analyticsEngine.rustle_update_checks
WHERE blob1 = 'daily'
GROUP BY day_utc, platform
ORDER BY day_utc ASC
```

将 `blob2` 改成 `blob3` 或 `blob4` 并调整别名与分组，即可按架构或版本查看。面板的 Analytics SQL API 自动加权，下面的独立 Analytics Engine SQL API 则需手动加权。

部署 Worker 后，首次写入会创建数据集。设置 `CF_ACCOUNT_ID` 和具有 `Account Analytics: Read` 权限的 `CF_ANALYTICS_TOKEN`，在本地查询（不要把令牌打包进网站或客户端）：

```bash
curl -fsS "https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT_ID/analytics_engine/sql" \
  -H "Authorization: Bearer $CF_ANALYTICS_TOKEN" --data-binary @- <<'SQL'
SELECT toStartOfInterval(timestamp, INTERVAL '1' DAY) AS day_utc,
       blob1 AS check_type, SUM(_sample_interval) AS requests
FROM rustle_update_checks
WHERE timestamp >= NOW() - INTERVAL '30' DAY
GROUP BY day_utc, check_type
ORDER BY day_utc DESC, check_type
SQL
```

只看 `daily` 估算每日联网启动的客户端数，不要加上 `manual`。这是按 UTC 分组的请求量而非去重人数：本地日期与 UTC 可能不同，离线、跨天常驻会漏计，多设备、清缓存或伪造请求会重复计入。高流量时结果可能为采样估算值。

### `GET /api/stats`

返回 `{ stars, downloads }`，边缘缓存 1 小时。下载量为所有公开发布（含预发布）的 MSI、EXE、DMG、AppImage 下载次数之和，不含校验文件、元数据或包管理器独立统计，不代表独立用户数。

两个接口成功均返回 HTTP 200 JSON。`/api/release` 的 15 分钟缓存失效后，若 GitHub API 和正式版清单均不可用，则返回当前边缘节点最近 7 天内缓存的上一次成功结果，响应头标记 `X-Rustle-Cache: stale`，不延长历史缓存有效期。节点首次访问、缓存被提前清除或超过 7 天时没有历史结果可用。没有可用结果时返回 HTTP 503 和 `{"error":"github_unavailable"}`，不能判定已是最新版。`/api/stats` 不使用历史缓存。

## 部署

### Cloudflare Workers（推荐）

`wrangler.jsonc` 将 `/api/*` 交给 `src/worker.ts`，其余页面优先使用静态资源。可选执行 `pnpm exec wrangler secret put GITHUB_TOKEN` 配置只读令牌，减少匿名限流；本地使用 `.dev.vars`。构建环境变量和 Worker Secret 需分别设置。

```bash
pnpm deploy              # 构建并 wrangler deploy
pnpm preview:worker      # 构建后用 wrangler dev 本地模拟
```

Workers Builds 控制台：构建命令 `pnpm run build`，部署命令 `npx wrangler deploy`。

### Cloudflare Pages（仅静态快照，不含 API）

```bash
pnpm deploy:pages        # 构建并 wrangler pages deploy dist
```

或在 Pages 控制台连接仓库：构建命令 `pnpm run build`，输出目录 `dist`。

### 部署后通知搜索引擎

```bash
pnpm submit              # IndexNow（Bing / Yandex 等）；设置 BAIDU_PUSH_TOKEN 时同时推送百度
```

### 构建变量（均可选）

| 变量                         | 作用                                                                                                        |
| :--------------------------- | :---------------------------------------------------------------------------------------------------------- |
| `SITE_URL`                 | 站点根地址，用于 canonical、hreflang、OG、sitemap、robots.txt 与 llms.txt，默认 `https://rustle.fxs.life` |
| `GITHUB_TOKEN`             | 构建时请求 GitHub Release API 用，避免匿名限流                                                              |
| `GOOGLE_SITE_VERIFICATION` | Google Search Console 验证码                                                                                |
| `BING_SITE_VERIFICATION`   | Bing Webmaster 验证码（`msvalidate.01`）                                                                  |
| `BAIDU_SITE_VERIFICATION`  | 百度搜索资源平台验证码                                                                                      |
| `SO360_SITE_VERIFICATION`  | 360 站长平台验证码                                                                                          |
| `SOGOU_SITE_VERIFICATION`  | 搜狗站长平台验证码                                                                                          |
| `BAIDU_PUSH_TOKEN`         | `pnpm submit` 使用的百度普通收录 token                                                                    |

## 内容与素材

| 位置                            | 内容                                                                                                        |
| :------------------------------ | :---------------------------------------------------------------------------------------------------------- |
| `src/i18n/zh.ts` / `en.ts`  | 全部页面文案（含 SEO 标题、描述、关键词与 FAQ）                                                             |
| `src/config/site.ts`          | 仓库地址、包管理器命令、回退版本号、作者与站长验证                                                          |
| `src/assets/screenshots/`     | 应用截图：歌词页（首屏）、首页、音频引擎                                                                    |
| `src/data/lyrics.ts`          | 演示歌词（原创）与封面                                                                                      |
| `src/scripts/audio-engine.ts` | EQ 预设数值（与应用 `settings.rs` 同步）                                                                  |
| `scripts/generate-assets.mjs` | 从 Rustle 仓库生成图标与 favicon，并用截图合成中英文 OG 分享图、演示封面：`pnpm assets [rustle 仓库路径]` |
| `scripts/subset-cjk-font.mjs` | 按标题类文案生成 Noto Serif SC 子集，`dev` / `build` 前自动运行；离线时沿用已有文件                     |

## 许可

歌词演示使用的 `@applemusic-like-lyrics/core` 以 AGPL-3.0 授权。
