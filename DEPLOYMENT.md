# Zationality 访客版部署

线上入口：https://oceantie.top/zationality
网站源仓库：catswerecaught/hanlin-bridge；其当前主页与本机 hanlin-bridge_副本4 一致。
本仓库维护源代码；运行 `npm run build` 后通过 `npm run integrate:site -- /path/to/hanlin-bridge` 生成子页面、独立打包的 API 函数及增量 Vercel 配置。网站其他页面与 API 不需要更改。

## Vercel 环境变量

- `DEEPSEEK_API_KEY`：模型密钥，服务端专用。
- `ZHIHU_ACCESS_SECRET`：知乎开放平台凭证，HTTP Bearer 鉴权；不需要安装 CLI。
- `VISITOR_SIGNING_SECRET`：随机至少 32 字符，签署匿名设备 cookie，并对 Redis 中的设备/IP 标识做 HMAC；更换会重置设备身份。
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`，或沿用网站已有 `KV_REST_API_URL` / `KV_REST_API_TOKEN`。
- `APP_ORIGIN=https://oceantie.top`。
- 可选 `DEEPSEEK_BASE_URL=https://api.deepseek.com`、`DEEPSEEK_MODEL=deepseek-flash`、`REPORT_TTL_SECONDS=604800`（默认 7 天，可设 1 小时至 30 天）。

修改环境变量后重新部署。不要将密钥放入 Git、网页或 `VITE_` 环境变量。本站不提供修改全站密钥的访客接口。

## 访客规则

每个浏览器设备及每个 IP 各最多 10 次/日，两者任一达到上限即拒绝。按北京时间 00:00 重置。设备和 IP 两次分析均至少相隔 10 秒。Redis Lua 原子校验并计数，覆盖多个 Vercel 实例。缓存命中、已接受后失败或取消也计次；输入不合法、未配置服务、限流拒绝、同题正在执行不计次。历史回放不计分析次数。

使用 HttpOnly、SameSite=Lax、生产环境 Secure 的签名 cookie 标识浏览器设备；匿名网站不能可靠识别物理设备，清除 cookie/更换浏览器会获得新设备身份，IP 限额仍有效。同一公网 IP 的多位用户共享 IP 额度。Vercel 环境只信任平台覆写的 `x-vercel-forwarded-for`，不信任访客提供的 `x-forwarded-for`；前方为 Cloudflare 时，仅当 Vercel 确认的来源 IP 位于 Cloudflare 官方网段内，才采信 cf-connecting-ip，避免代理出口共享额度或直接伪造该头。其他代理需重新验证来源策略。

Redis 仅使用 `zationality:v2:` 前缀。报告按内容键共享缓存 7 天，但历史索引按设备隔离，详情需验证当前设备曾访问过该报告。清空仅删除自己的历史入口。Redis 只保存 IP 的 HMAC，不保存原始 IP。

## 执行限制

函数 maxDuration=300 秒（Fluid Compute）。分析主动在 270 秒中止，发送错误后释放锁。相同报告使用 295 秒分布式锁去重；该锁不限制全站不同问题并发。上游有请求超时，无自动付费重试。流式心跳不延长函数生命周期。

## 验证

`npm test`、`npm run build`、`git diff --check`。
发布后检查 `/zationality`、`/api/zationality?route=health`、访客额度及真实分析 SSE。`health.ok=true` 仅表示变量已配置，不等于上游密钥已在线验证。

## 发布身份

网站 Vercel 团队对应 GitHub 账号 `catswerecaught`。发布提交需使用该账号关联的邮箱；本机旧邮箱关联到其他账号时会被 Vercel TEAM_ACCESS_REQUIRED 拦截。使用 GitHub 隐私邮箱 `217480184+catswerecaught@users.noreply.github.com` 可正确关联当前账号。

## Hobby 函数数量

原站已占用 12 个函数。为新增 Zationality，原 generate_invites 与 generate_member_codes 的处理函数原样移至 lib/code-generators，由一个 generate-codes 函数分发，Vercel rewrites 保持原 API URL。合计仍为 12 个函数。

## 单条分析

单条分析与候选重排通过同一 analyze 接口、admit 规则计次；正文报告缓存键包含匿名设备标识。请求体上限 64 KB，正文限制 12000 字符，链接模式仅使用公共 API，不直接抓取任意网页。链接摘要与用户粘贴正文分别标注，不宣称从链接获取全文。
