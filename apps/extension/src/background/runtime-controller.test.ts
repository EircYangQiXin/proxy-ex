import { describe, expect, it, vi } from "vitest";

import type { RuntimeStatus } from "@proxy-ex/contracts";

import {
  INTERNAL_DISABLE_GLOBAL_PROXY,
  INTERNAL_ENABLE_GLOBAL_PROXY,
  INTERNAL_GET_RUNTIME_STATE,
  INTERNAL_START_MIHOMO,
  INTERNAL_STOP_MIHOMO,
  createProxyRuntimeController
} from "./runtime-controller";

describe("proxy runtime controller", () => {
  it("restores persisted fixed proxy state during bootstrap", async () => {
    const enable = vi.fn().mockResolvedValue(undefined);
    const controller = createProxyRuntimeController({
      proxyAdapter: {
        enable,
        disable: vi.fn().mockResolvedValue(undefined)
      },
      globalProxyRepository: {
        loadState: vi.fn().mockResolvedValue({
          enabled: true,
          host: "127.0.0.1",
          port: 7892
        }),
        saveState: vi.fn().mockResolvedValue(undefined)
      },
      sitePolicyRepository: {
        loadRules: vi.fn().mockResolvedValue([])
      },
      companionClient: {
        request: vi.fn()
      },
      profileRepository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [],
          activeProfileId: null
        })
      },
      subscriptionsRepository: {
        loadState: vi.fn().mockResolvedValue({
          subscriptions: []
        })
      }
    });

    await controller.restore();

    expect(enable).toHaveBeenCalledWith({
      mode: "fixed",
      host: "127.0.0.1",
      port: 7892
    });
  });

  it("returns a runtime snapshot for internal state requests", async () => {
    const runtimeStatus: RuntimeStatus = {
      companionVersion: "0.1.0-dev",
      nativeMessagingReady: true,
      profileCount: 1,
      activeProfileId: "profile-1",
      sitePolicyCount: 2,
      mihomo: {
        running: true,
        controllerReachable: true,
        mode: "rule"
      }
    };

    const controller = createProxyRuntimeController({
      proxyAdapter: {
        enable: vi.fn().mockResolvedValue(undefined),
        disable: vi.fn().mockResolvedValue(undefined)
      },
      globalProxyRepository: {
        loadState: vi.fn().mockResolvedValue({
          enabled: false,
          host: "127.0.0.1",
          port: 7892
        }),
        saveState: vi.fn().mockResolvedValue(undefined)
      },
      sitePolicyRepository: {
        loadRules: vi.fn().mockResolvedValue([
          {
            id: "rule-1",
            pattern: "example.com",
            mode: "proxy",
            scope: "host",
            createdAt: "2026-04-13T20:00:00.000Z",
            source: "context-menu"
          }
        ])
      },
      companionClient: {
        request: vi.fn().mockResolvedValue({
          id: "native-1",
          ok: true,
          data: runtimeStatus,
          error: null
        })
      },
      profileRepository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [
            {
              id: "profile-1",
              name: "Imported Profile",
              sourceType: "share-link",
              format: "v2ray-links",
              updatedAt: "2026-04-13T21:30:00.000Z",
              proxies: [],
              groups: [],
              rules: []
            }
          ],
          activeProfileId: "profile-1"
        })
      },
      subscriptionsRepository: {
        loadState: vi.fn().mockResolvedValue({
          subscriptions: [
            {
              id: "subscription-1",
              name: "Imported Feed",
              url: "https://example.com/subscription.txt",
              profileId: "profile-1",
              lastAttemptAt: "2026-04-13T21:40:00.000Z",
              lastUpdatedAt: "2026-04-13T21:40:00.000Z",
              lastError: null,
              lastErrorAt: null
            },
            {
              id: "subscription-2",
              name: "Broken Feed",
              url: "https://example.com/broken.txt",
              profileId: "profile-2",
              lastAttemptAt: "2026-04-13T21:45:00.000Z",
              lastUpdatedAt: "2026-04-13T21:41:00.000Z",
              lastError: "Subscription request failed with status 500.",
              lastErrorAt: "2026-04-13T21:45:00.000Z"
            }
          ]
        })
      }
    });

    const response = await controller.handleRequest({
      id: "req-1",
      type: INTERNAL_GET_RUNTIME_STATE,
      payload: {}
    });

    expect(response).toEqual({
      id: "req-1",
      ok: true,
      data: {
        proxyMode: "site-policy",
        globalProxyEnabled: false,
        globalProxyHost: "127.0.0.1",
        globalProxyPort: 7892,
        sitePolicyCount: 1,
        profileCount: 1,
        subscriptionCount: 2,
        subscriptionErrorCount: 1,
        latestSubscriptionError: "Broken Feed: Subscription request failed with status 500.",
        activeProfileId: "profile-1",
        activeProfileName: "Imported Profile",
        runtimeStatus,
        companionConnected: true,
        lastError: null
      },
      error: null
    });
  });

  it("enables global proxy, persists state and returns the updated snapshot", async () => {
    const enable = vi.fn().mockResolvedValue(undefined);
    const saveState = vi.fn().mockResolvedValue(undefined);

    const controller = createProxyRuntimeController({
      proxyAdapter: {
        enable,
        disable: vi.fn().mockResolvedValue(undefined)
      },
      globalProxyRepository: {
        loadState: vi.fn().mockResolvedValue({
          enabled: false,
          host: "127.0.0.1",
          port: 7892
        }),
        saveState
      },
      sitePolicyRepository: {
        loadRules: vi.fn().mockResolvedValue([])
      },
      companionClient: {
        request: vi.fn().mockResolvedValue({
          id: "native-2",
          ok: false,
          data: null,
          error: {
            code: "native_transport_unavailable",
            message: "Native messaging API is unavailable in the current context."
          }
        })
      },
      profileRepository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [],
          activeProfileId: null
        })
      },
      subscriptionsRepository: {
        loadState: vi.fn().mockResolvedValue({
          subscriptions: []
        })
      }
    });

    const response = await controller.handleRequest({
      id: "req-2",
      type: INTERNAL_ENABLE_GLOBAL_PROXY,
      payload: {
        host: "127.0.0.1",
        port: 7892
      }
    });

    expect(enable).toHaveBeenCalledWith({
      mode: "fixed",
      host: "127.0.0.1",
      port: 7892
    });
    expect(saveState).toHaveBeenCalledWith({
      enabled: true,
      host: "127.0.0.1",
      port: 7892
    });
    expect(response).toEqual({
      id: "req-2",
      ok: true,
      data: {
        proxyMode: "global",
        globalProxyEnabled: true,
        globalProxyHost: "127.0.0.1",
        globalProxyPort: 7892,
        sitePolicyCount: 0,
        profileCount: 0,
        subscriptionCount: 0,
        subscriptionErrorCount: 0,
        latestSubscriptionError: null,
        activeProfileId: null,
        activeProfileName: null,
        runtimeStatus: null,
        companionConnected: false,
        lastError: "Native messaging API is unavailable in the current context."
      },
      error: null
    });
  });

  it("starts mihomo through companion and returns a refreshed runtime snapshot", async () => {
    const companionRequest = vi
      .fn()
      .mockResolvedValueOnce({
        id: "native-start",
        ok: true,
        data: {
          accepted: true
        },
        error: null
      })
      .mockResolvedValueOnce({
        id: "native-status",
        ok: true,
        data: {
          companionVersion: "0.1.0-dev",
          nativeMessagingReady: true,
          profileCount: 1,
          activeProfileId: "profile-1",
          sitePolicyCount: 0,
          mihomo: {
            running: true,
            controllerReachable: false,
            mode: "running"
          }
        } satisfies RuntimeStatus,
        error: null
      });

    const controller = createProxyRuntimeController({
      proxyAdapter: {
        enable: vi.fn().mockResolvedValue(undefined),
        disable: vi.fn().mockResolvedValue(undefined)
      },
      globalProxyRepository: {
        loadState: vi.fn().mockResolvedValue({
          enabled: false,
          host: "127.0.0.1",
          port: 7892
        }),
        saveState: vi.fn().mockResolvedValue(undefined)
      },
      sitePolicyRepository: {
        loadRules: vi.fn().mockResolvedValue([])
      },
      companionClient: {
        request: companionRequest
      },
      profileRepository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [
            {
              id: "profile-1",
              name: "HK Feed",
              sourceType: "subscription",
              format: "v2ray-links",
              updatedAt: "2026-04-13T22:40:00.000Z",
              proxies: [],
              groups: [],
              rules: [],
              runtimeConfig: "mixed-port: 7892"
            }
          ],
          activeProfileId: "profile-1"
        })
      },
      subscriptionsRepository: {
        loadState: vi.fn().mockResolvedValue({
          subscriptions: []
        })
      }
    });

    const response = await controller.handleRequest({
      id: "req-start",
      type: INTERNAL_START_MIHOMO,
      payload: {}
    });

    expect(companionRequest).toHaveBeenCalledTimes(2);
    expect(companionRequest.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({
        type: "runtime.start",
        payload: {}
      }),
    );
    expect(companionRequest.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        type: "runtime.status",
        payload: {}
      }),
    );
    expect(response).toEqual({
      id: "req-start",
      ok: true,
      data: expect.objectContaining({
        companionConnected: true,
        activeProfileId: "profile-1",
        activeProfileName: "HK Feed",
        runtimeStatus: expect.objectContaining({
          mihomo: expect.objectContaining({
            running: true,
            mode: "running"
          })
        })
      }),
      error: null
    });
  });

  it("disables global proxy and keeps runtime requests internal-only", async () => {
    const disable = vi.fn().mockResolvedValue(undefined);
    const saveState = vi.fn().mockResolvedValue(undefined);

    const controller = createProxyRuntimeController({
      proxyAdapter: {
        enable: vi.fn().mockResolvedValue(undefined),
        disable
      },
      globalProxyRepository: {
        loadState: vi.fn().mockResolvedValue({
          enabled: true,
          host: "127.0.0.1",
          port: 7892
        }),
        saveState
      },
      sitePolicyRepository: {
        loadRules: vi.fn().mockResolvedValue([])
      },
      companionClient: {
        request: vi.fn().mockResolvedValue({
          id: "native-3",
          ok: true,
          data: {
            companionVersion: "0.1.0-dev",
            nativeMessagingReady: true,
            profileCount: 0,
            sitePolicyCount: 0,
            mihomo: {
              running: false,
              controllerReachable: false,
              mode: "direct"
            }
          },
          error: null
        })
      },
      profileRepository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [],
          activeProfileId: null
        })
      },
      subscriptionsRepository: {
        loadState: vi.fn().mockResolvedValue({
          subscriptions: []
        })
      }
    });

    const response = await controller.handleRequest({
      id: "req-3",
      type: INTERNAL_DISABLE_GLOBAL_PROXY,
      payload: {}
    });

    expect(disable).toHaveBeenCalledTimes(1);
    expect(saveState).toHaveBeenCalledWith({
      enabled: false,
      host: "127.0.0.1",
      port: 7892
    });
    expect(response?.ok).toBe(true);
    expect(response?.ok && response.data.proxyMode).toBe("direct");
    expect(
      await controller.handleRequest({
        id: "req-4",
        type: "runtime.status",
        payload: {}
      }),
    ).toBeNull();
  });

  it("returns companion start-stop errors without mutating local runtime state", async () => {
    const companionRequest = vi.fn().mockResolvedValue({
      id: "native-stop",
      ok: false,
      data: null,
      error: {
        code: "mihomo_not_running",
        message: "mihomo is not running"
      }
    });

    const controller = createProxyRuntimeController({
      proxyAdapter: {
        enable: vi.fn().mockResolvedValue(undefined),
        disable: vi.fn().mockResolvedValue(undefined)
      },
      globalProxyRepository: {
        loadState: vi.fn().mockResolvedValue({
          enabled: false,
          host: "127.0.0.1",
          port: 7892
        }),
        saveState: vi.fn().mockResolvedValue(undefined)
      },
      sitePolicyRepository: {
        loadRules: vi.fn().mockResolvedValue([])
      },
      companionClient: {
        request: companionRequest
      },
      profileRepository: {
        loadState: vi.fn().mockResolvedValue({
          profiles: [],
          activeProfileId: null
        })
      },
      subscriptionsRepository: {
        loadState: vi.fn().mockResolvedValue({
          subscriptions: []
        })
      }
    });

    const response = await controller.handleRequest({
      id: "req-stop",
      type: INTERNAL_STOP_MIHOMO,
      payload: {}
    });

    expect(companionRequest).toHaveBeenCalledTimes(1);
    expect(companionRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "runtime.stop",
        payload: {}
      }),
    );
    expect(response).toEqual({
      id: "req-stop",
      ok: false,
      data: null,
      error: {
        code: "mihomo_not_running",
        message: "mihomo is not running"
      }
    });
  });
});
