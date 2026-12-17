# 币安广场帖子抽奖助手 · 核心公平性与安全审计源码

> **作者**：芊羽Wing · [bnb.fm](https://bnb.fm) · [qianyuwing.com](https://qianyuwing.com)  
> **在线使用**：[https://bnb.fm/tc](https://bnb.fm/tc)（独立纯净版） · [https://bnb.fm/tools/tc](https://bnb.fm/tools/tc)（币安宝典内置版）  
> **配套广场工具**：[直播抽奖助手](https://bnb.fm/cj)（[审计源码](https://github.com/qianyubtc/binancesquarelivedraw)） · [直播弹幕助手](https://bnb.fm/dm)（[审计源码](https://github.com/qianyubtc/binancesquarelivedm)）

---

## 为什么公开本仓库？（非全量开源说明）

帖子评论区抽奖工具最核心的信任底线只有两条：**开奖绝对公平（无暗箱、不可内定）**，以及**页面绝对干净（免登录、不窃取账号或隐私）**。

**本仓库的公开目的，是为了证明「币安广场帖子抽奖助手」的核心算法完全干净、公平、可验证：**

- **本仓库公开的内容**：前端**核心密码学随机算法**（`src/lottery-core.ts`）、**链接解析 / 评论筛选漏斗 / 多奖项无放回抽样 / 候选池 SHA-256 指纹与安全导出核心**（`src/post-draw-engine.ts`）以及**自动化单元测试**（`tests/post-draw-engine.test.ts`）。
- **本仓库不包含的内容**：5 套开奖视觉动效舞台、高清 Canvas 公示海报排版引擎、页面交互界面与样式表，以及服务端公开评论采集、短链 302 追踪、缓存限流与 15 天公示快照存储后端。因此本仓库属于 **Source-Available（源码可见，仅限安全与公平性审计）**，并非可随意二改商用的全量开源项目。详见 [LICENSE](./LICENSE)。

---

## 核心特性（可逐行核验）

1. **Web Crypto 真随机 + 无偏拒绝采样**：杜绝 `Math.random()` 与取模偏差，每位有效评论用户中奖概率严格相等。
2. **Partial Fisher-Yates 无放回抽样**：同轮与多奖项连续抽取均自动排除已中奖者，绝不重复中奖；开奖结果在动效播放前独立算出，视觉动画不影响中奖结果。
3. **透明筛选漏斗 + POOL SHA-256 指纹**：关键词匹配、排除词、时间段、按 `squareUid` 一人一票去重、自动排除发帖作者与最少字数全部在浏览器透明计算，并基于固定候选池生成确定性 SHA-256 指纹用于公示核验。
4. **免登录公开只读 · 零敏感信息**：全程无需登录币安账号，永不收集币安账号密码、验证码、Cookie、API Key 或助记词；默认支持本地零存储导出（`@中奖人` 文案 / PNG 海报 / 防注入 CSV），可选生成 15 天自动清理的只读防篡改公示短链。

详细审计要点请查阅 [SECURITY.md](./SECURITY.md)。

---

## 目录结构

```text
├── src/
│   ├── lottery-core.ts        # Web Crypto 无偏随机算法与 Partial Fisher-Yates 无放回抽样
│   └── post-draw-engine.ts    # 分享链接提取、多维评论筛选漏斗、多奖项抽取、SHA-256 指纹与防注入 CSV
├── tests/
│   └── post-draw-engine.test.ts # 随机公平性、链接解析、过滤漏斗与安全导出核心单测
├── SECURITY.md                # 公平性与安全边界审计指南
└── LICENSE                    # 仅限安全与公平性审计许可（保留全部权利）
```

---

## 本地运行审计单测

```bash
npm install
npm test
```

---

## 版权与使用声明

Copyright © 2026 **芊羽Wing**（[https://bnb.fm](https://bnb.fm) · [https://qianyuwing.com](https://qianyuwing.com)）. All Rights Reserved.

本仓库代码**仅限个人阅读、公平性核验与安全审计**，未经作者书面授权，禁止复制、修改、重新部署、二次分发或用于任何商业及竞品用途。完整条款见 [LICENSE](./LICENSE)。
