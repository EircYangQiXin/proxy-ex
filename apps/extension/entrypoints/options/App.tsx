import { useEffect, useMemo, useState } from "react";
import type { CSSProperties, ChangeEvent } from "react";
import type { ProfileSourceType } from "@proxy-ex/contracts";

import { activateProfile, importProfile, requestProfilesState } from "../../src/api/profile-bridge";
import { requestExtensionRuntimeState } from "../../src/api/runtime-bridge";
import { analyzeProfileImportContent } from "../../src/features/profiles/profile-import-preview";
import { removeSitePolicy, requestSitePolicies } from "../../src/api/site-policy-bridge";
import {
  addSubscription,
  previewSubscription,
  refreshAllSubscriptions,
  refreshSubscription,
  removeSubscription,
  requestSubscriptionsState
} from "../../src/api/subscription-bridge";
import { createInitialRuntimeState } from "../../src/store/runtime";
import type { ProfilesState } from "../../src/types/profile-management";
import type { SubscriptionPreviewResult } from "../../src/types/subscription-management";
import type { SubscriptionsState } from "../../src/types/subscription-management";
import type { RuntimeSnapshot } from "../../src/types/runtime";
import type { SitePolicyRule } from "@proxy-ex/contracts";

const sectionLinks = [
  { href: "#import-section", label: "导入配置" },
  { href: "#profiles-section", label: "配置列表" },
  { href: "#details-section", label: "配置详情" },
  { href: "#rules-section", label: "站点规则" },
  { href: "#subscriptions-section", label: "订阅管理" }
] as const;

