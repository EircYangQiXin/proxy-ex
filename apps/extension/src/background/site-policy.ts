import type { SitePolicyRule } from "@proxy-ex/contracts";

import type { SitePolicyInput, BrowserProxyAdapter } from "../api/browser-proxy";

export const SITE_POLICY_MENU_PROXY = "proxyex.site.proxy";
export const SITE_POLICY_MENU_DIRECT = "proxyex.site.direct";
export const SITE_POLICY_MENU_REMOVE = "proxyex.site.remove";

export interface SitePolicyMenuInfo {
  menuItemId: string;
  pageUrl?: string;
  frameUrl?: string;
  linkUrl?: string;
}

export interface SitePolicyActionDeps {
  loadRules(): Promise<SitePolicyRule[]>;
  saveRules(rules: SitePolicyRule[]): Promise<void>;
  proxyAdapter: Pick<BrowserProxyAdapter, "setSitePolicy" | "removeSitePolicy">;
}

export interface SitePolicyActionResult {
  ok: boolean;
  host?: string;
  mode?: "proxy" | "direct" | "removed";
  error?: string;
}

export async function handleSitePolicyMenuAction(
  info: SitePolicyMenuInfo,
  deps: SitePolicyActionDeps,
): Promise<SitePolicyActionResult> {
  const host = resolveTargetHost(info);
  if (!host) {
    return {
      ok: false,
      error: "Unable to resolve host from context menu target."
    };
  }

  const currentRules = await deps.loadRules();

  if (info.menuItemId === SITE_POLICY_MENU_REMOVE) {
    const nextRules = currentRules.filter((rule) => rule.pattern !== host);
    await deps.proxyAdapter.removeSitePolicy(host);
    await deps.saveRules(nextRules);
    return {
      ok: true,
      host,
      mode: "removed"
    };
  }

  const mode = toPolicyMode(info.menuItemId);
  if (!mode) {
    return {
      ok: false,
      error: `Unsupported menu item id: ${info.menuItemId}`
    };
  }

  const nextRule = createSitePolicyRule(host, mode);
  const nextRules = upsertSitePolicyRule(currentRules, nextRule);
  const policyInput: SitePolicyInput = {
    host,
    mode
  };

  await deps.proxyAdapter.setSitePolicy(policyInput);
  await deps.saveRules(nextRules);

  return {
    ok: true,
    host,
    mode
  };
}

export function resolveTargetHost(info: SitePolicyMenuInfo): string | null {
  const rawUrl = info.pageUrl ?? info.frameUrl ?? info.linkUrl;
  if (!rawUrl) {
    return null;
  }

  try {
    const url = new URL(rawUrl);
    return url.hostname || null;
  } catch {
    return null;
  }
}

export function createSitePolicyRule(
  host: string,
  mode: "proxy" | "direct",
  source: "context-menu" | "manual" = "context-menu",
): SitePolicyRule {
  return {
    id: `site_${host}_${mode}`,
    pattern: host,
    mode,
    scope: "host",
    createdAt: new Date().toISOString(),
    source
  };
}

function toPolicyMode(menuItemId: string): "proxy" | "direct" | null {
  if (menuItemId === SITE_POLICY_MENU_PROXY) {
    return "proxy";
  }

  if (menuItemId === SITE_POLICY_MENU_DIRECT) {
    return "direct";
  }

  return null;
}

function upsertSitePolicyRule(
  currentRules: SitePolicyRule[],
  nextRule: SitePolicyRule,
): SitePolicyRule[] {
  const rest = currentRules.filter((rule) => rule.pattern !== nextRule.pattern);
  return [...rest, nextRule];
}
