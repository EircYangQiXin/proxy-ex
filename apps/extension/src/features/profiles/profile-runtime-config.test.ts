import { describe, expect, it } from "vitest";

import { buildProfileRuntimeConfig } from "./profile-runtime-config";

describe("profile runtime config", () => {
  it("builds a Clash runtime config by overlaying runtime fields", () => {
    const config = buildProfileRuntimeConfig({
      name: "Clash Sample",
      format: "clash",
      rawContent: [
        "proxies:",
        "  - name: HK Node",
        "    type: ss",
        "    server: hk.example.com",
        "    port: 443",
        "proxy-groups:",
        "  - name: Proxy",
        "    type: select",
        "    proxies:",
        "      - HK Node",
        "rules:",
        "  - MATCH,Proxy"
      ].join("\n")
    });

    expect(config).toContain("mixed-port: 7892");
    expect(config).toContain("external-controller: \"127.0.0.1:9097\"");
    expect(config).toContain("proxies:");
    expect(config).toContain("HK Node");
  });

  it("builds a vmess runtime config from share links", () => {
    const vmessPayload = btoa(
      JSON.stringify({
        v: "2",
        ps: "HK VMess",
        add: "vmess.example.com",
        port: "443",
        id: "11111111-1111-1111-1111-111111111111",
        aid: "0",
        scy: "auto",
        net: "ws",
        type: "none",
        host: "edge.example.com",
        path: "/ws",
        tls: "tls",
        sni: "edge.example.com"
      }),
    );
    const config = buildProfileRuntimeConfig({
      name: "VMess Sample",
      format: "v2ray-links",
      rawContent: `vmess://${vmessPayload}`
    });

    expect(config).toContain("type: \"vmess\"");
    expect(config).toContain("server: \"vmess.example.com\"");
    expect(config).toContain("uuid: \"11111111-1111-1111-1111-111111111111\"");
    expect(config).toContain("network: \"ws\"");
    expect(config).toContain("Host: \"edge.example.com\"");
    expect(config).toContain("- \"MATCH,Imported\"");
  });

  it("builds a trojan runtime config from share links", () => {
    const config = buildProfileRuntimeConfig({
      name: "Trojan Sample",
      format: "v2ray-links",
      rawContent: "trojan://password@example.com:443?security=tls&type=grpc&sni=example.com&serviceName=grpc#Trojan%20Node"
    });

    expect(config).toContain("type: \"trojan\"");
    expect(config).toContain("password: \"password\"");
    expect(config).toContain("network: \"grpc\"");
    expect(config).toContain("grpc-opts:");
    expect(config).toContain("grpc-service-name: \"grpc\"");
  });
});
