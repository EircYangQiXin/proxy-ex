import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

describe("options entrypoint manifest metadata", () => {
  it("declares open_in_tab in the html entrypoint", () => {
    const html = readFileSync(
      fileURLToPath(new URL("../../entrypoints/options/index.html", import.meta.url)),
      "utf8",
    );

    expect(html).toContain('<meta name="manifest.open_in_tab" content="true" />');
  });
});
