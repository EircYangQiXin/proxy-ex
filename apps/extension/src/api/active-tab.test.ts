import { afterEach, describe, expect, it, vi } from "vitest";

import { getActiveTabHost } from "./active-tab";

describe("active tab helper", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, "browser");
    Reflect.deleteProperty(globalThis, "chrome");
  });

  it("reads the active tab host from browser.tabs.query", async () => {
    Object.assign(globalThis, {
      browser: {
        tabs: {
          query: vi.fn().mockResolvedValue([
            {
              url: "https://example.com/docs"
            }
          ])
        }
      }
    });

    await expect(getActiveTabHost()).resolves.toBe("example.com");
  });

  it("reads the active tab host from chrome.tabs.query callback api", async () => {
    Object.assign(globalThis, {
      chrome: {
        tabs: {
          query: vi.fn((_queryInfo, callback: (tabs: Array<{ url?: string }>) => void) => {
            callback([
              {
                url: "https://sub.example.com/path"
              }
            ]);
          })
        }
      }
    });

    await expect(getActiveTabHost()).resolves.toBe("sub.example.com");
  });

  it("returns null for unsupported or missing active tab urls", async () => {
    Object.assign(globalThis, {
      browser: {
        tabs: {
          query: vi.fn().mockResolvedValue([
            {
              url: "chrome://extensions"
            }
          ])
        }
      }
    });

    await expect(getActiveTabHost()).resolves.toBeNull();
  });
});
