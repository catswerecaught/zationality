# Zationality

知乎 × Rationality：免登录的问答论证与现实核查工作台。

React 19 / Vite 前端，Vercel Node.js API 函数，知乎开放平台 HTTP API，DeepSeek Chat Completions，Upstash Redis。用户无需安装 CLI 或配置密钥。

## 开发

需要 Node.js 22+。运行 `npm ci`，参考 `.env.example` 配置服务端环境变量；本地开发将 `APP_ORIGIN` 设为 `http://127.0.0.1:5173`。`npm run dev` 后打开 http://127.0.0.1:5173/zationality/。

`npm test` 验证核心行为，`npm run build` 检查类型和生成前端。`npm start` 运行本地生产版，访问 http://127.0.0.1:3001/zationality/，对应设置 APP_ORIGIN。

## 公开部署

见 [部署说明](DEPLOYMENT.md)。目标为 https://oceantie.top/zationality，不影响原网站其他页面。

- DeepSeek 与知乎凭证只存 Vercel 环境变量。
- 每设备、每 IP 每日各最多 10 次，两次分析间隔至少 10 秒，北京时间 0 点重置。失败、取消及缓存命中也计次；历史回放不计次。
- Redis 报告默认保留 7 天；历史按匿名设备隔离。
- 签名 cookie 是浏览器身份，并不能精确识别物理设备。清除 cookie 可重置浏览器身份，同 IP 限额仍有效。

## 分析流程与边界

知乎搜索或问题回答摘要召回；每条候选先由模型拆解核心结论、前提及最多两条客观事实，再由知乎全网搜索取证，模型依据证据评分。每条回答两次模型调用，不启用 DeepSeek 联网工具。

后端计算 `round((0.4*logic + 0.4*reality + 0.2*boundary)*10)/10`，同分保持原顺序。作者、点赞和原排名不参与模型评分。失败回答不评分、不进入可信排行。无可核事实或全部未核实时现实分最高 50；高亮及证据引文必须精确匹配。

公共接口提供摘要/片段，不是他人回答全文。历史报告标注原核查时间，缓存回放不代表重新验证。分数不是正确概率，不代表作者整体可信度，最终判断需结合原文与一手来源。

## API

所有公开接口统一通过 `/api/zationality?route=...` 访问：

- `health`：服务配置状态，不返回密钥。
- `hot`：缓存 5 分钟的知乎热榜。
- `quota` / `usage`：当前匿名设备/IP 剩余额度。
- `POST analyze`：JSON `{query, count:4..6, use_cache:true, question_url?}`，返回 SSE progress/result/error。
- `reports`：当前设备历史；DELETE 清除当前设备历史入口。
- `reports/:id`：当前设备有权访问的报告详情。

修改请求仅接受 APP_ORIGIN 来源和 JSON。浏览器通过同源 cookie 自动携带身份；公开站点不存在密钥设置接口。

## 单条原文分析

输入框下方「我不记得问题」支持知乎回答/文章链接和粘贴正文。链接模式通过公共 API 严格匹配目标内容，只分析返回片段；无法匹配时提示粘贴正文，不用其他回答替代。正文支持 20–12000 字符，不验证其与知乎原文是否一致。单条分析沿用相同额度，只对一条内容拆解、取证、评分，不展示排名。粘贴正文的报告缓存按设备隔离。

`POST analyze` 可接受 `{mode:"single", answer_url?:string, source_text?:string}`，至少提供一种来源。候选重排模式仅接受 4、5、6 条。
