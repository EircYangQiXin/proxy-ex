import { describe, expect, it, vi } from "vitest";

import {
  openExtensionOptionsPage,
  registerActionClickOpenOptions
} from "./options-page";

describe("options page helpers", () => {
  it("opens the extension options page with promise-style runtime api", async () => {
    const openOptionsPage = vi.fn().mockResolvedValue(undefined);

    await openExtensionOptionsPage({
      runtime: {
        openOptionsPage
      }
    });

    expect(openOptionsPage).toHaveBeenCalledTimes(1);
  });

  it("waits for callback-style runtime api completion", async () => {
    let finish: (() => void) | undefined;
    const openOptionsPage = vi.fn((callback?: () => void) => {
      finish = callback;
    });

    let resolved = false;
    const promise = openExtensionOptionsPage({
      runtime: {
        openOptionsPage
      }
    }).then(() => {
      resolved = true;
    });

    await Promise.resolve();
    expect(openOptionsPage).toHaveBeenCalledTimes(1);
    expect(resolved).toBe(false);

    finish?.();
    await promise;

    expect(resolved).toBe(true);
  });

  it("registers an action click listener that opens the options page", async () => {
    const openOptionsPage = vi.fn().mockResolvedValue(undefined);
    let listener: (() => void | Promise<void>) | undefined;
    const addListener = vi.fn((nextListener: () => void | Promise<void>) => {
      listener = nextListener;
    });

    registerActionClickOpenOptions({
      action: {
        onClicked: {
          addListener
        }
      },
      runtime: {
        openOptionsPage
      }
    });

    expect(addListener).toHaveBeenCalledTimes(1);

    await listener?.();

    expect(openOptionsPage).toHaveBeenCalledTimes(1);
  });
});
