import { describe, expect, it, vi } from "vitest";

import {
  createSitePolicyRule,
  handleSitePolicyMenuAction
} from "./site-policy";

describe("site policy menu actions", () => {
  it("stores host policy and applies PAC when proxy menu is clicked", async () => {
    const applySitePolicy = vi.fn().mockResolvedValue(undefined);
    const removeSitePolicy = vi.fn().mockResolvedValue(undefined);
    const saveRules = vi.fn().mockResolvedValue(undefined);

    const result = await handleSitePolicyMenuAction(
      {
        menuItemId: "proxyex.site.proxy",
        pageUrl: "https://example.com/docs?q=1"
      },
      {
        loadRules: vi.fn().mockResolvedValue([]),
        saveRules,
        proxyAdapter: {
          setSitePolicy: applySitePolicy,
          removeSitePolicy,
        }
      },
    );

    expect(result).toEqual({
      ok: true,
      host: "example.com",
      mode: "proxy"
    });
    expect(applySitePolicy).toHaveBeenCalledWith({
      host: "example.com",
      mode: "proxy"
    });
    expect(saveRules).toHaveBeenCalledWith([
      expect.objectContaining({
        pattern: "example.com",
        mode: "proxy",
        scope: "host",
        source: "context-menu"
      })
    ]);
  });

  it("removes host policy when remove menu is clicked", async () => {
    const removeSitePolicy = vi.fn().mockResolvedValue(undefined);
    const saveRules = vi.fn().mockResolvedValue(undefined);

    const result = await handleSitePolicyMenuAction(
      {
        menuItemId: "proxyex.site.remove",
        pageUrl: "https://example.com"
      },
      {
        loadRules: vi.fn().mockResolvedValue([
          {
            id: "rule-1",
            pattern: "example.com",
            mode: "proxy",
            scope: "host",
            createdAt: "2026-04-13T20:00:00.000Z",
            source: "context-menu"
          }
        ]),
        saveRules,
        proxyAdapter: {
          setSitePolicy: vi.fn().mockResolvedValue(undefined),
          removeSitePolicy,
        }
      },
    );

    expect(result).toEqual({
      ok: true,
      host: "example.com",
      mode: "removed"
    });
    expect(removeSitePolicy).toHaveBeenCalledWith("example.com");
    expect(saveRules).toHaveBeenCalledWith([]);
  });

  it("creates manual rules with manual source when requested", () => {
    const rule = createSitePolicyRule("example.com", "direct", "manual");

    expect(rule).toEqual(
      expect.objectContaining({
        pattern: "example.com",
        mode: "direct",
        scope: "host",
        source: "manual"
      }),
    );
  });
});
