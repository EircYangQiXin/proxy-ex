# Browser Proxy Extension Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 构建一个同时支持 Chrome 和 Firefox 的浏览器代理扩展，支持 Clash/Mihomo 与 V2Ray/Xray 配置导入、节点与规则查看、浏览器代理开关、右键站点代理控制，并通过本地伴生程序驱动 Mihomo 完成真实代理连接。

**Architecture:** 采用 `WebExtension MV3 + Native Messaging Companion + Mihomo Core` 三层架构。浏览器扩展负责 UI、右键菜单、浏览器代理切换和状态展示；本地伴生程序负责导入解析、订阅更新、配置持久化、Mihomo 进程管理；Mihomo 负责节点协议支持、规则匹配和真实网络代理。

**Tech Stack:** `WXT`、`React`、`TypeScript`、`Tailwind CSS`、`Zustand`、`zod`、`Go`、`Mihomo`

---

## 一、范围定义

### MVP 范围

- 导入 `Clash/Mihomo YAML`
- 导入 `vmess://`、`vless://`、`trojan://`、`ss://` 分享链接
- 导入订阅 URL
- 查看节点列表、代理组、规则列表
- 开启 / 关闭浏览器代理
- 右键当前网站设为 `代理` / `直连`
- 展示当前站点状态、当前代理组、Companion 连接状态
- 支持 Chrome 与 Firefox 双构建

### 第二阶段

- 节点测速
- 自动更新订阅
- 当前网站命中规则解释
- 导出 / 导入本地配置备份
- 读取现有 Clash Verge / Mihomo External Controller

### 非目标

- 不做系统全局代理
- 不直接在扩展中实现 vmess/vless/trojan 协议栈
- 不在第一阶段支持 Safari / Edge 专属适配

## 二、关键设计决策

### 1. 为什么不是纯扩展

- Chrome 与 Firefox 扩展层支持的是浏览器代理设置、PAC、HTTP/SOCKS 代理返回，不支持直接跑 `vmess/vless/trojan`。
- 因此真正的协议解析与转发必须交给本地代理核心。
- 本项目用 Mihomo 作为统一代理内核，避免自行实现协议与规则引擎。

### 2. 为什么选 WXT

- 同时支持 Chrome / Firefox 的 MV3 构建。
- 对背景脚本、popup、options、content script 的组织更清晰。
- 更适合从零起步，不需要手写多套打包配置。

### 3. 为什么选 Go 作为 Companion

- 单文件打包容易，适合做桌面伴生进程。
- 进程管理、HTTP、YAML/JSON、跨平台路径处理都稳定。
- 适合封装 Mihomo 生命周期与 Native Messaging。

## 三、推荐仓库结构

```text
proxy-ex/
├── apps/
│   ├── extension/
│   │   ├── entrypoints/
│   │   │   ├── background.ts
│   │   │   ├── popup/
│   │   │   │   ├── App.tsx
│   │   │   │   └── index.html
│   │   │   ├── options/
│   │   │   │   ├── App.tsx
│   │   │   │   └── index.html
│   │   │   └── content/
│   │   │       └── index.ts
│   │   ├── src/
│   │   │   ├── api/
│   │   │   │   ├── companion.ts
│   │   │   │   └── browser-proxy.ts
│   │   │   ├── components/
│   │   │   ├── features/
│   │   │   │   ├── profiles/
│   │   │   │   ├── proxies/
│   │   │   │   ├── rules/
│   │   │   │   ├── site-policy/
│   │   │   │   └── settings/
│   │   │   ├── store/
│   │   │   ├── utils/
│   │   │   └── types/
│   │   ├── public/
│   │   ├── wxt.config.ts
│   │   └── package.json
│   └── companion/
│       ├── cmd/companion/main.go
│       ├── internal/
│       │   ├── api/
│       │   ├── config/
│       │   ├── importers/
│       │   ├── mihomo/
│       │   ├── nativehost/
│       │   ├── profile/
│       │   ├── sitepolicy/
│       │   └── subscription/
│       ├── scripts/
│       │   ├── install-host.ps1
│       │   └── uninstall-host.ps1
│       ├── go.mod
│       └── README.md
├── packages/
│   └── contracts/
│       ├── src/index.ts
│       └── package.json
├── docs/
│   ├── plans/
│   └── architecture/
└── package.json
```

