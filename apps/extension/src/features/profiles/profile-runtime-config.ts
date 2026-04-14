import type { ProxyProfile } from "@proxy-ex/contracts";

const DEFAULT_MIXED_PORT = 7892;
const DEFAULT_EXTERNAL_CONTROLLER = "127.0.0.1:9097";
const DEFAULT_RUNTIME_MODE = "rule";
const DEFAULT_LOG_LEVEL = "info";

interface RuntimeProxyConfig {
  name: string;
  type: "vmess" | "vless" | "trojan" | "ss";
  server: string;
  port: number;
  udp?: boolean;
  uuid?: string;
  alterId?: number;
  cipher?: string;
  password?: string;
  tls?: boolean;
  servername?: string;
  flow?: string;
  network?: string;
  wsPath?: string;
  wsHost?: string;
  grpcServiceName?: string;
  skipCertVerify?: boolean;
}

interface VmessPayload {
  ps?: string;
  add?: string;
  port?: string;
  id?: string;
  aid?: string;
  scy?: string;
  net?: string;
  host?: string;
  path?: string;
  tls?: string;
  sni?: string;
}

export function buildProfileRuntimeConfig(profile: Pick<ProxyProfile, "name" | "format" | "rawContent">): string {
  const rawContent = profile.rawContent?.trim();
  if (!rawContent) {
    throw new Error("Profile raw content is unavailable.");
  }

  if (profile.format === "clash" || profile.format === "mihomo" || looksLikeClashYaml(rawContent)) {
    return buildClashRuntimeConfig(rawContent);
  }

  const proxies = extractShareLinks(rawContent).map((link) => parseShareLink(link));
  if (proxies.length === 0) {
    throw new Error("Unsupported runtime profile content.");
  }

  return buildShareLinksRuntimeConfig(proxies);
}

function buildClashRuntimeConfig(rawContent: string): string {
  return [
    rawContent.trim(),
    "",
    "# ProxyEx runtime overlay",
    `mixed-port: ${DEFAULT_MIXED_PORT}`,
    "allow-lan: false",
    `mode: ${toYamlString(DEFAULT_RUNTIME_MODE)}`,
    `log-level: ${toYamlString(DEFAULT_LOG_LEVEL)}`,
    `external-controller: ${toYamlString(DEFAULT_EXTERNAL_CONTROLLER)}`,
    "secret: \"\""
  ].join("\n");
}

function buildShareLinksRuntimeConfig(proxies: RuntimeProxyConfig[]): string {
  const lines = [
    `mixed-port: ${DEFAULT_MIXED_PORT}`,
    "allow-lan: false",
    `mode: ${toYamlString(DEFAULT_RUNTIME_MODE)}`,
    `log-level: ${toYamlString(DEFAULT_LOG_LEVEL)}`,
    `external-controller: ${toYamlString(DEFAULT_EXTERNAL_CONTROLLER)}`,
    "secret: \"\"",
    "proxies:"
  ];

  for (const proxy of proxies) {
    lines.push(...renderProxy(proxy));
  }

  lines.push(
    "proxy-groups:",
    `  - name: ${toYamlString("Imported")}`,
    `    type: ${toYamlString("select")}`,
    "    proxies:",
  );

  for (const proxy of proxies) {
    lines.push(`      - ${toYamlString(proxy.name)}`);
  }

  lines.push("rules:", `  - ${toYamlString("MATCH,Imported")}`);

  return lines.join("\n");
}