export function App() {
  const [runtime, setRuntime] = useState<RuntimeSnapshot>(() => createInitialRuntimeState());
  const [profilesState, setProfilesState] = useState<ProfilesState>({
    profiles: [],
    activeProfileId: null
  });
  const [subscriptionsState, setSubscriptionsState] = useState<SubscriptionsState>({
    subscriptions: []
  });
  const [sitePolicies, setSitePolicies] = useState<SitePolicyRule[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [draftSourceType, setDraftSourceType] = useState<ProfileSourceType>("file");
  const [draftSubscriptionName, setDraftSubscriptionName] = useState("");
  const [draftSubscriptionUrl, setDraftSubscriptionUrl] = useState("");
  const [subscriptionPreviewResult, setSubscriptionPreviewResult] = useState<SubscriptionPreviewResult | null>(null);
  const [message, setMessage] = useState("等待导入");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void refreshAll();
  }, []);

  const selectedProfile = useMemo(
    () =>
      profilesState.profiles.find((profile) => profile.id === selectedProfileId) ??
      profilesState.profiles.find((profile) => profile.id === profilesState.activeProfileId) ??
      null,
    [profilesState, selectedProfileId],
  );
  const importPreview = useMemo(() => analyzeProfileImportContent(draftContent), [draftContent]);
  const subscriptionPreview = useMemo(
    () => analyzeProfileImportContent(subscriptionPreviewResult?.content ?? ""),
    [subscriptionPreviewResult],
  );

  async function refreshAll(): Promise<void> {
    await Promise.all([
      handleRefreshRuntime(),
      handleRefreshProfiles(),
      handleRefreshSitePolicies(),
      handleRefreshSubscriptions()
    ]);
  }

  async function handleRefreshRuntime(): Promise<void> {
    const response = await requestExtensionRuntimeState();
    if (!response.ok) {
      setRuntime((current) => ({
        ...current,
        health: "degraded",
        extensionRuntime: null,
        lastSyncAt: new Date().toISOString()
      }));
      setMessage(response.error.message);
      return;
    }

    setRuntime((current) => ({
      ...current,
      health: response.data.companionConnected ? "ready" : "degraded",
      proxyEnabled: response.data.globalProxyEnabled,
      runtimeStatus: response.data.runtimeStatus,
      extensionRuntime: response.data,
      lastSyncAt: new Date().toISOString()
    }));
  }

  async function handleRefreshProfiles(): Promise<void> {
    const response = await requestProfilesState();
    if (!response.ok) {
      setMessage(response.error.message);
      return;
    }

    setProfilesState(response.data);
    setSelectedProfileId((current) => current ?? response.data.activeProfileId ?? response.data.profiles[0]?.id ?? null);
  }

  async function handleRefreshSitePolicies(): Promise<void> {
    const response = await requestSitePolicies();
    if (!response.ok) {
      setMessage(response.error.message);
      return;
    }

    setSitePolicies(response.data);
  }

  async function handleRefreshSubscriptions(): Promise<void> {
    const response = await requestSubscriptionsState();
    if (!response.ok) {
      setMessage(response.error.message);
      return;
    }

    setSubscriptionsState(response.data);
  }

  async function handleRefreshAllSubscriptions(): Promise<void> {
    setSubmitting(true);
    const response = await refreshAllSubscriptions();
    setSubmitting(false);

    if (!response.ok) {
      setMessage(response.error.message);
      await handleRefreshSubscriptions();
      return;
    }

    const failedCount = response.data.subscriptions.filter((subscription) => subscription.lastError).length;
    setSubscriptionsState(response.data);
    setMessage(
      response.data.subscriptions.length === 0
        ? "当前没有可更新的订阅。"
        : failedCount > 0
          ? `全部订阅已刷新，${failedCount} 条失败。`
          : "全部订阅已刷新",
    );
    await Promise.all([handleRefreshProfiles(), handleRefreshRuntime()]);
  }

  async function handleImportProfile(): Promise<void> {
    if (!draftContent.trim()) {
      setMessage("请先粘贴配置内容或选择配置文件。");
      return;
    }

    setSubmitting(true);
    const response = await importProfile({
      content: draftContent,
      sourceType: draftSourceType,
      name: draftName.trim() || undefined
    });
    setSubmitting(false);

    if (!response.ok) {
      setMessage(response.error.message);
      return;
    }

    setProfilesState(response.data);
    setSelectedProfileId(response.data.activeProfileId);
    setMessage(`已导入 ${response.data.profiles.at(-1)?.name ?? "配置"}`);
    await handleRefreshRuntime();
  }

  async function handleActivateProfile(profileId: string): Promise<void> {
    const response = await activateProfile({ profileId });
    if (!response.ok) {
      setMessage(response.error.message);
      return;
    }

    setProfilesState(response.data);
    setSelectedProfileId(profileId);
    setMessage("活动配置已切换");
    await handleRefreshRuntime();
  }

  async function handleRemoveSiteRule(host: string): Promise<void> {
    const response = await removeSitePolicy({ host });
    if (!response.ok) {
      setMessage(response.error.message);
      return;
    }

    setSitePolicies(response.data);
    setMessage(`已移除 ${host} 的站点规则`);
    await handleRefreshRuntime();
  }

  async function handleAddSubscription(): Promise<void> {
    if (!draftSubscriptionUrl.trim()) {
      setMessage("请先输入订阅 URL。");
      return;
    }

    setSubmitting(true);
    const response = await addSubscription({
      url: draftSubscriptionUrl.trim(),
      name: draftSubscriptionName.trim() || undefined
    });
    setSubmitting(false);

    if (!response.ok) {
      setMessage(response.error.message);
      return;
    }

    setSubscriptionsState(response.data);
    setMessage(`订阅已加入：${draftSubscriptionName.trim() || draftSubscriptionUrl.trim()}`);
    await Promise.all([handleRefreshProfiles(), handleRefreshRuntime()]);
  }

  async function handlePreviewSubscription(): Promise<void> {
    if (!draftSubscriptionUrl.trim()) {
      setMessage("请先输入订阅 URL。");
      return;
    }

    setSubmitting(true);
    const response = await previewSubscription({
      url: draftSubscriptionUrl.trim()
    });
    setSubmitting(false);

    if (!response.ok) {
      setMessage(response.error.message);
      return;
    }

    setSubscriptionPreviewResult(response.data);
    setMessage("订阅预览已更新");
  }

  async function handleRefreshSubscription(subscriptionId: string): Promise<void> {
    setSubmitting(true);
    const response = await refreshSubscription({
      subscriptionId
    });
    setSubmitting(false);

    if (!response.ok) {
      setMessage(response.error.message);
      await handleRefreshSubscriptions();
      return;
    }

    setSubscriptionsState(response.data);
    setMessage("订阅已刷新");
    await Promise.all([handleRefreshProfiles(), handleRefreshRuntime()]);
  }

  async function handleRemoveSubscription(subscriptionId: string): Promise<void> {
    setSubmitting(true);
    const response = await removeSubscription({
      subscriptionId
    });
    setSubmitting(false);

    if (!response.ok) {
      setMessage(response.error.message);
      return;
    }

    setSubscriptionsState(response.data);
    setMessage("订阅已移除");
    await Promise.all([handleRefreshProfiles(), handleRefreshRuntime()]);
  }

  async function handlePickFile(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const text = await file.text();
    setDraftContent(text);
    setDraftName(file.name.replace(/\.[^.]+$/, ""));
    setDraftSourceType("file");
    setMessage(`已载入文件 ${file.name}`);
  }

  const activeProfileLabel =
    runtime.extensionRuntime?.activeProfileName ??
    runtime.extensionRuntime?.activeProfileId ??
    "未激活";
  const latestSyncLabel = runtime.lastSyncAt
    ? new Date(runtime.lastSyncAt).toLocaleString()
    : "尚未同步";
  const subscriptionCount = runtime.extensionRuntime?.subscriptionCount ?? 0;
  const subscriptionErrorCount = runtime.extensionRuntime?.subscriptionErrorCount ?? 0;
  const subscriptionHealthLabel =
    subscriptionCount === 0
      ? "未添加订阅"
      : subscriptionErrorCount > 0
        ? `${subscriptionErrorCount} 条异常`
        : `${subscriptionCount} 条可用`;

  return (
    <main style={styles.page}>
      <section style={styles.panel}>
        <section style={styles.heroPanel}>
          <div style={styles.heroContent}>
            <p style={styles.kicker}>ProxyEx Settings Center</p>
            <h1 style={styles.title}>浏览器代理完整设置页</h1>
            <p style={styles.copy}>
              这里承载导入、节点、规则和订阅等完整配置工作流；工具栏 `popup`
              只保留快速控制，复杂内容统一放在这个独立设置页。
            </p>
          </div>

          <div style={styles.heroAside}>
            <div style={styles.heroBadges}>
              <span style={styles.heroBadgePrimary}>扩展程序选项会打开这里</span>
              <span style={styles.heroBadgeSecondary}>popup 中也可以一键进入设置页</span>
              <span style={styles.heroBadgeSecondary}>
                {runtime.extensionRuntime?.companionConnected ? "Companion 在线" : "Companion 离线"}
              </span>
            </div>
            <div style={styles.heroActions}>
              <button style={styles.button} type="button" disabled={submitting} onClick={() => void refreshAll()}>
                {submitting ? "处理中..." : "刷新全部状态"}
              </button>
              <p style={styles.heroMeta}>最近同步：{latestSyncLabel}</p>
            </div>
          </div>
        </section>

        <nav style={styles.quickNav} aria-label="设置区导航">
          {sectionLinks.map((section) => (
            <a key={section.href} href={section.href} style={styles.quickLink}>
              {section.label}
            </a>
          ))}
        </nav>

        <section style={styles.overviewGrid}>
          <article style={styles.overviewCardWarm}>
            <span style={styles.overviewLabel}>浏览器代理</span>
            <strong style={styles.overviewValue}>{runtime.proxyEnabled ? "全局代理已开启" : "当前直连"}</strong>
            <p style={styles.overviewMeta}>{toModeLabel(runtime.extensionRuntime?.proxyMode ?? "direct")}</p>
          </article>

          <article style={styles.overviewCardCool}>
            <span style={styles.overviewLabel}>活动配置</span>
            <strong style={styles.overviewValue}>{activeProfileLabel}</strong>
            <p style={styles.overviewMeta}>已导入 {profilesState.profiles.length} 份配置</p>
          </article>

          <article style={styles.overviewCardNeutral}>
            <span style={styles.overviewLabel}>站点规则</span>
            <strong style={styles.overviewValue}>{sitePolicies.length}</strong>
            <p style={styles.overviewMeta}>右键菜单与设置页统一管理</p>
          </article>

          <article style={styles.overviewCardDark}>
            <span style={styles.overviewLabel}>订阅状态</span>
            <strong style={styles.overviewValue}>{subscriptionHealthLabel}</strong>
            <p style={styles.overviewMeta}>
              {subscriptionCount === 0 ? "添加后会自动抓取配置" : `共 ${subscriptionCount} 条订阅`}
            </p>
          </article>
        </section>

        <div style={styles.layout}>
          <section id="import-section" style={{ ...styles.importPanel, ...styles.sectionAnchor }}>
            <div style={styles.sectionHeading}>
              <h2 style={styles.sectionTitle}>导入配置</h2>
              <p style={styles.sectionCopy}>
                支持本地文件、手工输入、Clash YAML、V2Ray 分享链接和 base64 订阅文本。
              </p>
            </div>
            <div style={styles.formRow}>
              <label style={styles.label}>
                配置名称
                <input
                  style={styles.input}
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                  placeholder="例如：Clash Verge HK"
                />
              </label>
              <label style={styles.label}>
                来源类型
                <select
                  style={styles.input}
                  value={draftSourceType}
                  onChange={(event) => setDraftSourceType(event.target.value as ProfileSourceType)}
                >
                  <option value="file">文件</option>
                  <option value="share-link">分享链接</option>
                  <option value="subscription">订阅</option>
                  <option value="manual">手工输入</option>
                </select>
              </label>
            </div>

            <label style={styles.upload}>
              读取文件
              <input type="file" hidden accept=".yaml,.yml,.txt,.json" onChange={(event) => void handlePickFile(event)} />
            </label>

            <textarea
              style={styles.textarea}
              value={draftContent}
              onChange={(event) => setDraftContent(event.target.value)}
              placeholder={"粘贴 Clash YAML、vmess/vless/trojan/ss 分享链接，或 base64 订阅文本"}
            />

            <section style={styles.previewCard}>
              <div style={styles.previewHeader}>
                <div>
                  <p style={styles.previewLabel}>内容预判</p>
                  <strong style={styles.previewValue}>{toImportPreviewLabel(importPreview.kind)}</strong>
                </div>
                {importPreview.nodeCount > 0 ? (
                  <span style={styles.badge}>识别节点 {importPreview.nodeCount}</span>
                ) : null}
              </div>
              {Object.keys(importPreview.protocolCounts).length > 0 ? (
                <div style={styles.previewTags}>
                  {Object.entries(importPreview.protocolCounts).map(([protocol, count]) => (
                    <span key={protocol} style={styles.badge}>
                      {protocol} × {count}
                    </span>
                  ))}
                </div>
              ) : null}
              {importPreview.kind === "base64-share-links" ? (
                <p style={styles.previewHint}>
                  当前输入看起来是 base64 订阅文本，下面显示的是解码后的原文预览。
                </p>
              ) : null}
              {importPreview.kind === "unsupported" ? (
                <p style={styles.previewHint}>
                  当前内容还没识别成 Clash YAML 或分享链接订阅。
                </p>
              ) : null}
              {importPreview.shareLinks.length > 0 ? (
                <ul style={styles.previewList}>
                  {importPreview.shareLinks.slice(0, 6).map((link, index) => (
                    <li key={`${link.protocol}-${link.displayName}-${index}`} style={styles.previewListItem}>
                      <strong>{link.displayName}</strong>
                      <span>{[link.protocol, link.server, link.port].filter(Boolean).join(" · ")}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {importPreview.decodedContent ? (
                <textarea
                  style={styles.previewTextarea}
                  value={importPreview.decodedContent}
                  readOnly
                />
              ) : null}
            </section>

            <div style={styles.toolbar}>
              <button style={styles.button} type="button" disabled={submitting} onClick={() => void handleImportProfile()}>
                {submitting ? "导入中..." : "导入配置"}
              </button>
              <button style={styles.secondaryButton} type="button" disabled={submitting} onClick={() => void refreshAll()}>
                刷新状态
              </button>
              <span style={styles.message}>{message}</span>
            </div>
          </section>

          <section id="profiles-section" style={{ ...styles.listPanel, ...styles.sectionAnchor }}>
            <div style={styles.sectionHeading}>
              <h2 style={styles.sectionTitle}>配置列表</h2>
              <p style={styles.sectionCopy}>
                导入后的配置集中展示在这里。切换活动配置后，Companion 会同步运行时使用的配置。
              </p>
            </div>
            <div style={styles.runtimeCard}>
              <div style={styles.runtimeRow}>
                <span>代理模式</span>
                <strong>{toModeLabel(runtime.extensionRuntime?.proxyMode ?? "direct")}</strong>
              </div>
              <div style={styles.runtimeRow}>
                <span>活动配置</span>
                <strong>{activeProfileLabel}</strong>
              </div>
              <div style={styles.runtimeRow}>
                <span>Companion</span>
                <strong>{runtime.extensionRuntime?.companionConnected ? "在线" : "离线"}</strong>
              </div>
              <div style={styles.runtimeRow}>
                <span>订阅数量</span>
                <strong>{subscriptionCount}</strong>
              </div>
              <div style={styles.runtimeRow}>
                <span>订阅异常</span>
                <strong>{subscriptionErrorCount}</strong>
              </div>
            </div>
            {runtime.extensionRuntime?.latestSubscriptionError ? (
              <p style={styles.runtimeWarning}>
                最近订阅异常：{runtime.extensionRuntime.latestSubscriptionError}
              </p>
            ) : null}

            <div style={styles.profileList}>
              {profilesState.profiles.length === 0 ? (
                <p style={styles.empty}>还没有导入任何配置。</p>
              ) : (
                profilesState.profiles.map((profile) => (
                  <article
                    key={profile.id}
                    style={{
                      ...styles.profileCard,
                      ...(profile.id === selectedProfile?.id ? styles.profileCardActive : null)
                    }}
                  >
                    <button
                      style={styles.profileButton}
                      type="button"
                      onClick={() => setSelectedProfileId(profile.id)}
                    >
                      <span style={styles.profileName}>{profile.name}</span>
                      <span style={styles.profileMeta}>{profile.format}</span>
                    </button>
                    <div style={styles.profileActions}>
                      <span style={styles.badge}>
                        {profilesState.activeProfileId === profile.id ? "当前活动" : "已导入"}
                      </span>
                      <button
                        style={styles.secondaryButton}
                        type="button"
                        onClick={() => void handleActivateProfile(profile.id)}
                      >
                        设为活动
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        </div>

        <section id="details-section" style={{ ...styles.detailsPanel, ...styles.sectionAnchor }}>
          <div style={styles.sectionHeading}>
            <h2 style={styles.sectionTitle}>配置详情</h2>
            <p style={styles.sectionCopy}>
              选中某个配置后，这里展示节点、分组和规则，用来核对解析后的结果。
            </p>
          </div>
          {!selectedProfile ? (
            <p style={styles.empty}>选择一个配置后，这里会显示节点、分组和规则。</p>
          ) : (
            <>
              <div style={styles.stats}>
                <div style={styles.statCard}>
                  <span style={styles.statLabel}>节点</span>
                  <strong style={styles.statValue}>{selectedProfile.proxies.length}</strong>
                </div>
                <div style={styles.statCard}>
                  <span style={styles.statLabel}>分组</span>
                  <strong style={styles.statValue}>{selectedProfile.groups.length}</strong>
                </div>
                <div style={styles.statCard}>
                  <span style={styles.statLabel}>规则</span>
                  <strong style={styles.statValue}>{selectedProfile.rules.length}</strong>
                </div>
              </div>

              <div style={styles.detailGrid}>
                <section style={styles.detailCard}>
                  <h3 style={styles.detailTitle}>节点列表</h3>
                  <ul style={styles.detailList}>
                    {selectedProfile.proxies.map((proxy) => (
                      <li key={proxy.id} style={styles.detailItem}>
                        <strong>{proxy.name}</strong>
                        <span>{[proxy.type, proxy.server, proxy.port].filter(Boolean).join(" · ")}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section style={styles.detailCard}>
                  <h3 style={styles.detailTitle}>代理分组</h3>
                  <ul style={styles.detailList}>
                    {selectedProfile.groups.map((group) => (
                      <li key={group.id} style={styles.detailItem}>
                        <strong>{group.name}</strong>
                        <span>{group.candidates.join(", ") || "无候选节点"}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section style={styles.detailCard}>
                  <h3 style={styles.detailTitle}>规则列表</h3>
                  <ul style={styles.detailList}>
                    {selectedProfile.rules.map((rule) => (
                      <li key={rule.id} style={styles.detailItem}>
                        <strong>{rule.type}</strong>
                        <span>{[rule.value, rule.target].filter(Boolean).join(" → ")}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </>
          )}
        </section>

        <section id="rules-section" style={{ ...styles.detailsPanel, ...styles.sectionAnchor }}>
          <div style={styles.sectionHeading}>
            <h2 style={styles.sectionTitle}>站点规则</h2>
            <p style={styles.sectionCopy}>
              这里汇总右键菜单和手工维护的站点策略，优先级高于全局浏览器代理开关。
            </p>
          </div>
          {sitePolicies.length === 0 ? (
            <p style={styles.empty}>还没有站点规则。你可以在网页右键菜单中快速添加。</p>
          ) : (
            <div style={styles.profileList}>
              {sitePolicies.map((rule) => (
                <article key={rule.id} style={styles.profileCard}>
                  <div style={styles.profileButton}>
                    <span style={styles.profileName}>{rule.pattern}</span>
                    <span style={styles.profileMeta}>{rule.mode}</span>
                  </div>
                  <div style={styles.profileActions}>
                    <span style={styles.badge}>{rule.source === "manual" ? "手动规则" : "右键规则"}</span>
                    <button
                      style={styles.secondaryButton}
                      type="button"
                      onClick={() => void handleRemoveSiteRule(rule.pattern)}
                    >
                      删除规则
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section id="subscriptions-section" style={{ ...styles.detailsPanel, ...styles.sectionAnchor }}>
          <div style={styles.sectionHeading}>
            <h2 style={styles.sectionTitle}>订阅管理</h2>
            <p style={styles.sectionCopy}>
              支持添加远程订阅、预览返回内容、刷新单条或批量同步，并查看关联配置和错误状态。
            </p>
          </div>
          <div style={styles.formRow}>
            <label style={styles.label}>
              订阅名称
              <input
                style={styles.input}
                value={draftSubscriptionName}
                onChange={(event) => setDraftSubscriptionName(event.target.value)}
                placeholder="例如：Clash Verge 机场"
              />
            </label>
            <label style={styles.label}>
              订阅 URL
              <input
                style={styles.input}
                value={draftSubscriptionUrl}
                onChange={(event) => setDraftSubscriptionUrl(event.target.value)}
                placeholder="https://example.com/subscription.txt"
              />
            </label>
          </div>
          <div style={styles.toolbar}>
            <button
              style={styles.button}
              type="button"
              disabled={submitting}
              onClick={() => void handleAddSubscription()}
            >
              添加订阅
            </button>
            <button
              style={styles.secondaryButton}
              type="button"
              disabled={submitting}
              onClick={() => void handlePreviewSubscription()}
            >
              预览订阅
            </button>
            <button
              style={styles.secondaryButton}
              type="button"
              disabled={submitting}
              onClick={() => void handleRefreshAllSubscriptions()}
            >
              全部更新
            </button>
            <button
              style={styles.secondaryButton}
              type="button"
              disabled={submitting}
              onClick={() => void handleRefreshSubscriptions()}
            >
              刷新订阅列表
            </button>
          </div>
          {subscriptionPreviewResult ? (
            <section style={styles.previewCard}>
              <div style={styles.previewHeader}>
                <div>
                  <p style={styles.previewLabel}>远程订阅预览</p>
                  <strong style={styles.previewValue}>{toImportPreviewLabel(subscriptionPreview.kind)}</strong>
                </div>
                <span style={styles.badge}>
                  抓取于 {new Date(subscriptionPreviewResult.fetchedAt).toLocaleTimeString()}
                </span>
              </div>
              <p style={styles.subscriptionUrl}>{subscriptionPreviewResult.url}</p>
              {subscriptionPreview.nodeCount > 0 ? (
                <div style={styles.previewTags}>
                  <span style={styles.badge}>识别节点 {subscriptionPreview.nodeCount}</span>
                  {Object.entries(subscriptionPreview.protocolCounts).map(([protocol, count]) => (
                    <span key={protocol} style={styles.badge}>
                      {protocol} × {count}
                    </span>
                  ))}
                </div>
              ) : null}
              {subscriptionPreview.kind === "base64-share-links" ? (
                <p style={styles.previewHint}>
                  当前订阅返回的是 base64 文本，下面展示解码后的原文。
                </p>
              ) : null}
              {subscriptionPreview.shareLinks.length > 0 ? (
                <ul style={styles.previewList}>
                  {subscriptionPreview.shareLinks.slice(0, 8).map((link, index) => (
                    <li key={`${link.protocol}-${link.displayName}-${index}`} style={styles.previewListItem}>
                      <strong>{link.displayName}</strong>
                      <span>{[link.protocol, link.server, link.port].filter(Boolean).join(" · ")}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <textarea
                style={styles.previewTextarea}
                value={subscriptionPreview.decodedContent ?? subscriptionPreviewResult.content}
                readOnly
              />
            </section>
          ) : null}
          {subscriptionsState.subscriptions.length === 0 ? (
            <p style={styles.empty}>还没有订阅。添加后会自动抓取并生成配置。</p>
          ) : (
            <div style={styles.profileList}>
              {subscriptionsState.subscriptions.map((subscription) => (
                <article key={subscription.id} style={styles.profileCard}>
                  <div style={styles.subscriptionHeader}>
                    <div>
                      <div style={styles.profileName}>{subscription.name}</div>
                      <div style={styles.subscriptionUrl}>{subscription.url}</div>
                    </div>
                    <div style={styles.subscriptionMeta}>
                      <span style={styles.badge}>
                        最近尝试 {subscription.lastAttemptAt
                          ? new Date(subscription.lastAttemptAt).toLocaleString()
                          : "未同步"}
                      </span>
                      <span style={styles.badge}>
                        最近成功 {subscription.lastUpdatedAt
                          ? new Date(subscription.lastUpdatedAt).toLocaleString()
                          : "从未成功"}
                      </span>
                    </div>
                  </div>
                  {subscription.lastError ? (
                    <p style={styles.subscriptionError}>{subscription.lastError}</p>
                  ) : null}
                  <div style={styles.profileActions}>
                    <span style={styles.badge}>关联配置 {subscription.profileId}</span>
                    <div style={styles.inlineActions}>
                      <button
                        style={styles.secondaryButton}
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleRefreshSubscription(subscription.id)}
                      >
                        更新订阅
                      </button>
                      <button
                        style={styles.secondaryButton}
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleRemoveSubscription(subscription.id)}
                      >
                        删除订阅
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}

function toModeLabel(mode: "direct" | "global" | "site-policy"): string {
  if (mode === "global") {
    return "全局代理";
  }

  if (mode === "site-policy") {
    return "站点规则";
  }

  return "直连";
}

function toImportPreviewLabel(kind: ReturnType<typeof analyzeProfileImportContent>["kind"]): string {
  if (kind === "clash") {
    return "Clash / Mihomo YAML";
  }

  if (kind === "share-links") {
    return "分享链接";
  }

  if (kind === "base64-share-links") {
    return "Base64 订阅";
  }

  if (kind === "unsupported") {
    return "未识别";
  }

  return "等待输入";
}

const styles: Record<string, CSSProperties> = {
  page: {
    margin: 0,
    minHeight: "100vh",
    padding: "32px",
    background: "radial-gradient(circle at top left, #f7e8c8 0%, #f8fbff 38%, #edf3f9 100%)",
    color: "#172033",
    fontFamily: "'Bahnschrift', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
  },
  panel: {
    maxWidth: "1240px",
    margin: "0 auto",
    padding: "28px",
    borderRadius: "28px",
    background: "rgba(255, 255, 255, 0.9)",
    boxShadow: "0 18px 54px rgba(23, 32, 51, 0.12)",
    backdropFilter: "blur(16px)"
  },
  heroPanel: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
    gap: "20px",
    padding: "24px",
    borderRadius: "24px",
    background: "linear-gradient(135deg, rgba(11, 82, 143, 0.96) 0%, rgba(22, 126, 158, 0.92) 100%)",
    color: "#ffffff"
  },
  heroContent: {
    display: "grid",
    gap: "12px"
  },
  heroAside: {
    display: "grid",
    alignContent: "space-between",
    gap: "16px"
  },
  heroBadges: {
    display: "flex",
    flexWrap: "wrap",
    gap: "10px"
  },
  heroBadgePrimary: {
    display: "inline-flex",
    alignItems: "center",
    borderRadius: "999px",
    padding: "8px 12px",
    background: "rgba(255, 255, 255, 0.2)",
    color: "#ffffff",
    fontSize: "12px",
    fontWeight: 700
  },
  heroBadgeSecondary: {
    display: "inline-flex",
    alignItems: "center",
    borderRadius: "999px",
    padding: "8px 12px",
    background: "rgba(7, 24, 43, 0.22)",
    color: "#dff6ff",
    fontSize: "12px",
    fontWeight: 700
  },
  heroActions: {
    display: "grid",
    justifyItems: "start",
    gap: "12px"
  },
  heroMeta: {
    margin: 0,
    fontSize: "13px",
    color: "rgba(255, 255, 255, 0.88)"
  },
  kicker: {
    margin: 0,
    fontSize: "12px",
    fontWeight: 700,
    letterSpacing: "0.14em",
    textTransform: "uppercase",
    color: "#d0e8ff"
  },
  title: {
    margin: 0,
    fontSize: "38px",
    lineHeight: 1.08
  },
  copy: {
    margin: 0,
    maxWidth: "720px",
    fontSize: "15px",
    lineHeight: 1.8,
    color: "rgba(255, 255, 255, 0.92)"
  },
  quickNav: {
    position: "sticky",
    top: "16px",
    zIndex: 1,
    display: "flex",
    flexWrap: "wrap",
    gap: "10px",
    marginTop: "18px",
    padding: "12px",
    borderRadius: "18px",
    background: "rgba(255, 255, 255, 0.86)",
    border: "1px solid #d8e6f6",
    boxShadow: "0 8px 22px rgba(23, 32, 51, 0.06)",
    backdropFilter: "blur(10px)"
  },
  quickLink: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "999px",
    padding: "10px 14px",
    background: "#edf5ff",
    color: "#0d5da4",
    fontSize: "13px",
    fontWeight: 700,
    textDecoration: "none"
  },
  overviewGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: "16px",
    marginTop: "22px"
  },
  overviewCardWarm: {
    padding: "18px",
    borderRadius: "20px",
    background: "linear-gradient(180deg, #fff3df 0%, #fffaf0 100%)",
    border: "1px solid #f3d8af",
    display: "grid",
    gap: "8px"
  },
  overviewCardCool: {
    padding: "18px",
    borderRadius: "20px",
    background: "linear-gradient(180deg, #eef7ff 0%, #f8fbff 100%)",
    border: "1px solid #d2e5fb",
    display: "grid",
    gap: "8px"
  },
  overviewCardNeutral: {
    padding: "18px",
    borderRadius: "20px",
    background: "linear-gradient(180deg, #f6f8fb 0%, #ffffff 100%)",
    border: "1px solid #dce5ef",
    display: "grid",
    gap: "8px"
  },
  overviewCardDark: {
    padding: "18px",
    borderRadius: "20px",
    background: "linear-gradient(180deg, #213548 0%, #30485d 100%)",
    border: "1px solid #38556c",
    display: "grid",
    gap: "8px",
    color: "#ffffff"
  },
  overviewLabel: {
    fontSize: "12px",
    textTransform: "uppercase",
    letterSpacing: "0.08em",
    color: "inherit",
    opacity: 0.72
  },
  overviewValue: {
    fontSize: "24px",
    lineHeight: 1.2
  },
  overviewMeta: {
    margin: 0,
    fontSize: "13px",
    lineHeight: 1.6,
    opacity: 0.82
  },
  layout: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
    gap: "20px",
    marginTop: "24px"
  },
  importPanel: {
    padding: "20px",
    borderRadius: "20px",
    background: "#fffaf2",
    border: "1px solid #eadfca"
  },
  listPanel: {
    padding: "20px",
    borderRadius: "20px",
    background: "#f7fbff",
    border: "1px solid #d8e6f6"
  },
  detailsPanel: {
    marginTop: "20px",
    padding: "22px",
    borderRadius: "22px",
    background: "#ffffff",
    border: "1px solid #e4ebf3"
  },
  sectionAnchor: {
    scrollMarginTop: "92px"
  },
  sectionHeading: {
    display: "grid",
    gap: "8px"
  },
  sectionTitle: {
    margin: 0,
    fontSize: "22px"
  },
  sectionCopy: {
    margin: 0,
    fontSize: "14px",
    lineHeight: 1.7,
    color: "#4d6989"
  },
  formRow: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
    gap: "12px",
    marginTop: "16px"
  },
  label: {
    display: "grid",
    gap: "8px",
    fontSize: "13px",
    color: "#4d6989"
  },
  input: {
    width: "100%",
    borderRadius: "12px",
    border: "1px solid #cfd8e5",
    padding: "11px 12px",
    fontSize: "14px",
    background: "#ffffff",
    boxSizing: "border-box"
  },
  upload: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    marginTop: "14px",
    borderRadius: "999px",
    padding: "10px 16px",
    background: "#e8f1fb",
    color: "#0d5da4",
    cursor: "pointer",
    fontSize: "13px",
    fontWeight: 600
  },
  textarea: {
    width: "100%",
    minHeight: "260px",
    marginTop: "14px",
    borderRadius: "16px",
    border: "1px solid #cfd8e5",
    padding: "14px",
    fontSize: "13px",
    lineHeight: 1.6,
    fontFamily: "'Cascadia Code', 'Consolas', monospace",
    resize: "vertical",
    boxSizing: "border-box"
  },
  previewCard: {
    marginTop: "14px",
    padding: "14px",
    borderRadius: "16px",
    background: "#fcfdff",
    border: "1px solid #d8e6f6",
    display: "grid",
    gap: "10px"
  },
  previewHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "12px"
  },
  previewLabel: {
    margin: 0,
    fontSize: "11px",
    color: "#4d6989",
    letterSpacing: "0.08em",
    textTransform: "uppercase"
  },
  previewValue: {
    display: "block",
    marginTop: "4px",
    fontSize: "16px"
  },
  previewTags: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px"
  },
  previewHint: {
    margin: 0,
    fontSize: "12px",
    lineHeight: 1.6,
    color: "#4d6989"
  },
  previewList: {
    margin: 0,
    padding: 0,
    listStyle: "none",
    display: "grid",
    gap: "8px"
  },
  previewListItem: {
    display: "grid",
    gap: "4px",
    fontSize: "12px"
  },
  previewTextarea: {
    width: "100%",
    minHeight: "140px",
    borderRadius: "12px",
    border: "1px solid #cfd8e5",
    padding: "12px",
    fontSize: "12px",
    lineHeight: 1.6,
    fontFamily: "'Cascadia Code', 'Consolas', monospace",
    resize: "vertical",
    background: "#ffffff",
    boxSizing: "border-box"
  },
  toolbar: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px",
    marginTop: "16px"
  },
  button: {
    border: 0,
    borderRadius: "999px",
    padding: "10px 16px",
    background: "#0f6cbd",
    color: "#ffffff",
    cursor: "pointer",
    fontSize: "13px",
    fontWeight: 600
  },
  secondaryButton: {
    border: "1px solid #c8d6e5",
    borderRadius: "999px",
    padding: "10px 16px",
    background: "#ffffff",
    color: "#172033",
    cursor: "pointer",
    fontSize: "13px",
    fontWeight: 600
  },
  message: {
    fontSize: "13px",
    color: "#4d6989"
  },
  runtimeCard: {
    marginTop: "16px",
    padding: "18px",
    borderRadius: "18px",
    background: "linear-gradient(180deg, #0f6cbd 0%, #16689c 100%)",
    color: "#ffffff",
    display: "grid",
    gap: "10px"
  },
  runtimeRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: "12px",
    fontSize: "13px"
  },
  runtimeWarning: {
    margin: "12px 0 0",
    padding: "10px 12px",
    borderRadius: "12px",
    background: "#fff4e5",
    color: "#9a3412",
    fontSize: "12px",
    lineHeight: 1.6
  },
  profileList: {
    marginTop: "16px",
    display: "grid",
    gap: "12px"
  },
  profileCard: {
    borderRadius: "16px",
    border: "1px solid #d7e1ee",
    padding: "14px",
    background: "#ffffff"
  },
  profileCardActive: {
    border: "1px solid #0f6cbd",
    boxShadow: "0 0 0 3px rgba(15, 108, 189, 0.12)"
  },
  profileButton: {
    width: "100%",
    border: 0,
    background: "transparent",
    padding: 0,
    cursor: "pointer",
    display: "flex",
    justifyContent: "space-between",
    gap: "12px",
    textAlign: "left"
  },
  profileName: {
    fontSize: "15px",
    fontWeight: 700
  },
  profileMeta: {
    fontSize: "12px",
    color: "#4d6989",
    textTransform: "uppercase"
  },
  profileActions: {
    marginTop: "12px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "12px",
    flexWrap: "wrap"
  },
  inlineActions: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px"
  },
  badge: {
    display: "inline-flex",
    alignItems: "center",
    borderRadius: "999px",
    padding: "6px 10px",
    background: "#e8f1fb",
    color: "#0d5da4",
    fontSize: "12px",
    fontWeight: 700
  },
  empty: {
    margin: "16px 0 0",
    fontSize: "14px",
    color: "#4d6989"
  },
  subscriptionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "12px",
    flexWrap: "wrap"
  },
  subscriptionUrl: {
    marginTop: "6px",
    fontSize: "12px",
    color: "#4d6989",
    wordBreak: "break-all"
  },
  subscriptionMeta: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    flexWrap: "wrap"
  },
  subscriptionError: {
    margin: "10px 0 0",
    fontSize: "12px",
    color: "#b54708"
  },
  stats: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
    gap: "12px",
    marginTop: "16px"
  },
  statCard: {
    padding: "16px",
    borderRadius: "16px",
    background: "#f7fbff",
    border: "1px solid #d8e6f6"
  },
  statLabel: {
    display: "block",
    fontSize: "12px",
    color: "#4d6989"
  },
  statValue: {
    display: "block",
    marginTop: "6px",
    fontSize: "24px"
  },
  detailGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: "16px",
    marginTop: "16px"
  },
  detailCard: {
    padding: "16px",
    borderRadius: "16px",
    background: "#fcfdff",
    border: "1px solid #e4ebf3"
  },
  detailTitle: {
    margin: 0,
    fontSize: "16px"
  },
  detailList: {
    margin: "12px 0 0",
    padding: 0,
    listStyle: "none",
    display: "grid",
    gap: "10px"
  },
  detailItem: {
    display: "grid",
    gap: "4px",
    fontSize: "13px"
  }
};
