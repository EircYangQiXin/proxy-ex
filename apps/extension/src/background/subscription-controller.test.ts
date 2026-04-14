import { describe, expect, it, vi } from "vitest";

import type { ProxyProfile } from "@proxy-ex/contracts";

import {
  INTERNAL_ADD_SUBSCRIPTION,
  INTERNAL_LIST_SUBSCRIPTIONS,
  INTERNAL_PREVIEW_SUBSCRIPTION,
  INTERNAL_REFRESH_ALL_SUBSCRIPTIONS,
  INTERNAL_REFRESH_SUBSCRIPTION,
  INTERNAL_REMOVE_SUBSCRIPTION,
  createSubscriptionController
} from "./subscription-controller";

describe("subscription controller", () => {
  it("adds a subscription, fetches remote content and creates a linked profile", async () => {
    const vmessLink = createVmessLink("HK Feed", "hk.example.com");
    const saveSubscriptions = vi.fn().mockResolvedValue(undefined);
    const saveProfiles = vi.fn().mockResolvedValue(undefined);
    const onProfilesChanged = vi.fn().mockResolvedValue(undefined);
    const parseImport = vi.fn().mockReturnValue({
      id: "profile-new",
      name: "HK Feed",
      sourceType: "subscription",
      format: "v2ray-links",
      updatedAt: "2026-04-13T22:10:00.000Z",
      proxies: [],
      groups: [],
      rules: []
    } satisfies ProxyProfile);

    const controller = createSubscriptionController({
      subscriptionsRepository: {
        loadState: vi.fn().mockResolvedValue({
          subscriptions: []
        }),
        saveState: saveSubscriptions
      },
      profilesRepository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [],
          activeProfileId: null
        }),
        saveState: saveProfiles
      },
      onProfilesChanged,
      fetchText: vi.fn().mockResolvedValue(vmessLink),
      parseImport
    });

    const response = await controller.handleRequest({
      id: "req-1",
      type: INTERNAL_ADD_SUBSCRIPTION,
      payload: {
        url: "https://example.com/subscription.txt",
        name: "HK Feed"
      }
    });

    expect(parseImport).toHaveBeenCalledWith({
      content: vmessLink,
      sourceType: "subscription",
      name: "HK Feed"
    });
    expect(saveSubscriptions).toHaveBeenCalledWith({
      subscriptions: [
        expect.objectContaining({
          name: "HK Feed",
          url: "https://example.com/subscription.txt",
          profileId: "profile-new",
          lastAttemptAt: expect.any(String),
          lastError: null,
          lastErrorAt: null
        })
      ]
    });
    expect(saveProfiles).toHaveBeenCalledWith({
      profiles: [
        expect.objectContaining({
          id: "profile-new",
          name: "HK Feed",
          rawContent: vmessLink,
          runtimeConfig: expect.any(String)
        })
      ],
      activeProfileId: "profile-new"
    });
    expect(onProfilesChanged).toHaveBeenCalledWith({
      profiles: [
        expect.objectContaining({
          id: "profile-new",
          rawContent: vmessLink,
          runtimeConfig: expect.any(String)
        })
      ],
      activeProfileId: "profile-new"
    });
    expect(response?.ok).toBe(true);
  });

  it("refreshes a subscription and preserves the linked profile id", async () => {
    const saveSubscriptions = vi.fn().mockResolvedValue(undefined);
    const saveProfiles = vi.fn().mockResolvedValue(undefined);
    const onProfilesChanged = vi.fn().mockResolvedValue(undefined);
    const parseImport = vi.fn().mockReturnValue({
      id: "temporary-profile",
      name: "HK Feed",
      sourceType: "subscription",
      format: "clash",
      updatedAt: "2026-04-13T22:11:00.000Z",
      proxies: [
        {
          id: "node-1",
          name: "HK Node",
          type: "ss",
          groupIds: []
        }
      ],
      groups: [],
      rules: []
    } satisfies ProxyProfile);

    const controller = createSubscriptionController({
      subscriptionsRepository: {
        loadState: vi.fn().mockResolvedValue({
          subscriptions: [
            {
              id: "subscription-1",
              name: "HK Feed",
              url: "https://example.com/subscription.txt",
              profileId: "profile-1",
              lastAttemptAt: "2026-04-13T22:00:00.000Z",
              lastUpdatedAt: "2026-04-13T22:00:00.000Z",
              lastError: null,
              lastErrorAt: null
            }
          ]
        }),
        saveState: saveSubscriptions
      },
      profilesRepository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [
            {
              id: "profile-1",
              name: "HK Feed",
              sourceType: "subscription",
              format: "clash",
              updatedAt: "2026-04-13T22:00:00.000Z",
              proxies: [],
              groups: [],
              rules: []
            }
          ],
          activeProfileId: "profile-1"
        }),
        saveState: saveProfiles
      },
      onProfilesChanged,
      fetchText: vi.fn().mockResolvedValue("proxies:\n  - name: HK Node"),
      parseImport
    });

    const response = await controller.handleRequest({
      id: "req-2",
      type: INTERNAL_REFRESH_SUBSCRIPTION,
      payload: {
        subscriptionId: "subscription-1"
      }
    });

    expect(saveProfiles).toHaveBeenCalledWith({
      profiles: [
        expect.objectContaining({
          id: "profile-1",
          name: "HK Feed",
          rawContent: "proxies:\n  - name: HK Node",
          runtimeConfig: expect.any(String),
          proxies: [
            expect.objectContaining({
              name: "HK Node"
            })
          ]
        })
      ],
      activeProfileId: "profile-1"
    });
    expect(onProfilesChanged).toHaveBeenCalledWith({
      profiles: [
        expect.objectContaining({
          id: "profile-1",
          rawContent: "proxies:\n  - name: HK Node",
          runtimeConfig: expect.any(String)
        })
      ],
      activeProfileId: "profile-1"
    });
    expect(saveSubscriptions).toHaveBeenCalledWith({
      subscriptions: [
        expect.objectContaining({
          id: "subscription-1",
          profileId: "profile-1",
          lastAttemptAt: expect.any(String),
          lastError: null,
          lastErrorAt: null
        })
      ]
    });
    expect(response?.ok).toBe(true);
  });

  it("refreshes all subscriptions and keeps failed entries marked with errors", async () => {
    const vmessLink = createVmessLink("JP Feed", "jp.example.com");
    const saveSubscriptions = vi.fn().mockResolvedValue(undefined);
    const saveProfiles = vi.fn().mockResolvedValue(undefined);
    const onProfilesChanged = vi.fn().mockResolvedValue(undefined);
    const parseImport = vi.fn().mockReturnValue({
      id: "temporary-profile",
      name: "JP Feed",
      sourceType: "subscription",
      format: "v2ray-links",
      updatedAt: "2026-04-13T22:12:00.000Z",
      proxies: [],
      groups: [],
      rules: []
    } satisfies ProxyProfile);

    const controller = createSubscriptionController({
      subscriptionsRepository: {
        loadState: vi.fn().mockResolvedValue({
          subscriptions: [
            {
              id: "subscription-1",
              name: "JP Feed",
              url: "https://example.com/jp.txt",
              profileId: "profile-1",
              lastAttemptAt: "2026-04-13T22:00:00.000Z",
              lastUpdatedAt: "2026-04-13T22:00:00.000Z",
              lastError: null,
              lastErrorAt: null
            },
            {
              id: "subscription-2",
              name: "US Feed",
              url: "https://example.com/us.txt",
              profileId: "profile-2",
              lastAttemptAt: "2026-04-13T22:01:00.000Z",
              lastUpdatedAt: "2026-04-13T22:01:00.000Z",
              lastError: null,
              lastErrorAt: null
            }
          ]
        }),
        saveState: saveSubscriptions
      },
      profilesRepository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [
            {
              id: "profile-1",
              name: "JP Feed",
              sourceType: "subscription",
              format: "v2ray-links",
              updatedAt: "2026-04-13T22:00:00.000Z",
              proxies: [],
              groups: [],
              rules: []
            },
            {
              id: "profile-2",
              name: "US Feed",
              sourceType: "subscription",
              format: "v2ray-links",
              updatedAt: "2026-04-13T22:01:00.000Z",
              proxies: [],
              groups: [],
              rules: []
            }
          ],
          activeProfileId: "profile-1"
        }),
        saveState: saveProfiles
      },
      onProfilesChanged,
      fetchText: vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("/jp.txt")) {
          return vmessLink;
        }

        throw new Error("Subscription request failed with status 500.");
      }),
      parseImport
    });

    const response = await controller.handleRequest({
      id: "req-2-all",
      type: INTERNAL_REFRESH_ALL_SUBSCRIPTIONS,
      payload: {}
    });

    expect(saveProfiles).toHaveBeenCalledWith({
      profiles: [
        expect.objectContaining({
          id: "profile-1",
          name: "JP Feed",
          rawContent: vmessLink,
          runtimeConfig: expect.any(String)
        }),
        expect.objectContaining({
          id: "profile-2",
          name: "US Feed"
        })
      ],
      activeProfileId: "profile-1"
    });
    expect(onProfilesChanged).toHaveBeenCalledWith({
      profiles: [
        expect.objectContaining({
          id: "profile-1",
          rawContent: vmessLink,
          runtimeConfig: expect.any(String)
        }),
        expect.objectContaining({
          id: "profile-2"
        })
      ],
      activeProfileId: "profile-1"
    });
    expect(saveSubscriptions).toHaveBeenCalledWith({
      subscriptions: [
        expect.objectContaining({
          id: "subscription-1",
          profileId: "profile-1",
          lastAttemptAt: expect.any(String),
          lastError: null,
          lastErrorAt: null
        }),
        expect.objectContaining({
          id: "subscription-2",
          profileId: "profile-2",
          lastAttemptAt: expect.any(String),
          lastError: "Subscription request failed with status 500.",
          lastErrorAt: expect.any(String)
        })
      ]
    });
    expect(response).toEqual({
      id: "req-2-all",
      ok: true,
      data: {
        subscriptions: [
          expect.objectContaining({
            id: "subscription-1",
            lastError: null
          }),
          expect.objectContaining({
            id: "subscription-2",
            lastError: "Subscription request failed with status 500."
          })
        ]
      },
      error: null
    });
  });

  it("removes a subscription and its linked profile", async () => {
    const saveSubscriptions = vi.fn().mockResolvedValue(undefined);
    const saveProfiles = vi.fn().mockResolvedValue(undefined);
    const onProfilesChanged = vi.fn().mockResolvedValue(undefined);

    const controller = createSubscriptionController({
      subscriptionsRepository: {
        loadState: vi.fn().mockResolvedValue({
          subscriptions: [
            {
              id: "subscription-1",
              name: "HK Feed",
              url: "https://example.com/subscription.txt",
              profileId: "profile-1",
              lastAttemptAt: "2026-04-13T22:00:00.000Z",
              lastUpdatedAt: "2026-04-13T22:00:00.000Z",
              lastError: null,
              lastErrorAt: null
            }
          ]
        }),
        saveState: saveSubscriptions
      },
      profilesRepository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [
            {
              id: "profile-1",
              name: "HK Feed",
              sourceType: "subscription",
              format: "clash",
              updatedAt: "2026-04-13T22:00:00.000Z",
              proxies: [],
              groups: [],
              rules: []
            }
          ],
          activeProfileId: "profile-1"
        }),
        saveState: saveProfiles
      },
      onProfilesChanged,
      fetchText: vi.fn(),
      parseImport: vi.fn()
    });

    const response = await controller.handleRequest({
      id: "req-3",
      type: INTERNAL_REMOVE_SUBSCRIPTION,
      payload: {
        subscriptionId: "subscription-1"
      }
    });

    expect(saveSubscriptions).toHaveBeenCalledWith({
      subscriptions: []
    });
    expect(saveProfiles).toHaveBeenCalledWith({
      profiles: [],
      activeProfileId: null
    });
    expect(onProfilesChanged).toHaveBeenCalledWith({
      profiles: [],
      activeProfileId: null
    });
    expect(response).toEqual({
      id: "req-3",
      ok: true,
      data: {
        subscriptions: []
      },
      error: null
    });
  });

  it("lists stored subscriptions", async () => {
    const controller = createSubscriptionController({
      subscriptionsRepository: {
        loadState: vi.fn().mockResolvedValue({
          subscriptions: [
            {
              id: "subscription-1",
              name: "HK Feed",
              url: "https://example.com/subscription.txt",
              profileId: "profile-1",
              lastAttemptAt: "2026-04-13T22:00:00.000Z",
              lastUpdatedAt: "2026-04-13T22:00:00.000Z",
              lastError: null,
              lastErrorAt: null
            }
          ]
        }),
        saveState: vi.fn().mockResolvedValue(undefined)
      },
      profilesRepository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [],
          activeProfileId: null
        }),
        saveState: vi.fn().mockResolvedValue(undefined)
      },
      onProfilesChanged: vi.fn().mockResolvedValue(undefined),
      fetchText: vi.fn(),
      parseImport: vi.fn()
    });

    const response = await controller.handleRequest({
      id: "req-4",
      type: INTERNAL_LIST_SUBSCRIPTIONS,
      payload: {}
    });

    expect(response?.ok).toBe(true);
    if (!response?.ok || !("subscriptions" in response.data)) {
      throw new Error("Expected subscriptions list response.");
    }
    expect(response.data.subscriptions).toHaveLength(1);
  });

  it("previews a remote subscription without persisting any state", async () => {
    const fetchText = vi.fn().mockResolvedValue("subscription-body");
    const saveSubscriptions = vi.fn().mockResolvedValue(undefined);
    const saveProfiles = vi.fn().mockResolvedValue(undefined);

    const controller = createSubscriptionController({
      subscriptionsRepository: {
        loadState: vi.fn().mockResolvedValue({
          subscriptions: []
        }),
        saveState: saveSubscriptions
      },
      profilesRepository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [],
          activeProfileId: null
        }),
        saveState: saveProfiles
      },
      onProfilesChanged: vi.fn().mockResolvedValue(undefined),
      fetchText,
      parseImport: vi.fn()
    });

    const response = await controller.handleRequest({
      id: "req-preview",
      type: INTERNAL_PREVIEW_SUBSCRIPTION,
      payload: {
        url: "https://example.com/subscription.txt"
      }
    });

    expect(fetchText).toHaveBeenCalledWith("https://example.com/subscription.txt");
    expect(saveSubscriptions).not.toHaveBeenCalled();
    expect(saveProfiles).not.toHaveBeenCalled();
    expect(response).toEqual({
      id: "req-preview",
      ok: true,
      data: {
        url: "https://example.com/subscription.txt",
        content: "subscription-body",
        fetchedAt: expect.any(String)
      },
      error: null
    });
  });
});

function createVmessLink(name: string, host: string): string {
  return `vmess://${btoa(
    JSON.stringify({
      v: "2",
      ps: name,
      add: host,
      port: "443",
      id: "11111111-1111-1111-1111-111111111111",
      aid: "0",
      scy: "auto",
      net: "ws",
      type: "none",
      host,
      path: "/ws",
      tls: "tls",
      sni: host
    }),
  )}`;
}
