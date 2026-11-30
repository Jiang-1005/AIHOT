# 把 教育AI HOT 部署到 Vercel + Neon（准备说明）

这是内部站。公开页已全站 noindex，`robots.txt` 为 `Disallow: /`，响应带 `X-Robots-Tag: noindex, nofollow`。  
**本仓库的准备只写到「可以部署」为止：不会替你登录、建账号或执行 `vercel deploy`。**

## 费用（2026 年 11 月）

- **Vercel Hobby**：个人、非商用免费。函数默认超时较短（约 10 秒），流量和构建时长有额度。适合先验证。
- **Vercel Pro**：**20 美元 / 席 / 月**。函数超时更宽（约 60 秒，可再调高），适合给团队当日常入口。
- **Neon**：有免费额度可先建库；生产流量再升套餐。选 **pooled（带 `-pooler` 主机名）** 的连接串给 Vercel。

内部团队如果要用固定网址、多人访问，预算上按 Pro $20/席/月来想即可；先用 Hobby 验证也可以。

## 架构

- **Vercel**：网页（React Router SSR）+ API（Fastify，无监听进程、无 heartbeat、无 worker watchdog）。
- **Neon Postgres**：站点数据。Vercel 上每条请求短连接（`DATABASE_POOL_MAX=1`，遇到 Neon pooler 会关闭预处理语句）。
- **这台盒子**：每日导入、抓取、打分、worker 仍在本地 Docker 跑，写进 Neon（以及本地 `/data`，现有盒子站继续用本地库也可以，见下方注意）。
- `voices.json`、`content-tags.json` 通过 `site_blobs` 表同步到 Neon，Vercel 冷启动时灌进 `/tmp`。Logo 用 `apps/web/public/logos/`。

现有盒子上的 Docker 站、gate-proxy、Cloudflare tunnel **不要为这次准备而重启或替换**，除非只同步了代码并 `docker compose restart api web`。

## C J 需要做的最少步骤

