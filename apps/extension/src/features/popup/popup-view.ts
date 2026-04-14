import type { SitePolicyRule } from "@proxy-ex/contracts";

export function findSiteRuleForHost(
  rules: SitePolicyRule[],
  host: string | null,
): SitePolicyRule | null {
  if (!host) {
    return null;
  }

  return rules.find((rule) => rule.pattern === host) ?? null;
}

export function toPopupSiteStatusLabel(
  mode: "proxy" | "direct" | null,
  globalProxyEnabled: boolean,
): string {
  if (mode === "proxy") {
    return "本站代理";
  }

  if (mode === "direct") {
    return "本站直连";
  }

  return globalProxyEnabled ? "跟随全局代理" : "默认直连";
}
