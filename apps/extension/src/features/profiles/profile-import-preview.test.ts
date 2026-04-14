import { describe, expect, it } from "vitest";

import { analyzeProfileImportContent } from "./profile-import-preview";

describe("profile import preview", () => {
  it("detects base64 shadowsocks subscriptions and exposes decoded lines", () => {
    const rawLinks = [
      `ss://${Buffer.from("aes-128-gcm:secret@hk.example.com:8388", "utf8").toString("base64")}#HK`,
      `ss://${Buffer.from("chacha20-ietf-poly1305:secret@jp.example.com:443", "utf8").toString("base64")}#JP`
    ].join("\n");

    const preview = analyzeProfileImportContent(Buffer.from(rawLinks, "utf8").toString("base64"));

    expect(preview.kind).toBe("base64-share-links");
    expect(preview.nodeCount).toBe(2);
    expect(preview.protocolCounts).toEqual({
      ss: 2
    });
    expect(preview.decodedContent).toBe(rawLinks);
    expect(preview.shareLinks).toEqual([
      expect.objectContaining({
        protocol: "ss",
        displayName: "HK"
      }),
      expect.objectContaining({
        protocol: "ss",
        displayName: "JP"
      })
    ]);
  });

  it("detects clash yaml without decoding base64", () => {
    const preview = analyzeProfileImportContent([
      "proxies:",
      "  - name: HK Node",
      "    type: ss",
      "proxy-groups:",
      "  - name: Proxy",
      "    type: select",
      "rules:",
      "  - MATCH,Proxy"
    ].join("\n"));

    expect(preview.kind).toBe("clash");
    expect(preview.nodeCount).toBe(0);
    expect(preview.decodedContent).toBeNull();
    expect(preview.protocolCounts).toEqual({});
  });

  it("marks unsupported free text as unsupported", () => {
    const preview = analyzeProfileImportContent("hello world");

    expect(preview.kind).toBe("unsupported");
    expect(preview.nodeCount).toBe(0);
    expect(preview.shareLinks).toEqual([]);
    expect(preview.decodedContent).toBeNull();
  });
});