1. **登录 Vercel**（[vercel.com](https://vercel.com)），用已有 GitHub 账号把本仓库 `KKKKhazix/AIHOT` 引进来，建一个项目。Framework 选 Other（仓库里已有 `vercel.json`）。Hobby 或 Pro 自选。
2. **登录 Neon**（[neon.tech](https://neon.tech)），新建一个 Postgres 项目，区域选 **新加坡**（AWS `ap-southeast-1`），与 Vercel 函数区域 `sin1` 同区。复制 **pooled** 连接串（主机名一般带 `-pooler`）。不要把完整连接串贴进群聊或提交进 git。
3. 在 Vercel 项目 **Settings → Environment Variables** 填写下面这些变量（Production，需要的话 Preview 也填）。**只填值，不要把值发回聊天里。**

| 变量 | 是否必填 | 说明 |
|---|---|---|
| `DATABASE_URL` | 必填 | Neon **pooled** 连接串 |
| `DATABASE_SSL` | 建议 `true` | 连 Neon 时走 SSL |
| `DATABASE_POOL_MAX` | 建议 `1` | Serverless 下每个实例 1 条连接 |
| `SITE_URL` | 必填 | 上线后的站点源，如 `https://你的项目.vercel.app`（绑定期后再改成固定域名） |
| `API_BASE_URL` | 必填 | 与 `SITE_URL` **相同**（网页服务端在同一部署里请求 API） |
| `SESSION_SECRET` | 必填 | 随机长串，至少 8 位，生产启动检查会读 |
| `IMG_PROXY_SIGN_SECRET` | 必填 | 随机长串，图片代理签名 |
| `ADMIN_PASSWORD` | 必填（或改配飞书登录） | 至少 12 位；生产环境没有后台密码或飞书登录会拒启动 |
| `TRUST_PROXY` | 建议 `true` | Vercel 在前面做反向代理 |
| `EDU_HOT_GATE_ENABLED` | 可选，默认关 | 写成 `true` 才打开应用内密码门 |
| `EDU_HOT_GATE_PASSWORD` | 开门时必填 | 访问密码，**不要打印、不要写进文档** |
| `MCP_ALLOWED_HOSTS` | 可选 | 若 MCP 还要从别的域名访问，逗号分隔主机名 |
| `AIHOT_RELEASE` | 可选 | 显示在 /api/health，便于确认新版本 |

4. 把本地库导到 Neon、跑迁移、同步目录（**在这台盒子上、由我们或你在填好 `DEST_DATABASE_URL` 之后执行**；脚本不会打印连接串）：

```bash
# 从本地 Docker 库导出并恢复到 Neon
DEST_DATABASE_URL='（Neon 连接串，只写在环境里）' ./scripts/export-to-neon.sh

# 若导出时库还没有 0128 迁移，在目标库再跑一次
DATABASE_URL='（同一条 Neon 连接串）' npm run db:migrate

# 把 voices / content-tags 写入 site_blobs，给 Vercel 读
DATABASE_URL='（同一条 Neon 连接串）' node scripts/sync-site-blobs.ts
```

5. 在 Vercel 上触发一次部署（Import 后的首轮构建，或之后的 git 推送）。不要在准备阶段执行登录或部署。
6. 若要开密码门：在 Vercel 环境变量里设 `EDU_HOT_GATE_ENABLED=true` 和 `EDU_HOT_GATE_PASSWORD`，再部署。未设密码却开门，进程会拒绝启动。本地 Docker **不要**开这个开关，继续用现有的盒子 gate-proxy。

## 上线后盒子上的每日导入

Worker 和导入脚本只要把 `DATABASE_URL` 指向 Neon，就会直接写云库。建议：

- 导入 voices / 标签之后跑 `DATABASE_URL=… node scripts/sync-site-blobs.ts`，Vercel 才能读到新目录。
- 如果盒子 Docker 站仍要看同一份数据，需要让容器内 `DATABASE_URL` 也指向 Neon，或继续用本地库（两套库会分叉，需自己决定）。默认准备是：**Vercel 读 Neon，盒子 Docker 仍读本地 Postgres**，由导出脚本做一次性迁移，日常增量再协商。

## 构建与入口

- 网页：`npm run build -w @aihot/web`（本地已验证）。
- Vercel 从 Git 构建时运行 `node scripts/build-vercel-output.mjs`，将 `deploy/vercel-api.ts` 与 React Router 的 SSR 产物分别打包成函数，并生成 `.vercel/output`。不再使用 `api/index.ts` 和 `api/ssr.ts` 两条函数路由。
- 运行时需要 **Node 24**（`package.json` 的 `engines` 是 `>=24.22.1 <25`）。不要写成没有上界的 `>=24`：Vercel 会因此改用更新的主版本。预览页的服务端请求走本部署的 `VERCEL_URL`，不走 `API_BASE_URL`。`sanitize-html` 的 `htmlparser2` 固定在带 CommonJS 构建的 `10.1.0`。

## 仍需你本人完成的登录

- Vercel 账号登录、创建项目、填写环境变量、点部署。
- Neon 账号登录、创建数据库、复制连接串。
- （可选）把 Vercel 项目绑到团队要的固定域名。


## 每日导入如何同时写 Neon

日常导入仍只写盒子上的 Docker Postgres（本地库是源，脚本不会改它）。导入结束后在盒子上再跑一次同步即可把数据推到 Neon，供 Vercel 读取：

```bash
# 在 /workspace/edu-hot，先读取 Neon 连接串（不要打印、不要 set -x）
set -a; . /workspace/edu-hot/.secrets/neon.env; set +a
./scripts/sync-to-neon.sh
```

`sync-to-neon.sh` 会：用 DoH 解析真实 Neon IP（绕过盒子上的假 IP DNS）→ 把本地 Docker 库只读拷进 Neon 的 `hot_stage`，在一个短事务里与 `public` 换表（线上读不到半截数据；空的本地 `site_blobs` 不会覆盖线上目录）→ 在 direct 上跑迁移 → 把 `.data/voices.json` 和 `content-tags.json` upsert 进 `site_blobs`（`updated_at` 前进，Vercel 实例会在约 15 秒内刷新 `/tmp` 缓存）→ 按标签 `edu-hot-public` 删除生产环境的 Vercel CDN 缓存，让下一趟访问打到新数据。

公开 SSR 页面和 `GET /api/site/*` 的 CDN 策略是 `Vercel-CDN-Cache-Control: public, s-maxage=600, stale-while-revalidate=300`（2026-11-17 起 SWR 从一天缩到 5 分钟：没清缓存时，访客最晚在同步后 15 分钟拿到新数据），并带 `Vercel-Cache-Tag: edu-hot-public`。带 `aihot_admin` / `edu_hot_gate` 等私有 cookie、`Set-Cookie`、`/admin` 或非 GET 的请求不会进公共缓存。`X-Robots-Tag: noindex, nofollow` 仍由路由头写上。哈希静态资源 `/assets/*` 为 `public, max-age=31536000, immutable`。

### 同步后如何刷新 CDN（可靠做法）

日常同步走 **按标签删除**，不重新部署：

```bash
# 由 sync-to-neon.sh 在 upsert 之后自动调用；也可以单独跑
./scripts/purge-vercel-cdn.sh
```

脚本请求 `POST https://api.vercel.com/v1/edge-cache/dangerously-delete-by-tags`（[文档](https://vercel.com/docs/rest-api/edge-cache/dangerously-delete-by-tag)），`target=production`，标签 `edu-hot-public`。选用 delete 而不是 invalidate：invalidate 会把旧内容标成 STALE，下一请求仍可能先吐出同步前的 HTML，再在后台回源；delete 让下一请求直接 MISS 并拿到 Neon 上的新数据。本站每天约 9:30 和 20:30（北京时间）各同步一次，回源风暴风险可控。若 delete 接口不可用，脚本会退回到 [invalidate-by-tags](https://vercel.com/docs/rest-api/edge-cache/invalidate-by-tag)。

需要在盒子上准备（不要打印、不要 `set -x`）：

```bash
# /workspace/edu-hot/.secrets/vercel-api.env
# 在 https://vercel.com/account/tokens 建一个能访问本项目的令牌
VERCEL_TOKEN=...
# 可选覆盖（默认为当前生产项目与团队）：
# VERCEL_PROJECT_ID=prj_e0bCAbyQuAtacmGlJmRo6LLquniy
# VERCEL_TEAM_ID=team_Zi76VbaJw6q9rWyQu7psA3pw
```

没有令牌时，`purge-vercel-cdn.sh` 往 stderr 打两行 `WARN: CDN cache NOT purged`，退出码 3（两个接口都失败是 1）。`sync-to-neon.sh` 不因此失败：数据已经在 Neon 上，它把结果写进 `.data/cdn-purge.json`（`purged` / `no-token` / `failed`），打一行 WARN 后正常结束。之后由 `check-pipeline-health.py` 的 cdn 一组核对访客真正拿到的不带 ts 地址：同步后 17 分钟界线内还没追上，它不长等，出 `HEALTH PENDING`（退出码 2）并给出复查时间；过了复查时间再跑 `--only cdn`，还旧就是 HEALTH FAIL（两步跑法见 docs/import-runbook.md「CDN 两步核对」）。最晚 `s-maxage + SWR`（15 分钟）后旧缓存自然过期；有令牌的按标签删除仍是让同步后马上生效的路径。

把这条接到每天约 9:30 和约 20:30（北京时间）两轮导入之后即可。本仓库不改 routine，由 C J 自行挂上。每轮 sync-to-neon.sh 会先在本地重写当天日报（可用 SKIP_DAILY_REFRESH=1 跳过），再把「数据截至」写成这一轮实际同步的北京时间。不要和仍在写库的导入同时跑。

2026-11-24 起，热帖导入失败会把 `.data/notion-hotposts/import-stamp.json` 写成 `ok: false`。`sync-to-neon.sh` 只有在这个文件已经存在时才核对它：不是 ok，或哈希和当前快照不一致，就在读取数据库连接之前退出。文件不存在时，媒体、公司动态和政策同步照常进行，不因为还没有热帖戳记而停。只跑了 `--dry-run` 不会留下 ok 戳记。

应急整库覆盖仍可用 `export-to-neon.sh`（`pg_restore --clean`），日常同步不要走这条路径。

## 国内公司动态与国内政策

公开页：`/companies`（接口 `GET /api/site/company-updates`）、`/policies`（接口 `GET /api/site/policy-updates`）。各自列出最近 90 个北京日历日内、已核对原文或标明「未查到原文」的报道。公司栏按名单归类，默认先展示最近几条，可展开看窗口内全部条目；政策栏以行业观察 `policy-backfill.csv` 为准，按文章自己的日期倒序；与雷达同题政策帖去重，优先已核对原文的补录。征求意见稿在页面标明「征求意见稿，未施行」。2026 年 4 月的全国五部门《人工智能+教育》行动计划不作为近三个月新政策。海外稿如 The 74 不会进入。这两个栏目不走精选 60 分 / 7 天门槛，也不走往期 30 天新鲜度规则，导入时 `selected = false`，不会把老条目送进首页精选。没有动态的公司写「近三个月未查到」，不拿窗口外的旧稿凑数。公开正文不含心田 / xintian / 花啦啦。

公司名单以站点 taxonomy 的主体和别名为准，栏目当前包括：作业帮、猿辅导、学而思/好未来、新东方、有道、讯飞、高途、豆神、斑马、叫叫、豆包爱学、松鼠Ai、读书郎、洋葱学园、步步高、希沃、学为贵、银河智学（小鹿爱学）、凯文教育、一起教育、卓越教育、中国东方教育、昂立教育、学大教育。数据来自站内已有条目的公司标签，以及行业观察补录 CSV。

### 补录导入（可重复跑，按原文链接去重）

行业观察会把近 90 天的公司动态和政策分批放在同一目录，也可能写成一份合集。导入脚本会读取目录下全部 `items-backfill*.csv` 和 `policy-backfill*.csv`（含 `items-backfill-90d.csv`），按「原文链接」去重。政策类由文件名 `policy-backfill*` 或「信源类型 / 分类」识别，进入「国内政策」；「公司」列可空。有「公司」列则按 taxonomy 别名映射；没有则用标题和事实摘要按同一套别名打标签。已核对原文的条目会写入公开列表（`selected = false`）。导入不会改已在精选里的旧条目，只会补标签。

脚本依次查看这些目录（存在才读）：

1. 环境变量 `COMPANY_BACKFILL_DIR`，或参数 / `COMPANY_BACKFILL_CSV` 所在目录
2. `/workspace/ai-edu/briefs/backfill-2026-11-10/`
3. `/workspace/ai-edu/backfill/`
4. 容器内 `/data`、`/tmp`

13 列（每日 `items.csv` 的 12 列 + 「公司」）。文件尚未到位时，已有的 `items-backfill.csv` 也会被读入；重跑同一批不会复制条目。

```bash
# 在 /workspace/edu-hot，补录目录已在盒子上时（可重复执行）：
docker cp /workspace/ai-edu/briefs/backfill-2026-11-10/. xintian-edu-hot-api-1:/tmp/backfill-2026-11-10/
docker exec -w /app -e COMPANY_BACKFILL_DIR=/tmp/backfill-2026-11-10 xintian-edu-hot-api-1 node /app/scripts/import-company-backfill.ts

# 若 /workspace/ai-edu/backfill/ 也有新文件，一并拷进去（脚本按原文链接去重）：
docker cp /workspace/ai-edu/backfill/. xintian-edu-hot-api-1:/tmp/backfill-fallback/
docker exec -w /app -e COMPANY_BACKFILL_DIR=/tmp/backfill-2026-11-10 xintian-edu-hot-api-1 \
  sh -c 'cp -n /tmp/backfill-fallback/items-backfill*.csv /tmp/backfill-fallback/policy-backfill*.csv /tmp/backfill-2026-11-10/ 2>/dev/null; node /app/scripts/import-company-backfill.ts'

# 导入之后把容器里的 content-tags 拷回宿主机，再同步到 Neon（Vercel 读这份），并按标签清 CDN：
docker cp xintian-edu-hot-api-1:/data/content-tags.json /workspace/edu-hot/.data/content-tags.json
./scripts/sync-to-neon.sh
```

没有匹配的补录文件时脚本会报找不到 CSV 并退出；routine 可先判断目录里是否有 `items-backfill*.csv` 或 `policy-backfill*.csv`。叫叫、豆神、学而思学习机 P5 等已在当日 `items.csv` / 站内库里的条目，由栏目按公司标签归入，不必写进补录，也不得显示成「近三个月未查到」。
