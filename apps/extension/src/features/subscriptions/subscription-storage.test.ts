import { describe, expect, it, vi } from "vitest";

import {
  SUBSCRIPTIONS_STORAGE_KEY,
  createSubscriptionsRepository,
  createSubscriptionsState
} from "./subscription-storage";

describe("subscriptions repository", () => {
  it("returns empty subscriptions state when storage is blank", async () => {
    const repository = createSubscriptionsRepository({
      get: vi.fn().mockResolvedValue({}),
      set: vi.fn().mockResolvedValue(undefined)
    });

    const state = await repository.loadState();

    expect(state).toEqual(createSubscriptionsState());
  });

  it("persists subscriptions under the fixed storage key", async () => {
    const set = vi.fn().mockResolvedValue(undefined);
    const repository = createSubscriptionsRepository({
      get: vi.fn().mockResolvedValue({}),
      set
    });

    await repository.saveState({
      subscriptions: [
        {
          id: "subscription-1",
          name: "HK Feed",
          url: "https://example.com/sub.txt",
          profileId: "profile-1",
          lastAttemptAt: "2026-04-13T22:10:00.000Z",
          lastUpdatedAt: "2026-04-13T22:10:00.000Z",
          lastError: null,
          lastErrorAt: null
        }
      ]
    });

    expect(set).toHaveBeenCalledWith({
      [SUBSCRIPTIONS_STORAGE_KEY]: {
        subscriptions: [
          expect.objectContaining({
            id: "subscription-1",
            name: "HK Feed",
            url: "https://example.com/sub.txt"
          })
        ]
      }
    });
  });
});
