import { describe, expect, it, vi } from "vitest";

import type { ProxyProfile } from "@proxy-ex/contracts";

import {
  COMPANION_SYNC_PROFILES,
  createCompanionProfilesSynchronizer
} from "./companion-profile-sync";

describe("companion profiles synchronizer", () => {
  it("syncs an explicit profiles state to the companion host", async () => {
    const companionClient = {
      request: vi.fn().mockResolvedValue({
        id: "native-1",
        ok: true,
        data: {
          profileCount: 1,
          activeProfileId: "profile-1"
        },
        error: null
      })
    };
    const synchronizer = createCompanionProfilesSynchronizer({
      companionClient,
      profilesRepository: {
        loadState: vi.fn()
      }
    });

    const result = await synchronizer.syncState({
      profiles: [
        {
          id: "profile-1",
          name: "HK Feed",
          sourceType: "subscription",
          format: "v2ray-links",
          updatedAt: "2026-04-13T22:30:00.000Z",
          rawContent: "vmess://abc",
          runtimeConfig: "mixed-port: 7892",
          proxies: [],
          groups: [],
          rules: []
        } satisfies ProxyProfile
      ],
      activeProfileId: "profile-1"
    });

    expect(companionClient.request).toHaveBeenCalledWith(
      expect.objectContaining({
        type: COMPANION_SYNC_PROFILES,
        payload: {
          profiles: [
            expect.objectContaining({
              id: "profile-1",
              rawContent: "vmess://abc",
              runtimeConfig: "mixed-port: 7892"
            })
          ],
          activeProfileId: "profile-1"
        }
      })
    );
    expect(result).toBe(true);
  });

  it("loads stored profiles state when syncing from repository", async () => {
    const request = vi.fn().mockResolvedValue({
      id: "native-2",
      ok: true,
      data: {
        profileCount: 1,
        activeProfileId: "profile-1"
      },
      error: null
    });
    const loadState = vi.fn().mockResolvedValue({
      profiles: [
        {
          id: "profile-1",
          name: "Imported",
          sourceType: "file",
          format: "clash",
          updatedAt: "2026-04-13T22:31:00.000Z",
          rawContent: "proxies:\n  - name: HK",
          runtimeConfig: "mixed-port: 7892",
          proxies: [],
          groups: [],
          rules: []
        } satisfies ProxyProfile
      ],
      activeProfileId: "profile-1"
    });

    const synchronizer = createCompanionProfilesSynchronizer({
      companionClient: {
        request
      },
      profilesRepository: {
        loadState
      }
    });

    const result = await synchronizer.syncStoredState();

    expect(loadState).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        type: COMPANION_SYNC_PROFILES
      })
    );
    expect(result).toBe(true);
  });

  it("returns false when the companion host rejects the sync", async () => {
    const synchronizer = createCompanionProfilesSynchronizer({
      companionClient: {
        request: vi.fn().mockResolvedValue({
          id: "native-3",
          ok: false,
          data: null,
          error: {
            code: "native_transport_failed",
            message: "Native host unavailable."
          }
        })
      },
      profilesRepository: {
        loadState: vi.fn()
      }
    });

    const result = await synchronizer.syncState({
      profiles: [],
      activeProfileId: null
    });

    expect(result).toBe(false);
  });
});