## 四、扩展端设计

### 1. 扩展页面与职责

**Popup**

- 快速开关代理
- 查看当前站点状态
- 查看当前代理组与当前节点
- 快速切换“本站直连 / 本站代理”

**Options**

- 导入配置文件 / 订阅 / 分享链接
- 查看节点列表
- 查看规则列表
- 管理订阅
- 查看 Companion 与 Mihomo 状态

**Background**

- 注册右键菜单
- 处理扩展状态机
- 与 Companion 通信
- 调用浏览器代理设置 API
- 同步徽标与通知

### 2. Manifest 权限设计

Chrome / Firefox 公共权限建议：

```json
{
  "manifest_version": 3,
  "name": "ProxyEx",
  "permissions": [
    "storage",
    "proxy",
    "contextMenus",
    "tabs",
    "notifications",
    "nativeMessaging"
  ],
  "host_permissions": [
    "<all_urls>"
  ]
}
```

**说明**

- `proxy`：控制浏览器代理
- `contextMenus`：右键菜单
- `tabs`：识别当前标签页域名
- `nativeMessaging`：与 Companion 通信
- `storage`：本地状态缓存
- `host_permissions`：Firefox 的代理请求拦截与站点识别都更稳妥

### 3. 浏览器适配层

新增统一接口：

`apps/extension/src/api/browser-proxy.ts`

```ts
export interface BrowserProxyAdapter {
  enableGlobalProxy(port: number): Promise<void>;
  disableGlobalProxy(): Promise<void>;
  applySitePolicy(rules: SitePolicyRule[]): Promise<void>;
  getCurrentProxyMode(): Promise<'system' | 'direct' | 'global' | 'site-policy'>;
}
```

适配策略：

- Chrome：优先 `chrome.proxy.settings` + `PAC script`
- Firefox：优先 `browser.proxy.onRequest`

## 五、Companion 设计

### 1. Companion 核心职责

- 接收扩展导入请求
- 自动识别配置格式
- 保存 Profile、Subscription、Site Policy
- 生成规范化 Mihomo 配置
- 启动 / 停止 Mihomo
- 调用 Mihomo External Controller API
- 通过 Native Messaging 把状态回传给扩展

### 2. Native Messaging 协议

请求与响应都使用 JSON，统一信封：

```json
{
  "id": "req_001",
  "type": "profile.import",
  "payload": {}
}
```

```json
{
  "id": "req_001",
  "ok": true,
  "data": {},
  "error": null
}
```

### 3. Companion 内部 HTTP API

Companion 自身可在本地开启一个仅回环地址可访问的 HTTP 服务，方便调试与后续桌面客户端复用。

建议监听：`127.0.0.1:31888`

接口建议：

- `GET /api/health`
- `GET /api/runtime/status`
- `POST /api/runtime/start`
- `POST /api/runtime/stop`
- `GET /api/profiles`
- `POST /api/profiles/import`
- `POST /api/profiles/activate`
- `GET /api/proxies`
- `GET /api/proxy-groups`
- `POST /api/proxy-groups/select`
- `GET /api/rules`
- `GET /api/site-policies`
- `POST /api/site-policies`
- `DELETE /api/site-policies/{id}`
- `POST /api/subscriptions/update`

### 4. 配置文件落盘建议

Windows：

```text
%AppData%/ProxyEx/
├── profiles/
├── subscriptions/
├── generated/
├── logs/
├── cache/
└── state.json
```

`generated/active-mihomo.yaml` 为最终运行配置，避免直接污染原始导入文件。

## 六、导入解析设计

### 1. 输入类型识别

新增模块：

`apps/companion/internal/importers/`

拆分为：

- `clash_yaml.go`
- `share_link.go`
- `subscription.go`
- `normalizer.go`

识别顺序建议：

