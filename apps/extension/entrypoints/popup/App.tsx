import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import type { SitePolicyRule } from "@proxy-ex/contracts";

import { getActiveTabHost } from "../../src/api/active-tab";
import {
  disableGlobalProxy,
  enableGlobalProxy,
  requestExtensionRuntimeState
} from "../../src/api/runtime-bridge";
import {
  removeSitePolicy,
  requestSitePolicies,
  upsertSitePolicy
} from "../../src/api/site-policy-bridge";
import { openExtensionOptionsPage } from "../../src/background/options-page";
import {
  DEFAULT_GLOBAL_PROXY_HOST,
  DEFAULT_GLOBAL_PROXY_PORT
} from "../../src/background/global-proxy-storage";
import {
  findSiteRuleForHost,
  toPopupSiteStatusLabel
} from "../../src/features/popup/popup-view";
import { createInitialRuntimeState } from "../../src/store/runtime";
import type { RuntimeSnapshot } from "../../src/types/runtime";

type PopupRuntimeApi = {
  lastError?: {
    message?: string;
  } | null;
  openOptionsPage?: ((callback: () => void) => void) | (() => Promise<void> | void);
};

const extensionGlobal = globalThis as typeof globalThis & {
  browser?: {
    runtime?: PopupRuntimeApi;
  };
  chrome?: {
    runtime?: PopupRuntimeApi;
  };
};

function resolveRuntimeApi(): PopupRuntimeApi | undefined {
  return extensionGlobal.browser?.runtime ?? extensionGlobal.chrome?.runtime;
}

