import { afterEach, describe, expect, it } from "vitest";

import {
  DEFAULT_NATIVE_HOST_NAME,
  createCompanionClient,
  createNativeRequest
} from "./companion";

describe("companion client", () => {
  afterEach(() => {
    delete (globalThis as typeof globalThis & { browser?: unknown }).browser;
    delete (globalThis as typeof globalThis & { chrome?: unknown }).chrome;
  });

  it("preserves browser.runtime.sendNativeMessage invocation context", async () => {
    const nativeResponse = {
      id: "req-1",
      ok: true,
      data: {
        pong: true
      },
      error: null
    };
    const browserRuntime = {
      async sendNativeMessage(this: unknown, hostName: string, message: unknown): Promise<unknown> {
        if (this !== browserRuntime) {
          throw new TypeError("Invalid invocation");
        }

        expect(hostName).toBe(DEFAULT_NATIVE_HOST_NAME);
        expect(message).toEqual(
          expect.objectContaining({
            type: "ping",
            payload: {}
          }),
        );

        return nativeResponse;
      }
    };

    (globalThis as typeof globalThis & {
      browser?: {
        runtime?: typeof browserRuntime;
      };
    }).browser = {
      runtime: browserRuntime
    };

    const client = createCompanionClient();
    const response = await client.request(createNativeRequest("ping", {}));

    expect(response).toEqual(nativeResponse);
  });
});
