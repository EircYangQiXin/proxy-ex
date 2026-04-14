import { describe, expect, it, vi } from "vitest";

import type { ProxyProfile } from "@proxy-ex/contracts";

import {
  INTERNAL_ACTIVATE_PROFILE,
  INTERNAL_IMPORT_PROFILE,
  INTERNAL_LIST_PROFILES,
  createProfileController
} from "./profile-controller";

describe("profile controller", () => {
  it("imports a profile, stores raw content, makes it active and triggers companion sync", async () => {
    const parseImport = vi.fn().mockReturnValue({
      id: "profile-1",
      name: "Clash Sample",
      sourceType: "file",
      format: "clash",
      updatedAt: "2026-04-13T21:30:00.000Z",
      proxies: [],
      groups: [],
      rules: []
    } satisfies ProxyProfile);
    const saveState = vi.fn().mockResolvedValue(undefined);
    const onProfilesChanged = vi.fn().mockResolvedValue(undefined);

    const controller = createProfileController({
      parseImport,
      onProfilesChanged,
      repository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [],
          activeProfileId: null
        }),
        saveState
      }
    });

    const response = await controller.handleRequest({
      id: "req-1",
      type: INTERNAL_IMPORT_PROFILE,
      payload: {
        content: "proxies:\n  - name: HK",
        sourceType: "file",
        name: "Clash Sample"
      }
    });

    expect(parseImport).toHaveBeenCalledWith({
      content: "proxies:\n  - name: HK",
      sourceType: "file",
      name: "Clash Sample"
    });
    expect(saveState).toHaveBeenCalledWith({
      profiles: [
        expect.objectContaining({
          id: "profile-1",
          name: "Clash Sample",
          rawContent: "proxies:\n  - name: HK",
          runtimeConfig: expect.any(String)
        })
      ],
      activeProfileId: "profile-1"
    });
    expect(onProfilesChanged).toHaveBeenCalledWith({
      profiles: [
        expect.objectContaining({
          id: "profile-1",
          rawContent: "proxies:\n  - name: HK",
          runtimeConfig: expect.any(String)
        })
      ],
      activeProfileId: "profile-1"
    });
    expect(response).toEqual({
      id: "req-1",
      ok: true,
      data: {
        profiles: [
          expect.objectContaining({
            id: "profile-1"
          })
        ],
        activeProfileId: "profile-1"
      },
      error: null
    });
  });

  it("lists stored profiles", async () => {
    const controller = createProfileController({
      parseImport: vi.fn(),
      repository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [
            {
              id: "profile-1",
              name: "Imported",
              sourceType: "share-link",
              format: "v2ray-links",
              updatedAt: "2026-04-13T21:30:00.000Z",
              proxies: [],
              groups: [],
              rules: []
            }
          ],
          activeProfileId: "profile-1"
        }),
        saveState: vi.fn().mockResolvedValue(undefined)
      }
    });

    const response = await controller.handleRequest({
      id: "req-2",
      type: INTERNAL_LIST_PROFILES,
      payload: {}
    });

    expect(response?.ok).toBe(true);
    expect(response?.ok && response.data.activeProfileId).toBe("profile-1");
    expect(response?.ok && response.data.profiles).toHaveLength(1);
  });

  it("activates a specific profile and rejects unknown ids", async () => {
    const saveState = vi.fn().mockResolvedValue(undefined);
    const onProfilesChanged = vi.fn().mockResolvedValue(undefined);

    const controller = createProfileController({
      parseImport: vi.fn(),
      onProfilesChanged,
      repository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [
            {
              id: "profile-1",
              name: "Imported",
              sourceType: "share-link",
              format: "v2ray-links",
              updatedAt: "2026-04-13T21:30:00.000Z",
              proxies: [],
              groups: [],
              rules: []
            }
          ],
          activeProfileId: null
        }),
        saveState
      }
    });

    const activateResponse = await controller.handleRequest({
      id: "req-3",
      type: INTERNAL_ACTIVATE_PROFILE,
      payload: {
        profileId: "profile-1"
      }
    });

    expect(saveState).toHaveBeenCalledWith({
      profiles: [
        expect.objectContaining({
          id: "profile-1"
        })
      ],
      activeProfileId: "profile-1"
    });
    expect(onProfilesChanged).toHaveBeenCalledWith({
      profiles: [
        expect.objectContaining({
          id: "profile-1"
        })
      ],
      activeProfileId: "profile-1"
    });
    expect(activateResponse?.ok).toBe(true);

    const missingResponse = await controller.handleRequest({
      id: "req-4",
      type: INTERNAL_ACTIVATE_PROFILE,
      payload: {
        profileId: "missing"
      }
    });

    expect(missingResponse).toEqual({
      id: "req-4",
      ok: false,
      data: null,
      error: {
        code: "profile_not_found",
        message: "Profile missing was not found."
      }
    });
  });
});
