import { describe, expect, it, vi } from "vitest";

import { removeAllContextMenus } from "./context-menus";

describe("context menu helpers", () => {
  it("waits for callback-style removeAll completion before resolving", async () => {
    let finish: (() => void) | undefined;
    const removeAll = vi.fn((callback?: () => void) => {
      finish = callback;
    });

    let resolved = false;
    const promise = removeAllContextMenus({ removeAll }).then(() => {
      resolved = true;
    });

    await Promise.resolve();
    expect(removeAll).toHaveBeenCalledTimes(1);
    expect(resolved).toBe(false);

    finish?.();
    await promise;

    expect(resolved).toBe(true);
  });
});