1. 如果是文件，先按 YAML / JSON 解析
2. 如果是文本，先判断是否以 `vmess://`、`vless://`、`trojan://`、`ss://` 开头
3. 如果是 URL，按订阅处理
4. 如果是大段 base64 文本，尝试解码为分享链接集合

### 2. 规范化输出

无论输入来源是什么，最终都落成统一 Profile 模型：

```ts
export interface ProxyProfile {
  id: string;
  name: string;
  sourceType: 'file' | 'subscription' | 'share-link' | 'manual';
  format: 'clash' | 'mihomo' | 'v2ray-links';
  updatedAt: string;
  proxies: ProxyNode[];
  groups: ProxyGroup[];
  rules: RuleEntry[];
  rawConfigPath?: string;
}
```

### 3. 生成运行配置

Companion 在激活 Profile 时：

1. 读取规范化 Profile
2. 注入本地运行端口、controller secret、日志路径
3. 合并站点策略
4. 输出 `generated/active-mihomo.yaml`
5. 启动或热重载 Mihomo

## 七、站点策略设计

### 1. 目标

让用户在浏览器内对当前站点快速做直连 / 代理决策，同时不破坏全局规则体系。

### 2. 存储模型

```ts
export interface SitePolicyRule {
  id: string;
  pattern: string;
  mode: 'proxy' | 'direct';
  scope: 'domain' | 'host' | 'exact-url';
  createdAt: string;
  source: 'context-menu' | 'manual';
}
```

### 3. 实现策略

**Chrome**

- 使用动态 PAC 生成器
- 优先匹配站点策略
- 未命中则走全局代理或直连

PAC 逻辑优先级：

```text
站点策略 > 手动全局开关 > 默认 DIRECT
```

**Firefox**

- 使用 `proxy.onRequest`
- 在回调中按 URL / host 匹配策略
- 命中 `proxy` 返回本地 Mihomo 代理
- 命中 `direct` 返回 `DIRECT`

### 4. 右键菜单项

- `对当前网站走代理`
- `对当前网站直连`
- `移除当前网站规则`
- `查看当前网站状态`

## 八、Mihomo 集成设计

### 1. 运行方式

推荐 `mixed-port` 模式：

- `mixed-port: 7892`
- `external-controller: 127.0.0.1:9097`
- `secret: <random>`

这样浏览器无论按 HTTP 还是 SOCKS 接入，都能统一落到 Mihomo。

### 2. Companion 与 Mihomo 交互

读取：

- `/version`
- `/proxies`
- `/providers/proxies`
- `/rules`
- `/connections`

写入：

- 切换代理组选择
- 重载配置
- 启停进程

### 3. 错误处理

- Mihomo 未启动：扩展显示离线，并自动回退 `DIRECT`
- 配置校验失败：拒绝激活并返回可读错误
- controller 调用超时：显示“内核忙或未响应”
- 订阅拉取失败：保留上一版有效配置

## 九、共享数据契约

建议把扩展端和 Companion 共享类型抽到：

`packages/contracts/src/index.ts`

核心类型：

- `ProxyProfile`
- `ProxyNode`
- `ProxyGroup`
- `RuleEntry`
- `SitePolicyRule`
- `RuntimeStatus`
- `NativeRequest`
- `NativeResponse`

关键模型建议：

```ts
export interface ProxyNode {
  id: string;
  name: string;
  type: string;
  server?: string;
  port?: number;
  udp?: boolean;
  delayMs?: number | null;
  groupIds: string[];
}

export interface ProxyGroup {
  id: string;
  name: string;
  type: 'select' | 'url-test' | 'fallback' | 'load-balance' | 'relay' | 'unknown';
  selected?: string;
  candidates: string[];
}

export interface RuleEntry {
  id: string;
  type: string;
  value: string;
  target: string;
  source: 'inline' | 'rule-provider';
}

export interface RuntimeStatus {
  companionConnected: boolean;
  mihomoRunning: boolean;
  proxyMode: 'direct' | 'global' | 'site-policy';
  activeProfileId?: string;
  activeProfileName?: string;
  lastError?: string;
}
```

## 十、UI 信息架构

### Popup

