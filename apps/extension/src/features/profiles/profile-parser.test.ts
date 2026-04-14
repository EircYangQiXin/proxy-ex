import { describe, expect, it } from "vitest";

import { parseImportedProfile } from "./profile-parser";

describe("profile parser", () => {
  it("parses clash yaml proxies, groups and rules", () => {
    const profile = parseImportedProfile({
      content: [
        "proxies:",
        "  - name: HK Relay",
        "    type: ss",
        "    server: hk.example.com",
        "    port: 443",
        "    udp: true",
        "  - { name: JP Node, type: vmess, server: jp.example.com, port: 8443 }",
        "proxy-groups:",
        "  - name: Proxy",
        "    type: select",
        "    proxies:",
        "      - HK Relay",
        "      - JP Node",
        "      - DIRECT",
        "rules:",
        "  - DOMAIN-SUFFIX,google.com,Proxy",
        "  - MATCH,DIRECT"
      ].join("\n"),
      sourceType: "file",
      name: "Clash Sample"
    });

    expect(profile.format).toBe("clash");
    expect(profile.name).toBe("Clash Sample");
    expect(profile.proxies).toEqual([
      expect.objectContaining({
        name: "HK Relay",
        type: "ss",
        server: "hk.example.com",
        port: 443,
        udp: true,
        groupIds: ["group_proxy"]
      }),
      expect.objectContaining({
        name: "JP Node",
        type: "vmess",
        server: "jp.example.com",
        port: 8443,
        groupIds: ["group_proxy"]
      })
    ]);
    expect(profile.groups).toEqual([
      expect.objectContaining({
        id: "group_proxy",
        name: "Proxy",
        type: "select",
        candidates: ["HK Relay", "JP Node", "DIRECT"]
      })
    ]);
    expect(profile.rules).toEqual([
      expect.objectContaining({
        type: "DOMAIN-SUFFIX",
        value: "google.com",
        target: "Proxy"
      }),
      expect.objectContaining({
        type: "MATCH",
        value: "",
        target: "DIRECT"
      })
    ]);
  });

  it("parses mixed share links into a synthetic imported profile", () => {
    const vmessPayload = Buffer.from(
      JSON.stringify({
        ps: "Tokyo VMess",
        add: "tokyo.example.com",
        port: "443"
      }),
      "utf8",
    ).toString("base64");

    const profile = parseImportedProfile({
      content: [
        `vmess://${vmessPayload}`,
        "vless://11111111-1111-1111-1111-111111111111@sg.example.com:443?security=tls#SG%20VLESS",
        "trojan://password@us.example.com:443#US%20Trojan",
        `ss://${Buffer.from("aes-128-gcm:secret@hk.example.com:8388", "utf8").toString("base64")}#HK%20SS`
      ].join("\n"),
      sourceType: "share-link",
      name: "Mixed Links"
    });

    expect(profile.format).toBe("v2ray-links");
    expect(profile.proxies).toEqual([
      expect.objectContaining({
        name: "Tokyo VMess",
        type: "vmess",
        server: "tokyo.example.com",
        port: 443
      }),
      expect.objectContaining({
        name: "SG VLESS",
        type: "vless",
        server: "sg.example.com",
        port: 443
      }),
      expect.objectContaining({
        name: "US Trojan",
        type: "trojan",
        server: "us.example.com",
        port: 443
      }),
      expect.objectContaining({
        name: "HK SS",
        type: "ss",
        server: "hk.example.com",
        port: 8388
      })
    ]);
    expect(profile.groups).toEqual([
      expect.objectContaining({
        name: "Imported",
        type: "select",
        candidates: ["Tokyo VMess", "SG VLESS", "US Trojan", "HK SS"],
        selected: "Tokyo VMess"
      })
    ]);
  });

  it("parses base64 subscription text that expands into share links", () => {
    const rawLinks = [
      "trojan://password@us.example.com:443#US",
      "vless://11111111-1111-1111-1111-111111111111@sg.example.com:8443#SG"
    ].join("\n");

    const profile = parseImportedProfile({
      content: Buffer.from(rawLinks, "utf8").toString("base64"),
      sourceType: "subscription",
      name: "Subscription Import"
    });

    expect(profile.sourceType).toBe("subscription");
    expect(profile.proxies).toHaveLength(2);
    expect(profile.proxies.map((item) => item.name)).toEqual(["US", "SG"]);
  });
});
