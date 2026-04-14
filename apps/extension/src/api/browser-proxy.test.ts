import { afterEach, describe, expect, it, vi } from "vitest";

import { createBrowserProxyAdapter } from "./browser-proxy";

describe("browser proxy adapter", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, "chrome");
    Reflect.deleteProperty(globalThis, "browser");
  });

  it("applies fixed proxy settings through chrome.proxy.settings.set", async () => {
    const set = vi.fn((_details, callback?: () => void) => callback?.());
    const clear = vi.fn((_details, callback?: () => void) => callback?.());

    Object.assign(globalThis, {
      chrome: {
        proxy: {
          settings: {
            set,
            clear
          }
        }
      }
    });

    const adapter = createBrowserProxyAdapter();
    await adapter.enable({
      mode: "fixed",
      host: "127.0.0.1",
      port: 7892
    });

    expect(adapter.kind).toBe("chrome");
    expect(set).toHaveBeenCalledWith(
      {
        value: {
          mode: "fixed_servers",
          rules: {
            singleProxy: {
              scheme: "http",
              host: "127.0.0.1",
              port: 7892
            },
            bypassList: ["<local>"]
          }
        },
        scope: "regular"
      },
      expect.any(Function),
    );
  });

  it("applies manual proxy settings through firefox proxy.settings.set", async () => {
    const set = vi.fn().mockResolvedValue(undefined);
    const clear = vi.fn().mockResolvedValue(undefined);

    Object.assign(globalThis, {
      browser: {
        proxy: {
          settings: {
            set,
            clear
          }
        }
      }
    });

    const adapter = createBrowserProxyAdapter();
    await adapter.enable({
      mode: "fixed",
      host: "127.0.0.1",
      port: 7892
    });
    await adapter.disable();

    expect(adapter.kind).toBe("firefox");
    expect(set).toHaveBeenNthCalledWith(1, {
      value: {
        proxyType: "manual",
        http: "127.0.0.1",
        httpPort: 7892,
        ssl: "127.0.0.1",
        sslPort: 7892,
        passthrough: "<local>"
      }
    });
    expect(set).toHaveBeenNthCalledWith(2, {
      value: {
        proxyType: "none"
      }
    });
    expect(clear).not.toHaveBeenCalled();
  });

  it("builds PAC settings for chrome site policy and falls back to direct", async () => {
    const set = vi.fn((_details, callback?: () => void) => callback?.());

    Object.assign(globalThis, {
      chrome: {
        proxy: {
          settings: {
            set
          }
        }
      }
    });

    const adapter = createBrowserProxyAdapter();
    await adapter.setSitePolicy({
      host: "example.com",
      mode: "proxy"
    });

    expect(set).toHaveBeenCalledWith(
      {
        value: {
          mode: "pac_script",
          pacScript: {
            data: expect.stringContaining('host === "example.com" || dnsDomainIs(host, ".example.com")')
          }
        },
        scope: "regular"
      },
      expect.any(Function),
    );

    const pacScript = set.mock.calls[0]?.[0]?.value?.pacScript?.data as string;
    expect(pacScript).toContain('return "PROXY 127.0.0.1:7892";');
    expect(pacScript).toContain('return "DIRECT";');
    expect(pacScript).toContain('host === "example.com" || dnsDomainIs(host, ".example.com")');
  });

  it("preserves global fixed proxy as PAC fallback and restores it after removing site rules", async () => {
    const set = vi.fn((_details, callback?: () => void) => callback?.());

    Object.assign(globalThis, {
      chrome: {
        proxy: {
          settings: {
            set
          }
        }
      }
    });

    const adapter = createBrowserProxyAdapter();
    await adapter.enable({
      mode: "fixed",
      host: "127.0.0.1",
      port: 7892
    });
    await adapter.setSitePolicy({
      host: "example.com",
      mode: "direct"
    });
    await adapter.removeSitePolicy("example.com");

    const pacScript = set.mock.calls[1]?.[0]?.value?.pacScript?.data as string;
    expect(pacScript).toContain('return "PROXY 127.0.0.1:7892";');
    expect(pacScript).toContain('return "DIRECT";');
    expect(set.mock.calls[2]?.[0]).toEqual({
      value: {
        mode: "fixed_servers",
        rules: {
          singleProxy: {
            scheme: "http",
            host: "127.0.0.1",
            port: 7892
          },
          bypassList: ["<local>"]
        }
      },
      scope: "regular"
    });
  });

  it("rebuilds PAC settings when enabling global proxy after site rules already exist", async () => {
    const set = vi.fn((_details, callback?: () => void) => callback?.());

    Object.assign(globalThis, {
      chrome: {
        proxy: {
          settings: {
            set
          }
        }
      }
    });

    const adapter = createBrowserProxyAdapter();
    await adapter.setSitePolicy({
      host: "example.com",
      mode: "proxy"
    });
    await adapter.enable({
      mode: "fixed",
      host: "127.0.0.1",
      port: 7892
    });

    expect(set.mock.calls[1]?.[0]?.value?.mode).toBe("pac_script");
    expect(set.mock.calls[1]?.[0]?.value?.pacScript?.data).toContain('return "PROXY 127.0.0.1:7892";');
    expect(set.mock.calls[1]?.[0]?.value?.pacScript?.data).toContain('host === "example.com" || dnsDomainIs(host, ".example.com")');
  });

  it("keeps PAC site rules active when disabling global proxy", async () => {
    const set = vi.fn((_details, callback?: () => void) => callback?.());

    Object.assign(globalThis, {
      chrome: {
        proxy: {
          settings: {
            set
          }
        }
      }
    });

    const adapter = createBrowserProxyAdapter();
    await adapter.enable({
      mode: "fixed",
      host: "127.0.0.1",
      port: 7892
    });
    await adapter.setSitePolicy({
      host: "example.com",
      mode: "proxy"
    });
    await adapter.disable();

    expect(set.mock.calls[2]?.[0]?.value?.mode).toBe("pac_script");
    expect(set.mock.calls[2]?.[0]?.value?.pacScript?.data).toContain('return "PROXY 127.0.0.1:7892";');
    expect(set.mock.calls[2]?.[0]?.value?.pacScript?.data).toContain('return "DIRECT";');
  });
});