export function App() {
  const [runtime, setRuntime] = useState<RuntimeSnapshot>(() => createInitialRuntimeState());
  const [activeTabHost, setActiveTabHost] = useState<string | null>(null);
  const [siteRules, setSiteRules] = useState<SitePolicyRule[]>([]);
  const [message, setMessage] = useState("正在同步状态");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void syncAll();
  }, []);

  const extensionRuntime = runtime.extensionRuntime;
  const activeSiteRule = useMemo(
    () => findSiteRuleForHost(siteRules, activeTabHost),
    [activeTabHost, siteRules],
  );
  const currentSiteStatus = toPopupSiteStatusLabel(
    activeSiteRule?.mode ?? null,
    extensionRuntime?.globalProxyEnabled ?? false,
  );
  const activeProfileLabel =
    extensionRuntime?.activeProfileName ??
    extensionRuntime?.activeProfileId ??
    "未激活";
  const proxyTarget = `${
    extensionRuntime?.globalProxyHost ?? DEFAULT_GLOBAL_PROXY_HOST
  }:${extensionRuntime?.globalProxyPort ?? DEFAULT_GLOBAL_PROXY_PORT}`;

  async function syncAll(): Promise<void> {
    await Promise.all([syncRuntimeState(), syncSiteState()]);
  }

  async function syncRuntimeState(): Promise<void> {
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

    const nextState = response.data;
    setRuntime((current) => ({
      ...current,
      health: nextState.companionConnected ? "ready" : "degraded",
      proxyEnabled: nextState.globalProxyEnabled,
      runtimeStatus: nextState.runtimeStatus,
      extensionRuntime: nextState,
      lastSyncAt: new Date().toISOString()
    }));
    setMessage(
      nextState.companionConnected
        ? "状态已刷新"
        : nextState.lastError ?? "Companion 未连接，当前仅控制浏览器代理。",
    );
  }

  async function syncSiteState(): Promise<void> {
    const [host, rulesResponse] = await Promise.all([
      getActiveTabHost(),
      requestSitePolicies()
    ]);

    setActiveTabHost(host);

    if (!rulesResponse.ok) {
      setMessage(rulesResponse.error.message);
      return;
    }

    setSiteRules(rulesResponse.data);
  }

  async function handleToggleProxy(): Promise<void> {
    const targetHost = extensionRuntime?.globalProxyHost ?? DEFAULT_GLOBAL_PROXY_HOST;
    const targetPort = extensionRuntime?.globalProxyPort ?? DEFAULT_GLOBAL_PROXY_PORT;

    setSubmitting(true);
    const response = extensionRuntime?.globalProxyEnabled
      ? await disableGlobalProxy()
      : await enableGlobalProxy({
          host: targetHost,
          port: targetPort
        });
    setSubmitting(false);

    if (!response.ok) {
      setMessage(response.error.message);
      return;
    }

    const nextState = response.data;
    setRuntime((current) => ({
      ...current,
      health: nextState.companionConnected ? "ready" : "degraded",
      proxyEnabled: nextState.globalProxyEnabled,
      runtimeStatus: nextState.runtimeStatus,
      extensionRuntime: nextState,
      lastSyncAt: new Date().toISOString()
    }));
    setMessage(nextState.globalProxyEnabled ? "全局代理已开启" : "全局代理已关闭");
  }

  async function handleApplySiteMode(mode: "proxy" | "direct"): Promise<void> {
    if (!activeTabHost) {
      setMessage("当前标签页不是可设置规则的网页。");
      return;
    }

    setSubmitting(true);
    const response = await upsertSitePolicy({
      host: activeTabHost,
      mode
    });
    setSubmitting(false);

    if (!response.ok) {
      setMessage(response.error.message);
      return;
    }

    setSiteRules(response.data);
    setMessage(mode === "proxy" ? "当前网站已设为代理" : "当前网站已设为直连");
    await syncRuntimeState();
  }

  async function handleRemoveSiteRule(): Promise<void> {
    if (!activeTabHost) {
      setMessage("当前标签页没有可移除的站点规则。");
      return;
    }

    setSubmitting(true);
    const response = await removeSitePolicy({
      host: activeTabHost
    });
    setSubmitting(false);

    if (!response.ok) {
      setMessage(response.error.message);
      return;
    }

    setSiteRules(response.data);
    setMessage("当前网站规则已移除");
    await syncRuntimeState();
  }

  async function handleOpenSettings(): Promise<void> {
    try {
      await openExtensionOptionsPage({
        runtime: resolveRuntimeApi()
      });
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : "打开设置页失败。");
    }
  }

  return (
    <main style={styles.page}>
      <section style={styles.panel}>
        <header style={styles.header}>
          <div>
            <p style={styles.eyebrow}>ProxyEx</p>
            <h1 style={styles.title}>快速控制</h1>
          </div>
          <button style={styles.ghostButton} type="button" onClick={() => void handleOpenSettings()}>
            设置页
          </button>
        </header>

        <section style={styles.heroCard}>
          <div style={styles.cardBody}>
            <p style={styles.cardLabel}>浏览器代理</p>
            <strong style={styles.heroValue}>{runtime.proxyEnabled ? "已开启" : "已关闭"}</strong>
            <p style={styles.cardMeta}>活动配置：{activeProfileLabel}</p>
            <p style={styles.cardMeta}>代理出口：{proxyTarget}</p>
          </div>
          <button
            style={runtime.proxyEnabled ? styles.buttonDanger : styles.buttonPrimary}
            type="button"
            disabled={submitting}
            onClick={() => void handleToggleProxy()}
          >
            {submitting ? "处理中..." : runtime.proxyEnabled ? "关闭代理" : "开启代理"}
          </button>
        </section>

        <section style={styles.siteCard}>
          <div style={styles.siteHeader}>
            <div style={styles.cardBody}>
              <p style={styles.cardLabel}>当前网站</p>
              <h2 style={styles.siteTitle}>{activeTabHost ?? "未识别网页地址"}</h2>
            </div>
            <span style={styles.badge}>{currentSiteStatus}</span>
          </div>

          <div style={styles.siteActions}>
            <button
              style={styles.buttonSecondary}
              type="button"
              disabled={submitting || !activeTabHost}
              onClick={() => void handleApplySiteMode("proxy")}
            >
              本站代理
            </button>
            <button
              style={styles.buttonSecondary}
              type="button"
              disabled={submitting || !activeTabHost}
              onClick={() => void handleApplySiteMode("direct")}
            >
              本站直连
            </button>
            <button
              style={styles.buttonSecondary}
              type="button"
              disabled={submitting || !activeSiteRule}
              onClick={() => void handleRemoveSiteRule()}
            >
              移除规则
            </button>
          </div>
        </section>

        <div style={styles.footer}>
          <button
            style={styles.buttonSecondary}
            type="button"
            disabled={submitting}
            onClick={() => void syncAll()}
          >
            刷新状态
          </button>
          <p style={styles.note}>节点、规则、订阅管理请进入完整设置页。</p>
        </div>

        <p style={styles.message}>{message}</p>
      </section>
    </main>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    margin: 0,
    minWidth: "360px",
    minHeight: "100vh",
    padding: "14px",
    background: "linear-gradient(180deg, #f6efe3 0%, #f8fbff 100%)",
    color: "#172033",
    fontFamily: "'Bahnschrift', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
  },
  panel: {
    display: "grid",
    gap: "14px",
    padding: "16px",
    borderRadius: "18px",
    background: "rgba(255, 255, 255, 0.94)",
    boxShadow: "0 12px 36px rgba(23, 32, 51, 0.12)"
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "12px"
  },
  eyebrow: {
    margin: 0,
    fontSize: "11px",
    fontWeight: 700,
    letterSpacing: "0.14em",
    textTransform: "uppercase",
    color: "#4d6989"
  },
  title: {
    margin: "6px 0 0",
    fontSize: "24px",
    lineHeight: 1.1
  },
  heroCard: {
    display: "grid",
    gap: "12px",
    padding: "16px",
    borderRadius: "18px",
    background: "linear-gradient(135deg, #0f6cbd 0%, #18739c 100%)",
    color: "#ffffff"
  },
  cardBody: {
    display: "grid",
    gap: "6px"
  },
  cardLabel: {
    margin: 0,
    fontSize: "11px",
    textTransform: "uppercase",
    letterSpacing: "0.08em",
    opacity: 0.76
  },
  heroValue: {
    fontSize: "28px",
    lineHeight: 1.1
  },
  cardMeta: {
    margin: 0,
    fontSize: "12px",
    lineHeight: 1.5,
    opacity: 0.92
  },
  siteCard: {
    display: "grid",
    gap: "12px",
    padding: "16px",
    borderRadius: "18px",
    background: "#fffaf2",
    border: "1px solid #eadfca"
  },
  siteHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "12px"
  },
  siteTitle: {
    margin: 0,
    fontSize: "18px",
    lineHeight: 1.25,
    wordBreak: "break-all"
  },
  siteActions: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: "8px"
  },
  footer: {
    display: "grid",
    gap: "10px"
  },
  note: {
    margin: 0,
    fontSize: "12px",
    lineHeight: 1.6,
    color: "#4d6989"
  },
  message: {
    margin: 0,
    fontSize: "12px",
    lineHeight: 1.6,
    color: "#4d6989"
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
  buttonPrimary: {
    border: 0,
    borderRadius: "999px",
    padding: "10px 14px",
    background: "#ffffff",
    color: "#0d5da4",
    cursor: "pointer",
    fontSize: "13px",
    fontWeight: 700
  },
  buttonDanger: {
    border: 0,
    borderRadius: "999px",
    padding: "10px 14px",
    background: "#d04d3f",
    color: "#ffffff",
    cursor: "pointer",
    fontSize: "13px",
    fontWeight: 700
  },
  buttonSecondary: {
    border: "1px solid #c8d6e5",
    borderRadius: "999px",
    padding: "10px 12px",
    background: "#ffffff",
    color: "#172033",
    cursor: "pointer",
    fontSize: "12px",
    fontWeight: 700
  },
  ghostButton: {
    border: "1px solid #d7e1ee",
    borderRadius: "999px",
    padding: "8px 12px",
    background: "#ffffff",
    color: "#172033",
    cursor: "pointer",
    fontSize: "12px",
    fontWeight: 700
  }
};
