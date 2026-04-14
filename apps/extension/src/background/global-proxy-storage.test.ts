import { describe, expect, it, vi } from "vitest";

import {
  GLOBAL_PROXY_STATE_STORAGE_KEY,
  createGlobalProxyStateRepository,
  createInitialGlobalProxyState
} from "./global-proxy-storage";

describe("global proxy storage repository", () => {
  it("returns default global proxy state when storage is empty", async () => {
    const repository = createGlobalProxyStateRepository({
      get: vi.fn().mockResolvedValue({}),
      set: vi.fn().mockResolvedValue(undefined)
    });

    const state = await repository.loadState();

    expect(state).toEqual(createInitialGlobalProxyState());
  });

  it("persists global proxy state under the fixed storage key", async () => {
    const set = vi.fn().mockResolvedValue(undefined);
    const repository = createGlobalProxyStateRepository({
      get: vi.fn().mockResolvedValue({}),
      set
    });

    await repository.saveState({
      enabled: true,
      host: "127.0.0.1",
      port: 7892
    });

    expect(set).toHaveBeenCalledWith({
      [GLOBAL_PROXY_STATE_STORAGE_KEY]: {
        enabled: true,
        host: "127.0.0.1",
        port: 7892
      }
    });
  });
});
