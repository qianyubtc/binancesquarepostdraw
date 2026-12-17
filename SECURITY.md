# 公平性与安全边界审计指南 (Fairness & Security Audit Guide)

> 作者：**芊羽Wing** · [bnb.fm](https://bnb.fm) · [qianyuwing.com](https://qianyuwing.com)

本文件说明「币安广场帖子抽奖助手」的核心公平性算法与前端安全边界，方便发帖创作者、参与粉丝与安全审查人员快速核验。

## 一、开奖公平性核验（见 `src/lottery-core.ts` 与 `src/post-draw-engine.ts`）

1. **密码学级真随机源（Web Crypto API）**
   - `randomInt(n)` 直接调用浏览器原生 `crypto.getRandomValues(new Uint32Array(1))`；
   - 使用 **无偏拒绝采样（Rejection Sampling）** 消除 `2^32 % n` 带来的取模偏差，确保候选池中每位用户中奖概率严格相等。
2. **Partial Fisher-Yates 等概率无放回抽样**
   - `drawSinglePrize(eligible, prize, alreadyWonUids)` 自动过滤已中奖用户的 `squareUid`，再通过 `sampleWithoutReplacement` 执行局部 Fisher-Yates 洗牌无放回抽样；
   - 算法中不存在任何内定名单、暗箱加权、按粉丝数/点赞数倾斜逻辑；
   - 页面上的 5 套开奖视觉动效仅用于揭晓展示，**中奖名单在动效播放前已独立确定，动效不影响中奖结果**。
3. **候选池确定性 SHA-256 指纹（`computePoolFingerprint`）**
   - 开奖公示时对规范排序后的完整有效候选池（`squareUid:replyId:createTime`）计算 `SHA-256` 摘要并附带在公示海报与只读公示页中，证明候选池集合在开奖时固定且可复核。
4. **透明筛选漏斗（`filterPostReplies`）**
   - 所有过滤条件（排除发帖作者、评论时间段、关键词/排除词、最少有效字数、按 `squareUid` 一人一票去重及保留最早/最新策略）均在客户端透明执行，并逐项统计过滤漏斗数量供发帖人与粉丝对照。

## 二、零账号权限与隐私边界

- **无需登录币安账号**：全程仅采集币安广场公开帖子的公开一级评论（上限 500 条，不含二级楼中楼），绝不收集或读取币安账号密码、短信/邮箱验证码、Cookie、API Key 或钱包助记词；
- **严格链接域名白名单**：`ALLOWED_SQUARE_HOST_RE` 仅允许币安官方与已知官方备用域名解析帖子与分享链接（支持网页链接、`app.binance.com/uni-qr/cpos/<id>` 等），并拒绝创作者主页（`uni-qr/cpro`）及非白名单域名；
- **防表格公式注入**：`formatPostDrawCsv` 对以 `=`、`+`、`-`、`@` 开头的评论文本自动添加前导单引号转义，防止导出 CSV 在 Excel/Numbers 中触发公式注入；
- **双模式公示边界**：默认纯本地零存储（直接复制 `@中奖人` 文案、浏览器本地渲染 PNG 公示海报或导出 CSV）；仅在创作者主动点击「生成 15 天公开公示短链」时，将当次脱敏开奖结果写入只读公示快照，15 天到期自动失效清理，且公示页标记 `noindex, nofollow` 不被搜索引擎收录。

## 三、问题反馈

如对算法公平性或安全性有任何疑问或建议，请通过 [https://bnb.fm](https://bnb.fm) 或 [https://qianyuwing.com](https://qianyuwing.com) 联系作者 **芊羽Wing**。
