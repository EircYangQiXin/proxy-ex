export type BrowserProxyMode = "direct" | "fixed" | "pac";
export type BrowserProxyKind = "chrome" | "firefox" | "unknown";

export interface BrowserProxyConfig {
  mode: BrowserProxyMode;
  host?: string;
  port?: number;
  pacScript?: string;
}

export interface SitePolicyInput {
  host: string;
  mode: "proxy" | "direct";
}

export interface BrowserProxyAdapter {
  readonly kind: BrowserProxyKind;
  enable(config: BrowserProxyConfig): Promise<void>;
  disable(): Promise<void>;
  setSitePolicy(policy: SitePolicyInput): Promise<void>;
  removeSitePolicy(host: string): Promise<void>;
}

interface ChromeProxySettingsApi {
  set?: (
    details: {
      value: unknown;
      scope: "regular";
    },
    callback?: () => void,
  ) => void;
}

interface FirefoxProxySettingsApi {
  set?: (details: { value: unknown }) => Promise<void>;
}

interface ExtensionGlobal {
  chrome?: {
    proxy?: {
      settings?: ChromeProxySettingsApi;
    };
  };
  browser?: {
    proxy?: {
      settings?: FirefoxProxySettingsApi;
    };
  };
}

interface BrowserProxyState {
  lastConfig: BrowserProxyConfig | null;
  sitePolicies: SitePolicyInput[];
}

const DEFAULT_SITE_POLICY_PROXY = {
  host: "127.0.0.1",
  port: 7892
} as const;

export function createBrowserProxyAdapter(): BrowserProxyAdapter {
  const kind = detectBrowserProxyKind();
  const state: BrowserProxyState = {
    lastConfig: null,
    sitePolicies: []
  };

  return {
    kind,
    async enable(config: BrowserProxyConfig): Promise<void> {
      if (config.mode === "fixed" && (!config.host || !config.port)) {
        throw new Error("Fixed proxy mode requires host and port.");
      }

      if (config.mode === "pac" && !config.pacScript) {
        throw new Error("PAC proxy mode requires pacScript.");
      }

      state.lastConfig = config;

      if (state.sitePolicies.length > 0) {
        await applySitePolicyConfig(kind, state);
        return;
      }

      if (kind === "chrome") {
        await setChromeProxyConfig(config);
        return;
      }

      if (kind === "firefox") {
        await setFirefoxProxyConfig(config);
      }
    },
    async disable(): Promise<void> {
      state.lastConfig = {
        mode: "direct"
      };

      if (state.sitePolicies.length > 0) {
        await applySitePolicyConfig(kind, state);
        return;
      }

      if (kind === "chrome") {
        await setChromeProxyConfig({ mode: "direct" });
        return;
      }

      if (kind === "firefox") {
        await setFirefoxProxyConfig({ mode: "direct" });
      }
    },
    async setSitePolicy(policy: SitePolicyInput): Promise<void> {
      state.sitePolicies = upsertSitePolicy(state.sitePolicies, policy);
      await applySitePolicyConfig(kind, state);
    },
    async removeSitePolicy(host: string): Promise<void> {
      state.sitePolicies = state.sitePolicies.filter((policy) => policy.host !== host);
      await applySitePolicyConfig(kind, state);
    }
  };
}

function detectBrowserProxyKind(): BrowserProxyKind {
  const extensionGlobal = globalThis as typeof globalThis & ExtensionGlobal;

  if (extensionGlobal.browser?.proxy?.settings) {
    return "firefox";
  }

  if (extensionGlobal.chrome?.proxy?.settings) {
    return "chrome";
  }

  return "unknown";
}

async function setChromeProxyConfig(config: BrowserProxyConfig): Promise<void> {
  const settings = getChromeProxySettings();

  await new Promise<void>((resolve, reject) => {
    settings.set?.(
      {
        value: toChromeProxyValue(config),
        scope: "regular"
      },
      () => resolve(),
    );

    if (!settings.set) {
      reject(new Error("Chrome proxy.settings API is unavailable."));
    }
  });
}

async function setFirefoxProxyConfig(config: BrowserProxyConfig): Promise<void> {
  const settings = getFirefoxProxySettings();

  if (!settings.set) {
    throw new Error("Firefox proxy.settings API is unavailable.");
  }

  await settings.set({
    value: toFirefoxProxyValue(config)
  });
}

