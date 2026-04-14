import { describe, expect, it, vi } from "vitest";

import {
  INTERNAL_LIST_SITE_POLICIES,
  INTERNAL_REMOVE_SITE_POLICY,
  INTERNAL_UPSERT_SITE_POLICY,
  createSitePolicyController
} from "./site-policy-controller";

describe("site policy controller", () => {
  it("lists stored site policy rules", async () => {
    const controller = createSitePolicyController({
      repository: {
        loadRules: vi.fn().mockResolvedValue([
          {
            id: "rule-1",
            pattern: "example.com",
            mode: "proxy",
            scope: "host",
            createdAt: "2026-04-13T21:40:00.000Z",
            source: "manual"
          }
        ]),
        saveRules: vi.fn().mockResolvedValue(undefined)
      },
      proxyAdapter: {
        setSitePolicy: vi.fn().mockResolvedValue(undefined),
        removeSitePolicy: vi.fn().mockResolvedValue(undefined)
      }
    });

    const response = await controller.handleRequest({
      id: "req-1",
      type: INTERNAL_LIST_SITE_POLICIES,
      payload: {}
    });

    expect(response).toEqual({
      id: "req-1",
      ok: true,
      data: [
        expect.objectContaining({
          pattern: "example.com",
          mode: "proxy"
        })
      ],
      error: null
    });
  });

  it("upserts a manual site policy, applies browser policy and persists it", async () => {
    const setSitePolicy = vi.fn().mockResolvedValue(undefined);
    const saveRules = vi.fn().mockResolvedValue(undefined);

    const controller = createSitePolicyController({
      repository: {
        loadRules: vi.fn().mockResolvedValue([]),
        saveRules
      },
      proxyAdapter: {
        setSitePolicy,
        removeSitePolicy: vi.fn().mockResolvedValue(undefined)
      }
    });

    const response = await controller.handleRequest({
      id: "req-2",
      type: INTERNAL_UPSERT_SITE_POLICY,
      payload: {
        host: "example.com",
        mode: "direct"
      }
    });

    expect(setSitePolicy).toHaveBeenCalledWith({
      host: "example.com",
      mode: "direct"
    });
    expect(saveRules).toHaveBeenCalledWith([
      expect.objectContaining({
        pattern: "example.com",
        mode: "direct",
        source: "manual"
      })
    ]);
    expect(response?.ok).toBe(true);
  });

  it("removes a site policy and persists the remaining rules", async () => {
    const removeSitePolicy = vi.fn().mockResolvedValue(undefined);
    const saveRules = vi.fn().mockResolvedValue(undefined);

    const controller = createSitePolicyController({
      repository: {
        loadRules: vi.fn().mockResolvedValue([
          {
            id: "rule-1",
            pattern: "example.com",
            mode: "proxy",
            scope: "host",
            createdAt: "2026-04-13T21:40:00.000Z",
            source: "manual"
          }
        ]),
        saveRules
      },
      proxyAdapter: {
        setSitePolicy: vi.fn().mockResolvedValue(undefined),
        removeSitePolicy
      }
    });

    const response = await controller.handleRequest({
      id: "req-3",
      type: INTERNAL_REMOVE_SITE_POLICY,
      payload: {
        host: "example.com"
      }
    });

    expect(removeSitePolicy).toHaveBeenCalledWith("example.com");
    expect(saveRules).toHaveBeenCalledWith([]);
    expect(response).toEqual({
      id: "req-3",
      ok: true,
      data: [],
      error: null
    });
  });
});