```text
┌─────────────────────────────┐
│ ProxyEx                     │
├─────────────────────────────┤
│ 总开关      [ON/OFF]        │
│ 当前站点    example.com     │
│ 当前状态    代理 / 直连      │
│ 当前配置    HK Auto         │
│ 当前分组    Proxy           │
├─────────────────────────────┤
│ [本站代理] [本站直连]        │
│ [移除本站规则]               │
├─────────────────────────────┤
│ [打开控制台]                 │
└─────────────────────────────┘
```

### Options

导航建议：

- 仪表盘
- 配置导入
- 节点
- 规则
- 站点策略
- 订阅
- 设置

## 十一、测试策略

### 扩展端

- 单元测试：`Vitest`
- 组件测试：`React Testing Library`
- 浏览器适配测试：Mock `chrome` / `browser` API
- E2E：`Playwright`

### Companion

- 单元测试：Go `testing`
- 集成测试：启动测试用 Mihomo 配置，校验 `/proxies` `/rules`
- Native Messaging 测试：构造 stdin/stdout JSON 往返

### 验收场景

1. 导入合法 Clash YAML，节点与规则展示正确
2. 导入 `vmess://` 文本成功转为 Profile
3. 打开代理后浏览器代理走 `127.0.0.1:7892`
4. 关闭代理后恢复 `DIRECT`
5. 右键某域名设为直连后刷新生效
6. Mihomo 崩溃后扩展自动提示并回退直连

## 十二、分阶段任务拆解

### Task 1: 初始化仓库骨架

**Files:**
- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `apps/extension/package.json`
- Create: `apps/companion/go.mod`
- Create: `packages/contracts/package.json`

**Step 1: 建立 monorepo 根目录配置**

- 使用 `pnpm` 管理前端与共享包
- `apps/companion` 独立使用 `go mod`

**Step 2: 建立扩展工程**

- 用 `WXT + React + TypeScript`
- 创建 `popup`、`options`、`background`

**Step 3: 建立 Companion 工程**

- 创建 `cmd/companion/main.go`
- 建立 `internal` 模块目录

**Step 4: 建立共享契约包**

- 抽出扩展与 Companion 共用类型

### Task 2: 建立扩展基础能力

**Files:**
- Create: `apps/extension/entrypoints/background.ts`
- Create: `apps/extension/src/api/browser-proxy.ts`
- Create: `apps/extension/src/store/runtime.ts`

**Step 1: 实现扩展状态中心**

- 保存运行状态、当前 Profile、当前站点状态

**Step 2: 注册右键菜单**

- 创建 4 个站点策略菜单项

**Step 3: 建立浏览器代理适配接口**

- 先完成 `enableGlobalProxy` / `disableGlobalProxy`

### Task 3: 打通 Native Messaging

**Files:**
- Create: `apps/companion/internal/nativehost/host.go`
- Create: `apps/extension/src/api/companion.ts`
- Create: `apps/companion/scripts/install-host.ps1`

**Step 1: 定义消息协议**

- `ping`
- `runtime.status`
- `runtime.start`
- `runtime.stop`

**Step 2: 扩展端实现 request/response 封装**

- 超时处理
- 错误统一格式

**Step 3: Companion 实现 JSON 往返**

- 先不接 Mihomo，仅返回 mock 状态

### Task 4: 接入 Mihomo 进程管理

**Files:**
- Create: `apps/companion/internal/mihomo/process.go`
- Create: `apps/companion/internal/mihomo/controller.go`
- Create: `apps/companion/internal/config/runtime.go`

**Step 1: 管理 Mihomo 可执行文件路径**

- 支持配置路径
- 支持未来内置下载

**Step 2: 生成基础运行配置**

- 固定 `mixed-port`
- 固定 `external-controller`

**Step 3: 实现启动 / 停止 / 健康检查**

- 提供给扩展调用

### Task 5: 实现导入解析器

**Files:**
- Create: `apps/companion/internal/importers/clash_yaml.go`
- Create: `apps/companion/internal/importers/share_link.go`
- Create: `apps/companion/internal/importers/subscription.go`
- Create: `apps/companion/internal/importers/normalizer.go`

