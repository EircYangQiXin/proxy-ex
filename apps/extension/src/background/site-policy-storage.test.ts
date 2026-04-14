import { describe, expect, it, vi } from "vitest";

import {
  SITE_POLICY_STORAGE_KEY,
  createSitePolicyStorageRepository
} from "./site-policy-storage";

describe("site policy storage repository", () => {
  it("loads saved site policy rules from storage", async () => {
    const repository = createSitePolicyStorageRepository({
      get: vi.fn().mockResolvedValue({
        [SITE_POLICY_STORAGE_KEY]: [
          {
            id: "rule-1",
            pattern: "example.com",
            mode: "proxy",
            scope: "host",
            createdAt: "2026-04-13T20:00:00.000Z",
            source: "context-menu"
          }
        ]
      }),
      set: vi.fn().mockResolvedValue(undefined)
    });

    const rules = await repository.loadRules();

    expect(rules).toEqual([
      expect.objectContaining({
        pattern: "example.com",
        mode: "proxy"
      })
    ]);
  });

  it("saves site policy rules under the fixed storage key", async () => {
    const set = vi.fn().mockResolvedValue(undefined);
    const repository = createSitePolicyStorageRepository({
      get: vi.fn().mockResolvedValue({}),
      set
    });

    await repository.saveRules([
      {
        id: "rule-1",
        pattern: "example.com",
        mode: "direct",
        scope: "host",
        createdAt: "2026-04-13T20:00:00.000Z",
        source: "context-menu"
      }
    ]);

    expect(set).toHaveBeenCalledWith({
      [SITE_POLICY_STORAGE_KEY]: [
        expect.objectContaining({
          pattern: "example.com",
          mode: "direct"
        })
      ]
    });
  });
});