function renderProxy(proxy: RuntimeProxyConfig): string[] {
  const lines = [
    `  - name: ${toYamlString(proxy.name)}`,
    `    type: ${toYamlString(proxy.type)}`,
    `    server: ${toYamlString(proxy.server)}`,
    `    port: ${proxy.port}`,
    `    udp: ${proxy.udp === false ? "false" : "true"}`
  ];

  if (proxy.uuid) {
    lines.push(`    uuid: ${toYamlString(proxy.uuid)}`);
  }

  if (typeof proxy.alterId === "number") {
    lines.push(`    alterId: ${proxy.alterId}`);
  }

  if (proxy.cipher) {
    lines.push(`    cipher: ${toYamlString(proxy.cipher)}`);
  }

  if (proxy.password) {
    lines.push(`    password: ${toYamlString(proxy.password)}`);
  }

  if (proxy.flow) {
    lines.push(`    flow: ${toYamlString(proxy.flow)}`);
  }

  if (typeof proxy.tls === "boolean") {
    lines.push(`    tls: ${proxy.tls ? "true" : "false"}`);
  }

  if (proxy.servername) {
    lines.push(`    servername: ${toYamlString(proxy.servername)}`);
  }

  if (typeof proxy.skipCertVerify === "boolean") {
    lines.push(`    skip-cert-verify: ${proxy.skipCertVerify ? "true" : "false"}`);
  }

  if (proxy.network && proxy.network !== "tcp") {
    lines.push(`    network: ${toYamlString(proxy.network)}`);
  }

  if (proxy.wsPath || proxy.wsHost) {
    lines.push("    ws-opts:");
    if (proxy.wsPath) {
      lines.push(`      path: ${toYamlString(proxy.wsPath)}`);
    }
    if (proxy.wsHost) {
      lines.push("      headers:");
      lines.push(`        Host: ${toYamlString(proxy.wsHost)}`);
    }
  }

  if (proxy.grpcServiceName) {
    lines.push("    grpc-opts:");
    lines.push(`      grpc-service-name: ${toYamlString(proxy.grpcServiceName)}`);
  }

  return lines;
}

function parseShareLink(link: string): RuntimeProxyConfig {
  if (link.startsWith("vmess://")) {
    return parseVmessShareLink(link);
  }

  if (link.startsWith("vless://")) {
    return parseUrlBasedShareLink(link, "vless");
  }

  if (link.startsWith("trojan://")) {
    return parseUrlBasedShareLink(link, "trojan");
  }

  if (link.startsWith("ss://")) {
    return parseShadowsocksShareLink(link);
  }

  throw new Error(`Unsupported share link: ${link}`);
}

function parseVmessShareLink(link: string): RuntimeProxyConfig {
  const payload = decodeBase64ToUtf8(link.slice("vmess://".length));
  if (!payload) {
    throw new Error("Unable to decode vmess runtime config.");
  }

  const decoded = JSON.parse(payload) as VmessPayload;
  const server = decoded.add?.trim();
  const uuid = decoded.id?.trim();
  const port = toRequiredPort(decoded.port, "vmess");
  if (!server || !uuid) {
    throw new Error("VMess link is missing server or uuid.");
  }

  const network = normalizeNetwork(decoded.net);

  return {
    name: decoded.ps?.trim() || server,
    type: "vmess",
    server,
    port,
    uuid,
    alterId: decoded.aid ? Number.parseInt(decoded.aid, 10) : 0,
    cipher: decoded.scy?.trim() || "auto",
    udp: true,
    tls: decoded.tls === "tls",
    servername: decoded.sni?.trim() || decoded.host?.trim() || undefined,
    network,
    wsPath: network === "ws" ? normalizePath(decoded.path) : undefined,
    wsHost: network === "ws" ? decoded.host?.trim() || undefined : undefined
  };
}