async function applySitePolicyConfig(
  kind: BrowserProxyKind,
  state: BrowserProxyState,
): Promise<void> {
  if (state.sitePolicies.length === 0) {
    const restoreConfig =
      state.lastConfig && state.lastConfig.mode !== "pac"
        ? state.lastConfig
        : { mode: "direct" as const };

    if (kind === "chrome") {
      await setChromeProxyConfig(restoreConfig);
      return;
    }

    if (kind === "firefox") {
      await setFirefoxProxyConfig(restoreConfig);
    }
    return;
  }

  const baseConfig =
    state.lastConfig && state.lastConfig.mode !== "pac"
      ? state.lastConfig
      : {
          mode: "direct" as const
        };
  const proxyTarget =
    baseConfig.mode === "fixed"
      ? baseConfig
      : {
          mode: "fixed" as const,
          host: DEFAULT_SITE_POLICY_PROXY.host,
          port: DEFAULT_SITE_POLICY_PROXY.port
        };
  const defaultStrategy = baseConfig.mode === "fixed"
    ? `PROXY ${proxyTarget.host}:${proxyTarget.port}`
    : "DIRECT";

  const pacConfig: BrowserProxyConfig = {
    mode: "pac",
    pacScript: buildPacScript(state.sitePolicies, proxyTarget, defaultStrategy)
  };

  if (kind === "chrome") {
    await setChromeProxyConfig(pacConfig);
    return;
  }

  if (kind === "firefox") {
    await setFirefoxProxyConfig(pacConfig);
  }
}

function getChromeProxySettings(): ChromeProxySettingsApi {
  const extensionGlobal = globalThis as typeof globalThis & ExtensionGlobal;
  return extensionGlobal.chrome?.proxy?.settings ?? {};
}

function getFirefoxProxySettings(): FirefoxProxySettingsApi {
  const extensionGlobal = globalThis as typeof globalThis & ExtensionGlobal;
  return extensionGlobal.browser?.proxy?.settings ?? {};
}

function toChromeProxyValue(config: BrowserProxyConfig): unknown {
  if (config.mode === "direct") {
    return {
      mode: "direct"
    };
  }

  if (config.mode === "pac") {
    return {
      mode: "pac_script",
      pacScript: {
        data: config.pacScript
      }
    };
  }

  return {
    mode: "fixed_servers",
    rules: {
      singleProxy: {
        scheme: "http",
        host: config.host,
        port: config.port
      },
      bypassList: ["<local>"]
    }
  };
}

function toFirefoxProxyValue(config: BrowserProxyConfig): unknown {
  if (config.mode === "direct") {
    return {
      proxyType: "none"
    };
  }

  if (config.mode === "pac") {
    const encodedPac = encodeURIComponent(config.pacScript ?? "");
    return {
      proxyType: "autoConfig",
      autoConfigUrl: `data:application/x-javascript-config,${encodedPac}`
    };
  }

  return {
    proxyType: "manual",
    http: config.host,
    httpPort: config.port,
    ssl: config.host,
    sslPort: config.port,
    passthrough: "<local>"
  };
}

function upsertSitePolicy(
  policies: SitePolicyInput[],
  nextPolicy: SitePolicyInput,
): SitePolicyInput[] {
  const rest = policies.filter((policy) => policy.host !== nextPolicy.host);
  return [...rest, nextPolicy];
}

function buildPacScript(
  policies: SitePolicyInput[],
  fixedProxy: BrowserProxyConfig,
  defaultStrategy: string,
): string {
  const proxyValue = `PROXY ${fixedProxy.host}:${fixedProxy.port}`;
  const rules = policies
    .map((policy) => {
      const target = policy.mode === "proxy" ? proxyValue : "DIRECT";
      const hostMatch = escapePacString(policy.host);
      return [
        `  if (host === "${hostMatch}" || dnsDomainIs(host, ".${hostMatch}")) {`,
        `    return "${target}";`,
        "  }"
      ].join("\n");
    })
    .join("\n");

  return [
    "function FindProxyForURL(url, host) {",
    rules || "  // No site policies yet.",
    `  return "${defaultStrategy}";`,
    "}"
  ].join("\n");
}

function escapePacString(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("\"", "\\\"");
}
