# qa-toolbox（全栈前端自动化测试工具箱 & AI Skill）

[![npm version](https://img.shields.io/npm/v/qa-toolbox.svg)](https://www.npmjs.com/package/qa-toolbox)
[![license](https://img.shields.io/npm/l/qa-toolbox.svg)](https://github.com/zhang19991205/qa-toolbox/blob/main/LICENSE)
[![node](https://img.shields.io/node/v/qa-toolbox.svg)](https://nodejs.org/)
[![GitHub](https://img.shields.io/badge/GitHub-zhang19991205%2Fqa--toolbox-181717?logo=github)](https://github.com/zhang19991205/qa-toolbox)

> 集 **Playwright 双端运行时哨兵 + V1.1 防假绿语义校验 + 跨框架覆盖率侦察器 + 自动增量验收台账 / 领导汇报 HTML 生成器 + 标准 AI Agent Skill** 于一体的零依赖开源 QA 工具包。

**[English README](https://github.com/zhang19991205/qa-toolbox/blob/main/README.md)** | [更新日志 (CHANGELOG)](https://github.com/zhang19991205/qa-toolbox/blob/main/CHANGELOG.md) | [GitHub 源码仓库](https://github.com/zhang19991205/qa-toolbox)

---

## 核心解决什么问题？

传统 Playwright 自动化只测“页面打开不白屏、按钮点一下没报错”，真实生产中最阴险的 6 类问题反而全部绿灯放行：
1. **界面没白屏，但接口悄悄报错**：接口返回 `HTTP 200 { code: 500, msg: "SQLSyntaxErrorException" }` 被前端 Toast 吞掉；
2. **后台传了真图，前台字段错配显示成兜底图**：兜底图不裂图（`naturalWidth > 0`），传统检查全绿放行（包含 UniApp `<uni-image>` 的 CSS `background-image`）；
3. **后台改了比例，前台依然写死死数据**：接口返回了新比例，页面还写死显示 `"消费1元=1积分"`；
4. **首屏漏拉接口，显示假 `0`，切 Tab 才变成真实数字**：刚进页面显示 `0` 条记录，切一下标签页才突然发请求变成真实条数；
5. **未登录拦截回跳后，点返回又退回登录页**：登录跳转用了 `navigateTo / router.push` 污染路由栈，导致登录后点返回进入死循环；
6. **不清楚漏测多少页面/接口 & 汇报全靠手整理**：缺少客观覆盖盘点，测完还得手工整理台账、给后端提单、给领导做汇报。

---

## 报告效果图预览

以下截图直接由 `qa-toolbox report` 离线生成（内联 SVG 图表、零外部 CDN 依赖、支持一键导出 PDF）：

### 极简商务风 · 领导验收汇报页（`executive-report.html`）
![领导验收汇报页预览](https://raw.githubusercontent.com/zhang19991205/qa-toolbox/main/docs/assets/executive-report-zh.png)

### 工程全量验收台账（`qa-ledger.html`）
![工程验收台账预览](https://raw.githubusercontent.com/zhang19991205/qa-toolbox/main/docs/assets/qa-ledger-zh.png)

---

## 快速上手（3 分钟接入任意前端项目）

### 方式 A：一键初始化隔离测试工程（推荐，不污染业务代码）

```bash
# 1. 在项目内初始化隔离的 E2E 测试目录
npx qa-toolbox@latest init --dir ./e2e-tests --lang zh-CN --with-ci

# 2. 进入测试目录安装 Playwright
cd e2e-tests
npm init -y
npm i -D @playwright/test qa-toolbox
npx playwright install chromium

# 3. 检查环境与项目路径配置
npx qa-toolbox doctor
```

### 方式 B：一键给你的 AI 编程助手安装标准 QA Skill

支持 Antigravity / Codex / Claude Code 等主流 Agent 工具：

```bash
# 方式 1：通过 qa-toolbox 内置命令安装到全局 ~/.agents/skills/qa-toolbox
npx qa-toolbox@latest install-skill --scope global

# 方式 2：通过 GitHub 技能生态安装
npx skills add zhang19991205/qa-toolbox
```

### 方式 C：已有 Playwright 项目直接引入哨兵库

```bash
npm i -D qa-toolbox
```

---

## V1.1 四大“防假绿”语义哨兵实战示例

```ts
import {
  attachNetworkSentinel,
  expectInitialRequests,
  assertDomDisplayQuality,
  assertMediaBindings,
  probeDynamicBinding,
  assertHydrationConsistency,
  assertAuthRedirectCleanBackStack,
  qaMeta,
} from 'qa-toolbox/runtime'
```

### 1. 图片字段对齐 & 兜底图拦截（`assertMediaBindings`）

同时扫描可见 `<img>` 与 CSS `background-image`（兼容 UniApp `<uni-image>`），确认渲染出的是后台真实图而非兜底占位图：

```ts
await assertMediaBindings(page, '商品轮播图真实渲染校验', {
  expectedUrls: ['/uploads/goods-real-cover.png'],
  fallbackPatterns: [/default-placeholder|fallback/i],
})
```

### 2. 硬编码死数据探针（`probeDynamicBinding`）

通过 `page.route` 临时篡改接口返回值（如把兑换比例改成 `7.0000`），强制页面文案必须跟着变化且不能保留写死的旧文案（用完自动卸载拦截）：

```ts
await probeDynamicBinding(page, '积分比例动态绑定探针', {
  urlPattern: '/api/v1/points/account',
  mutateBody: (body) => {
    body.data.rewardRate = '7.0000'
    return body
  },
  navigate: () => page.goto('/#/pages/service/points-mall'),
  expectText: /7(?:\.0+)?/,
  forbidText: '消费1元=1积分',
})
```

### 3. 首屏必发请求 & 切 Tab 数字防飘移（`expectInitialRequests` + `assertHydrationConsistency`）

抓出“进入页面不发请求、显示假 `0`、切一下标签才加载真实数据”的隐藏 Bug：

```ts
const sentinel = attachNetworkSentinel(page)
await page.goto('/#/pages/service/points-mall')

await expectInitialRequests(sentinel, ['/api/v1/points/order/list'], '积分商城首屏请求契约')

await assertHydrationConsistency(page, '兑换记录角标数字稳定性校验', {
  sentinel,
  readMetric: () => page.locator('[data-testid="exchange-count"]').innerText(),
  triggerAction: () => page.getByText('兑换记录').click(),
})
```

### 4. 游客登录拦截回跳 & 返回栈卫生审计（`assertAuthRedirectCleanBackStack`）

全程用全新无 Token 游客态测试“进受保护页 -> 跳登录 -> 登录回跳 -> 点返回”，确保返回不会又退回登录页：

```ts
await assertAuthRedirectCleanBackStack(guestPage, '游客进积分商城登录回跳返回栈校验', {
  entryUrl: '/#/pages/me/index',
  navigateToProtected: (p) => p.getByText('积分商城').click(),
  loginUrlPattern: /\/pages\/auth\/login/,
  performLogin: async (p) => {
    await p.getByPlaceholder('手机号').fill(testMobile)
    await p.getByRole('button', { name: '登录' }).click()
  },
  targetUrlPattern: /\/pages\/service\/points-mall/,
  triggerBack: (p) => p.locator('.nav-back').click(),
  expectedBackUrlPattern: /\/pages\/me\/index/,
})
```

---

## 核心 CLI 命令速查

| 命令 | 作用 |
| :--- | :--- |
| `qa-toolbox init` | 一键生成 `qa-toolbox.config.mjs`、`playwright.config.ts`（已挂载 Reporter）、暗病哨兵 Fixtures 与冒烟示例；加 `--with-ci` 生成 CI 配置 |
| `qa-toolbox audit` | 自动扫描 `targets` 配置的所有端（内置识别 **Vue 3 / Vite / UniApp / React / Next.js** + 自定义 glob），输出未测页面与未测接口清单 |
| `qa-toolbox report` | 基于 `reports/qa-ledger.json` 一键生成 `qa-ledger.html`、`executive-report.html`、`bug-tickets.md` 三份离线交付物 |
| `qa-toolbox doctor` | 诊断 Node 版本、Playwright 安装状态及多端路径配置 |
| `qa-toolbox install-skill` | 一键安装内置标准 `qa-toolbox` Skill 到全局 `~/.agents/skills/qa-toolbox` 或当前项目 |
| `qa-toolbox notify` | 将最新测试汇总推送至飞书 / 企微 / Slack 群机器人 |

## 开源协议

[MIT License](./LICENSE)