**Step 1: 支持 Clash/Mihomo YAML 导入**

- 提取 `proxies`、`proxy-groups`、`rules`

**Step 2: 支持分享链接导入**

- 支持 `vmess`、`vless`、`trojan`、`ss`

**Step 3: 支持订阅 URL**

- 处理明文与 base64 订阅文本

### Task 6: Profile 与订阅管理

**Files:**
- Create: `apps/companion/internal/profile/service.go`
- Create: `apps/companion/internal/subscription/service.go`
- Create: `apps/extension/src/features/profiles/`

**Step 1: 保存 Profile**

- 落盘元数据与原始配置

**Step 2: 激活 Profile**

- 生成 `active-mihomo.yaml`
- 通知 Mihomo 重载

**Step 3: 展示配置列表**

- 扩展端可切换当前配置

### Task 7: 节点与规则展示

**Files:**
- Create: `apps/extension/src/features/proxies/`
- Create: `apps/extension/src/features/rules/`

**Step 1: 从 Companion 拉取节点**

- 分组展示
- 搜索 / 过滤

**Step 2: 从 Companion 拉取规则**

- 支持按关键字和目标策略过滤

**Step 3: 支持代理组切换**

- 点击即调用 `/proxy-groups/select`

### Task 8: 站点策略与右键功能

**Files:**
- Create: `apps/companion/internal/sitepolicy/service.go`
- Create: `apps/extension/src/features/site-policy/`

**Step 1: 扩展端识别当前站点**

- 提取 host

**Step 2: 写入站点策略**

- `proxy` / `direct`

**Step 3: 浏览器代理层生效**

- Chrome 生成 PAC
- Firefox 动态返回代理配置

### Task 9: UI 完善与可观测性

**Files:**
- Create: `apps/extension/src/features/settings/`
- Create: `apps/extension/src/components/status-badge.tsx`
- Create: `apps/companion/internal/api/http.go`

**Step 1: 完善运行状态面板**

- Companion 在线
- Mihomo 在线
- 最近错误

**Step 2: 增加日志入口**

- 显示最近失败原因

**Step 3: 暴露本地只读调试 API**

- 用于联调与后续桌面端扩展

### Task 10: 测试、打包与发布

**Files:**
- Create: `apps/extension/tests/`
- Create: `apps/companion/internal/.../*_test.go`
- Create: `docs/architecture/native-host-install.md`

**Step 1: 扩展端单元与 E2E 测试**

- 覆盖代理开关、右键菜单、Profile 切换

**Step 2: Companion 单元与集成测试**

- 覆盖导入、配置生成、Mihomo 控制

**Step 3: 安装器与发布说明**

- Windows 安装 Native Host
- Chrome / Firefox 加载开发版扩展

## 十三、开发优先级建议

按下面顺序做，阻塞最少：

1. 扩展骨架
2. Native Messaging 通信
3. Mihomo 启停
4. 导入器
5. Profile 激活
6. 代理开关
7. 节点 / 规则展示
8. 站点策略
9. 测试与安装器

## 十四、主要风险与规避

### 风险 1：Firefox 与 Chrome 代理能力差异

- 规避：建立独立浏览器适配层，不把浏览器 API 散落在业务组件中

### 风险 2：订阅格式差异过大

- 规避：先支持主流分享协议与 Clash YAML，稀有格式延后

### 风险 3：Mihomo 可执行文件分发复杂

- 规避：第一阶段先支持手动指定内核路径；第二阶段再做自动下载与校验

### 风险 4：扩展权限提示让用户敏感

- 规避：在设置页明确解释 `proxy`、`nativeMessaging`、`<all_urls>` 的用途

## 十五、建议的第一周交付目标

只做下面 4 件事：

1. 建好 WXT 扩展与 Go Companion 骨架
2. 打通 `ping` / `runtime.status` 的 Native Messaging
3. 能从扩展打开 / 关闭浏览器到 `127.0.0.1:7892`
4. 右键菜单能给当前站点写入“代理 / 直连”规则

做到这里，你就已经拥有“可演示”的第一版。
