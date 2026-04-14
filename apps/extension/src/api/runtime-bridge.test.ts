import { afterEach, describe, expect, it, vi } from "vitest";

import type { RuntimeStatus } from "@proxy-ex/contracts";

import {
  createExtensionRuntimeBridge,
  createRuntimeStatusRequest,
  createPingRequest
} from "./runtime-bridge";

describe("runtime bridge", () => {
  afterEach(() => {
    delete (globalThis as typeof globalThis & { browser?: unknown }).browser;
    delete (globalThis as typeof globalThis & { chrome?: unknown }).chrome;
  });

  it("sends runtime.status to extension background and returns status data", async () => {
    const runtimeStatus: RuntimeStatus = {
      companionVersion: "0.1.0-dev",
      nativeMessagingReady: true,
      profileCount: 2,
      activeProfileId: "profile-1",
      sitePolicyCount: 3,
      mihomo: {
        running: true,
        controllerReachable: true,
        mode: "rule"
      }
    };

    const bridge = createExtensionRuntimeBridge({
      sendMessage: vi.fn().mockResolvedValue({
        id: "req-1",
        ok: true,
        data: runtimeStatus,
        error: null
      })
    });

    const response = await bridge.request(createRuntimeStatusRequest());

    expect(response.ok).toBe(true);
    expect(response.ok && response.data).toEqual(runtimeStatus);
  });

  it("returns a typed error when extension runtime messaging is unavailable", async () => {
    const bridge = createExtensionRuntimeBridge();

    const response = await bridge.request(createPingRequest());

    expect(response).toEqual({
      id: expect.any(String),
      ok: false,
      data: null,
      error: {
        code: "runtime_bridge_unavailable",
        message: "Extension runtime messaging API is unavailable."
      }
    });
  });

  it("preserves browser.runtime.sendMessage invocation context", async () => {
    const runtimeStatus: RuntimeStatus = {
      companionVersion: "0.1.0-dev",
      nativeMessagingReady: true,
      profileCount: 1,
      activeProfileId: "profile-1",
      sitePolicyCount: 0,
      mihomo: {
        running: false,
        controllerReachable: false,
        mode: "rule"
      }
    };

    const browserRuntime = {
      async sendMessage(this: unknown, request: unknown): Promise<unknown> {
        if (this !== browserRuntime) {
          throw new TypeError("Invalid invocation");
        }

        return {
          id: (request as { id: string }).id,
          ok: true,
          data: runtimeStatus,
          error: null
        };
      }
    };

    (globalThis as typeof globalThis & {
      browser?: {
        runtime?: typeof browserRuntime;
      };
    }).browser = {
      runtime: browserRuntime
    };

    const bridge = createExtensionRuntimeBridge();
    const response = await bridge.request(createRuntimeStatusRequest());

    expect(response.ok).toBe(true);
    expect(response.ok && response.data).toEqual(runtimeStatus);
  });
});