function parseUrlBasedShareLink(
  link: string,
  type: "vless" | "trojan",
): RuntimeProxyConfig {
  const url = new URL(link);
  const security = (url.searchParams.get("security") || (type === "trojan" ? "tls" : "none")).toLowerCase();
  if (security !== "none" && security !== "tls") {
    throw new Error(`Unsupported ${type} security mode: ${security}`);
  }

  const network = normalizeNetwork(url.searchParams.get("type"));
  const port = toRequiredPort(url.port, type);
  const name = decodeURIComponent(url.hash.replace(/^#/, "")) || `${type.toUpperCase()} Node`;
  const common = {
    name,
    type,
    server: url.hostname,
    port,
    udp: true,
    tls: security === "tls",
    servername:
      url.searchParams.get("sni") ||
      url.searchParams.get("peer") ||
      url.searchParams.get("host") ||
      undefined,
    network,
    wsPath: network === "ws" ? normalizePath(url.searchParams.get("path")) : undefined,
    wsHost: network === "ws" ? url.searchParams.get("host") || undefined : undefined,
    grpcServiceName:
      network === "grpc"
        ? url.searchParams.get("serviceName") ||
          url.searchParams.get("service-name") ||
          undefined
        : undefined,
    skipCertVerify: url.searchParams.get("allowInsecure") === "1"
  } satisfies Partial<RuntimeProxyConfig>;

  if (type === "vless") {
    return {
      ...common,
      type,
      uuid: decodeURIComponent(url.username),
      flow: url.searchParams.get("flow") || undefined
    } as RuntimeProxyConfig;
  }

  return {
    ...common,
    type,
    password: decodeURIComponent(url.username)
  } as RuntimeProxyConfig;
}

function parseShadowsocksShareLink(link: string): RuntimeProxyConfig {
  const raw = link.slice("ss://".length);
  const [beforeHash, hash = ""] = raw.split("#", 2);
  const [mainPart] = beforeHash.split("?", 2);
  const name = decodeURIComponent(hash) || "Shadowsocks";

  let credentials = "";
  let hostPart = "";

  if (mainPart.includes("@")) {
    const parts = mainPart.split("@", 2);
    credentials = parts[0] ?? "";
    hostPart = parts[1] ?? "";
    if (!credentials.includes(":")) {
      credentials = decodeBase64ToUtf8(credentials) ?? "";
    }
  } else {
    const decoded = decodeBase64ToUtf8(mainPart);
    if (!decoded) {
      throw new Error("Unable to decode shadowsocks runtime config.");
    }

    const hostIndex = decoded.lastIndexOf("@");
    if (hostIndex < 0) {
      throw new Error("Shadowsocks link is missing host.");
    }

    credentials = decoded.slice(0, hostIndex);
    hostPart = decoded.slice(hostIndex + 1);
  }

  const separatorIndex = credentials.indexOf(":");
  if (separatorIndex < 0) {
    throw new Error("Shadowsocks credentials are invalid.");
  }

  const hostSegments = hostPart.split(":");
  const server = hostSegments[0]?.trim();
  const port = toRequiredPort(hostSegments[1], "ss");
  if (!server) {
    throw new Error("Shadowsocks link is missing server.");
  }

  return {
    name,
    type: "ss",
    server,
    port,
    udp: true,
    cipher: credentials.slice(0, separatorIndex),
    password: credentials.slice(separatorIndex + 1)
  };
}

function extractShareLinks(rawContent: string): string[] {
  const directLinks = rawContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => isSupportedShareLink(line));

  if (directLinks.length > 0) {
    return directLinks;
  }

  const decoded = decodeBase64ToUtf8(rawContent);
  if (!decoded) {
    return [];
  }

  return decoded
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => isSupportedShareLink(line));
}

function isSupportedShareLink(value: string): boolean {
  return (
    value.startsWith("vmess://") ||
    value.startsWith("vless://") ||
    value.startsWith("trojan://") ||
    value.startsWith("ss://")
  );
}

function looksLikeClashYaml(content: string): boolean {
  return /(^|\n)(proxies|proxy-groups|rules):\s*($|\n)/m.test(content);
}

function normalizeNetwork(value: string | null | undefined): string {
  const normalized = (value || "tcp").trim().toLowerCase();
  if (normalized === "tcp" || normalized === "ws" || normalized === "grpc") {
    return normalized;
  }

  return normalized || "tcp";
}

function normalizePath(value: string | null | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  return decodeURIComponent(value);
}

function toRequiredPort(value: string | null | undefined, type: string): number {
  const parsed = value ? Number.parseInt(value, 10) : Number.NaN;
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${type} link is missing a valid port.`);
  }

  return parsed;
}

function decodeBase64ToUtf8(value: string): string | null {
  try {
    const normalized = normalizeBase64(value);
    if (typeof globalThis.atob === "function") {
      const binary = globalThis.atob(normalized);
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    }

    const extensionGlobal = globalThis as typeof globalThis & {
      Buffer?: {
        from(data: string, encoding: string): { toString(encoding: string): string };
      };
    };

    if (extensionGlobal.Buffer) {
      return extensionGlobal.Buffer.from(normalized, "base64").toString("utf8");
    }
  } catch {
    return null;
  }

  return null;
}

function normalizeBase64(value: string): string {
  const sanitized = value.replaceAll("-", "+").replaceAll("_", "/").replace(/\s+/g, "");
  const remainder = sanitized.length % 4;
  return remainder === 0 ? sanitized : sanitized.padEnd(sanitized.length + (4 - remainder), "=");
}

function toYamlString(value: string): string {
  return JSON.stringify(value);
}
