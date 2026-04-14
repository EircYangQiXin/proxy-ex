# Companion Profile Sync Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 让扩展在导入、订阅刷新、激活配置后，把可用于后续 Mihomo 激活的 profile 状态同步到 Companion，并让 `runtime.status` 返回真实的 profile 统计。

**Architecture:** 扩展端继续以本地 `storage.local` 作为 profile 来源，但补充保留 `rawContent`。后台在 profile 状态发生变化后，通过 Native Messaging 发送 `profiles.sync` 给 Companion。Companion 将同步状态保存在内存服务中，并在 `runtime.status` 里返回最新统计，作为下一步接 Mihomo 的控制面基础。

**Tech Stack:** `TypeScript`、`WXT`、`Vitest`、`Go`、`Native Messaging`

---

### Task 1: 扩展端保留 profile 原始内容

**Files:**
- Modify: `packages/contracts/src/index.ts`
- Modify: `apps/extension/src/background/profile-controller.ts`
- Modify: `apps/extension/src/background/subscription-controller.ts`
- Test: `apps/extension/src/background/profile-controller.test.ts`
- Test: `apps/extension/src/background/subscription-controller.test.ts`

**Step 1: 写失败测试**
- 验证 profile 导入后会保留 `rawContent`
- 验证订阅新增/刷新后会更新 `rawContent`

**Step 2: 运行测试确认失败**

Run: `corepack pnpm --filter @proxy-ex/extension test -- src/background/profile-controller.test.ts src/background/subscription-controller.test.ts`

Expected: FAIL，提示缺少 `rawContent`

**Step 3: 写最小实现**
- 给 `ProxyProfile` 增加可选 `rawContent`
- 导入和订阅解析后把原始文本挂到 profile 上

**Step 4: 再跑测试确认通过**

### Task 2: 扩展端自动同步 profile 状态到 Companion

**Files:**
- Modify: `apps/extension/src/background/profile-controller.ts`
- Modify: `apps/extension/src/background/subscription-controller.ts`
- Create: `apps/extension/src/background/companion-profile-sync.ts`
- Modify: `apps/extension/entrypoints/background.ts`
- Test: `apps/extension/src/background/profile-controller.test.ts`
- Test: `apps/extension/src/background/subscription-controller.test.ts`

**Step 1: 写失败测试**
- 验证 profile 改变后会调用同步回调
- 验证订阅导致的 profile 改变也会触发同步回调

**Step 2: 运行测试确认失败**

**Step 3: 写最小实现**
- 引入 `profiles.sync` Native Messaging 消息
- 后台统一把 `ProfilesState` 发给 Companion
- 启动时做一次全量同步

**Step 4: 再跑测试确认通过**

### Task 3: Companion 接收同步并更新 runtime.status

**Files:**
- Modify: `apps/companion/internal/api/service.go`
- Modify: `apps/companion/internal/profile/service.go`
- Test: `apps/companion/internal/api/service_test.go`

**Step 1: 写失败测试**
- 验证 `profiles.sync` 后，`runtime.status` 返回同步后的 `profileCount` 和 `activeProfileId`

**Step 2: 运行 Go 测试确认失败**

Run: `go test ./...`

Expected: FAIL，提示 `profiles.sync` 未实现

**Step 3: 写最小实现**
- Companion profile service 持有内存态 profiles / activeProfileId
- `runtime.status` 读取真实内存态，不再固定返回空

**Step 4: 再跑测试确认通过**

### Task 4: 整体验证

**Files:**
- Verify only

**Step 1: 跑类型检查**

Run: `corepack pnpm typecheck`

**Step 2: 跑扩展测试**

Run: `corepack pnpm --filter @proxy-ex/extension test`

**Step 3: 跑构建**

Run: `corepack pnpm build`

**Step 4: 记录 Go 验证状态**
- 如果本机没有 Go，明确说明 Companion 代码未做本地编译验证
