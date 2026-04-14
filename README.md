# ProxyEx

ProxyEx 是一个面向 Chrome / Firefox 的代理管理项目，采用 `pnpm`
monorepo 组织浏览器扩展与本地 Go Companion。当前仓库聚焦三件事：
统一管理代理配置、把浏览器侧操作桥接到本地 Native Messaging、
并驱动 Mihomo 运行时完成启停与配置下发。

## 当前能力

- 浏览器扩展基础骨架，支持 Chrome 与 Firefox
- 全局代理开关与运行态查询
- 站点级代理策略匹配
- 代理配置导入、存储与运行时配置生成
- 订阅数据持久化与后台控制器
- 通过 Native Messaging 与本地 Companion 通信
- Companion 负责 Mihomo 配置落盘、启动、停止与状态回传
- 提供 Windows Native Host 安装 / 卸载 PowerShell 脚本

## 仓库结构

```text
.
├── apps
│   ├── companion      # Go 本地 Companion
│   └── extension      # WXT + React 浏览器扩展
├── packages
│   └── contracts      # 扩展与 Companion 共享类型定义
├── docs
│   └── plans          # 过程性设计与实施文档
├── package.json
└── pnpm-workspace.yaml
```

## 技术栈

- `pnpm` workspace
- `TypeScript`
- `React 18`
- `WXT`
- `Go 1.23`
- `Vitest`
- `PowerShell`

## 快速开始

### 1. 安装依赖

```powershell
corepack pnpm install
```

### 2. 启动扩展开发模式

```powershell
corepack pnpm dev:extension
```

### 3. 类型检查

```powershell
corepack pnpm typecheck
```

### 4. 构建扩展

```powershell
corepack pnpm build
```

## Companion 开发

Companion 位于 `apps/companion`，负责 Native Messaging 与 Mihomo
运行时桥接。当前为 Windows 优先实现，并附带本地 Host 清单安装脚本。

运行 Go 测试：

```powershell
Set-Location apps/companion
go test ./...
```

安装 Native Host 示例：

```powershell
.\apps\companion\scripts\install-host.ps1 `
  -HostName "com.proxyex.nativehost" `
  -ChromeExtensionId "abcdefghijklmnopabcdefghijklmnop" `
  -FirefoxExtensionId "proxyex@example.com" `
  -BinaryPath "D:\apps\proxy-ex\proxy-ex-companion.exe" `
  -ManifestRoot "D:\apps\proxy-ex\native-host"
```

## 开发说明

- 当前仓库仍处于 `0.1.0` 阶段
- 根包 `private: true` 表示暂不以 npm 包形式发布
- `packages/contracts` 负责浏览器端与 Companion 之间的共享协议
- 扩展 Manifest 已声明 `proxy`、`nativeMessaging`、`storage`
  等关键权限

## 路线方向

- 完善扩展 UI 与运行态联动
- 补全配置订阅同步闭环
- 强化 Mihomo 控制与错误反馈
- 完善打包、安装与发布流程
