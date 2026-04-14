import { describe, expect, it, vi } from "vitest";

import type { ProxyProfile } from "@proxy-ex/contracts";

import {
  PROFILES_STORAGE_KEY,
  createProfilesRepository,
  createProfilesState
} from "./profile-storage";

describe("profiles repository", () => {
  it("returns an empty state when storage does not have profiles yet", async () => {
    const repository = createProfilesRepository({
      get: vi.fn().mockResolvedValue({}),
      set: vi.fn().mockResolvedValue(undefined)
    });

    const state = await repository.loadState();

    expect(state).toEqual(createProfilesState());
  });

  it("persists profiles and active profile id under the fixed storage key", async () => {
    const set = vi.fn().mockResolvedValue(undefined);
    const repository = createProfilesRepository({
      get: vi.fn().mockResolvedValue({}),
      set
    });

    const profiles: ProxyProfile[] = [
      {
        id: "profile-1",
        name: "Clash Sample",
        sourceType: "file",
        format: "clash",
        updatedAt: "2026-04-13T21:20:00.000Z",
        proxies: [],
        groups: [],
        rules: []
      }
    ];

    await repository.saveState({
      profiles,
      activeProfileId: "profile-1"
    });

    expect(set).toHaveBeenCalledWith({
      [PROFILES_STORAGE_KEY]: {
        profiles,
        activeProfileId: "profile-1"
      }
    });
  });
});
