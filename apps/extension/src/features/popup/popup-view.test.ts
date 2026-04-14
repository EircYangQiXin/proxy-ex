import type { SitePolicyRule } from "@proxy-ex/contracts";
import { describe, expect, it } from "vitest";

import { findSiteRuleForHost, toPopupSiteStatusLabel } from "./popup-view";

describe("popup view helpers", () => {
  it("returns the matching site rule for the active host", () => {
    const rules: SitePolicyRule[] = [
      {
        id: "rule-1",
        pattern: "example.com",
        mode: "proxy",
        scope: "host",
        createdAt: "2026-04-14T00:00:00.000Z",
        source: "manual"
      },
      {
        id: "rule-2",
        pattern: "openai.com",
        mode: "direct",
        scope: "host",
        createdAt: "2026-04-14T00:00:00.000Z",
        source: "manual"
      }
    ];

    expect(findSiteRuleForHost(rules, "openai.com")).toEqual(rules[1]);
    expect(findSiteRuleForHost(rules, "github.com")).toBeNull();
    expect(findSiteRuleForHost(rules, null)).toBeNull();
  });

  it("prefers explicit site policy labels over global proxy state", () => {
    expect(toPopupSiteStatusLabel("proxy", false)).toBe("本站代理");
    expect(toPopupSiteStatusLabel("direct", true)).toBe("本站直连");
  });

  it("falls back to global or direct labels when there is no site rule", () => {
    expect(toPopupSiteStatusLabel(null, true)).toBe("跟随全局代理");
    expect(toPopupSiteStatusLabel(null, false)).toBe("默认直连");
  });
});
