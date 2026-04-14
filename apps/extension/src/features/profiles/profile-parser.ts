import type {
  ProfileSourceType,
  ProxyGroup,
  ProxyNode,
  ProxyProfile,
  RuleEntry
} from "@proxy-ex/contracts";

export interface ProfileImportInput {
  content: string;
  sourceType: ProfileSourceType;
  name?: string;
}

interface ParsedClashSections {
  proxies: Array<Record<string, unknown>>;
  groups: Array<Record<string, unknown>>;
  rules: string[];
}

interface DecodedShareLink {
  name: string;
  type: string;
  server?: string;
  port?: number;
}

const SHARE_LINK_PROTOCOLS = ["vmess://", "vless://", "trojan://", "ss://"];

export function parseImportedProfile(input: ProfileImportInput): ProxyProfile {
  const content = input.content.trim();
  if (!content) {
    throw new Error("Import content cannot be empty.");
  }

  if (looksLikeClashYaml(content)) {
    return parseClashProfile(input);
  }

  const shareLinks = extractShareLinks(content);
  if (shareLinks.length === 0) {
    throw new Error("Unsupported import content. Expected Clash YAML or share links.");
  }

  return parseShareLinksProfile(input, shareLinks);
}

function parseClashProfile(input: ProfileImportInput): ProxyProfile {
  const sections = parseClashSections(input.content);
  const groups = sections.groups.map(toProxyGroup);
  const memberships = buildGroupMembership(groups);
  const proxies = sections.proxies.map((entry, index) => toProxyNode(entry, memberships, index));
  const rules = sections.rules.map(toRuleEntry);

  return {
    id: createProfileId(),
    name: input.name?.trim() || "Imported Clash Profile",
    sourceType: input.sourceType,
    format: "clash",
    updatedAt: new Date().toISOString(),
    proxies,
    groups,
    rules
  };
}

function parseShareLinksProfile(
  input: ProfileImportInput,
  shareLinks: string[],
): ProxyProfile {
  const proxies = shareLinks.map((link, index) => {
    const decoded = parseShareLink(link);

    return {
      id: `node_${index + 1}`,
      name: decoded.name,
      type: decoded.type,
      server: decoded.server,
      port: decoded.port,
      groupIds: ["group_imported"]
    } satisfies ProxyNode;
  });

  return {
    id: createProfileId(),
    name: input.name?.trim() || "Imported Share Links",
    sourceType: input.sourceType,
    format: "v2ray-links",
    updatedAt: new Date().toISOString(),
    proxies,
    groups: [
      {
        id: "group_imported",
        name: "Imported",
        type: "select",
        selected: proxies[0]?.name,
        candidates: proxies.map((item) => item.name)
      }
    ],
    rules: []
  };
}

function parseClashSections(content: string): ParsedClashSections {
  const lines = content.replaceAll("\r", "").split("\n");
  const sections: ParsedClashSections = {
    proxies: [],
    groups: [],
    rules: []
  };

  let currentSection: "proxies" | "proxy-groups" | "rules" | null = null;
  const buffer: string[] = [];

  function flushBuffer(): void {
    if (!currentSection) {
      buffer.length = 0;
      return;
    }

    if (currentSection === "proxies") {
      sections.proxies = parseYamlObjectList(buffer);
    } else if (currentSection === "proxy-groups") {
      sections.groups = parseYamlObjectList(buffer);
    } else if (currentSection === "rules") {
      sections.rules = parseYamlScalarList(buffer);
    }

    buffer.length = 0;
  }

  for (const line of lines) {
    const trimmed = line.trim();
    if (countIndent(line) === 0 && isSectionHeader(trimmed)) {
      flushBuffer();
      currentSection = trimmed.slice(0, -1) as "proxies" | "proxy-groups" | "rules";
      continue;
    }

    if (currentSection) {
      buffer.push(line);
    }
  }

  flushBuffer();
  return sections;
}

function parseYamlObjectList(lines: string[]): Array<Record<string, unknown>> {
  const items: Array<Record<string, unknown>> = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) {
      index += 1;
      continue;
    }

    if (countIndent(line) === 2 && trimmed.startsWith("- ")) {
      const item: Record<string, unknown> = {};
      const inline = trimmed.slice(2).trim();

      if (inline.startsWith("{") && inline.endsWith("}")) {
        Object.assign(item, parseInlineMap(inline));
      } else if (inline) {
        const pair = splitKeyValue(inline);
        if (pair) {
          item[pair.key] = parseScalar(pair.value);
        }
      }

      index += 1;
      while (index < lines.length) {
        const nestedLine = lines[index] ?? "";
        const nestedTrimmed = nestedLine.trim();

        if (!nestedTrimmed || nestedTrimmed.startsWith("#")) {
          index += 1;
          continue;
        }

        const nestedIndent = countIndent(nestedLine);
        if (nestedIndent <= 2) {
          break;
        }

        if (nestedTrimmed.endsWith(":")) {
          const key = nestedTrimmed.slice(0, -1).trim();
          const values: unknown[] = [];
          index += 1;

          while (index < lines.length) {
            const listLine = lines[index] ?? "";
            const listTrimmed = listLine.trim();

            if (!listTrimmed || listTrimmed.startsWith("#")) {
              index += 1;
              continue;
            }

            if (countIndent(listLine) <= nestedIndent) {
              break;
            }

            if (listTrimmed.startsWith("- ")) {
              values.push(parseScalar(listTrimmed.slice(2).trim()));
            }

            index += 1;
          }

          item[key] = values;
          continue;
        }

        const pair = splitKeyValue(nestedTrimmed);
        if (pair) {
          item[pair.key] = parseScalar(pair.value);
        }
        index += 1;
      }

      items.push(item);
      continue;
    }

    index += 1;
  }

  return items;
}

function parseYamlScalarList(lines: string[]): string[] {
  return lines
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => stripQuotes(line.slice(2).trim()));
}

function toProxyNode(
  entry: Record<string, unknown>,
  memberships: Map<string, string[]>,
  index: number,
): ProxyNode {
  const name = String(entry.name ?? `Node ${index + 1}`);
  return {
    id: `node_${slugify(name) || index + 1}`,
    name,
    type: String(entry.type ?? "unknown"),
    server: toOptionalString(entry.server),
    port: toOptionalNumber(entry.port),
    udp: typeof entry.udp === "boolean" ? entry.udp : undefined,
    groupIds: memberships.get(name) ?? []
  };
}

function toProxyGroup(entry: Record<string, unknown>, index: number): ProxyGroup {
  const name = String(entry.name ?? `Group ${index + 1}`);
  const candidates = Array.isArray(entry.proxies)
    ? entry.proxies.map((item) => String(item))
    : [];

  return {
    id: `group_${slugify(name) || index + 1}`,
    name,
    type: normalizeGroupType(entry.type),
    selected: candidates[0],
    candidates
  };
}

function toRuleEntry(rawRule: string, index: number): RuleEntry {
  const segments = rawRule.split(",").map((item) => item.trim());
  const type = segments[0] ?? "MATCH";

  if (type === "MATCH") {
    return {
      id: `rule_${index + 1}`,
      type,
      value: "",
      target: segments[1] ?? "DIRECT",
      source: "inline"
    };
  }

  return {
    id: `rule_${index + 1}`,
    type,
    value: segments[1] ?? "",
    target: segments[2] ?? "DIRECT",
    source: "inline"
  };
}

function extractShareLinks(content: string): string[] {
  const directLinks = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => SHARE_LINK_PROTOCOLS.some((protocol) => line.startsWith(protocol)));

  if (directLinks.length > 0) {
    return directLinks;
  }

  const decoded = tryDecodeBase64(content);
  if (!decoded) {
    return [];
  }

  return decoded
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => SHARE_LINK_PROTOCOLS.some((protocol) => line.startsWith(protocol)));
}

function parseShareLink(link: string): DecodedShareLink {
  if (link.startsWith("vmess://")) {
    return parseVmessLink(link);
  }

  if (link.startsWith("vless://")) {
    return parseUrlBasedShareLink(link, "vless");
  }

  if (link.startsWith("trojan://")) {
    return parseUrlBasedShareLink(link, "trojan");
  }

  if (link.startsWith("ss://")) {
    return parseShadowsocksLink(link);
  }

  throw new Error(`Unsupported share link: ${link}`);
}

function parseVmessLink(link: string): DecodedShareLink {
  const payload = tryDecodeBase64(link.slice("vmess://".length));
  if (!payload) {
    throw new Error("Unable to decode vmess link.");
  }

  const json = JSON.parse(payload) as {
    ps?: string;
    add?: string;
    port?: string;
  };

  return {
    name: json.ps || json.add || "VMess",
    type: "vmess",
    server: json.add,
    port: json.port ? Number.parseInt(json.port, 10) : undefined
  };
}

function parseUrlBasedShareLink(
  link: string,
  type: "vless" | "trojan",
): DecodedShareLink {
  const url = new URL(link);
  return {
    name: decodeURIComponent(url.hash.replace(/^#/, "")) || `${type.toUpperCase()} Node`,
    type,
    server: url.hostname,
    port: url.port ? Number.parseInt(url.port, 10) : undefined
  };
}

function parseShadowsocksLink(link: string): DecodedShareLink {
  const raw = link.slice("ss://".length);
  const [beforeHash, hash = ""] = raw.split("#", 2);
  const name = decodeURIComponent(hash) || "Shadowsocks";

  let server = "";
  let port: number | undefined;

  if (beforeHash.includes("@")) {
    const [credentialsPart, hostPart] = beforeHash.split("@", 2);
    const decodedCredentials = credentialsPart.includes(":")
      ? credentialsPart
      : tryDecodeBase64(credentialsPart);

    if (!decodedCredentials) {
      throw new Error("Unable to decode shadowsocks credentials.");
    }

    const hostSegments = hostPart.split(":");
    server = hostSegments[0] ?? "";
    port = hostSegments[1] ? Number.parseInt(hostSegments[1], 10) : undefined;
  } else {
    const decoded = tryDecodeBase64(beforeHash);
    if (!decoded) {
      throw new Error("Unable to decode shadowsocks link.");
    }

    const hostIndex = decoded.lastIndexOf("@");
    const hostPart = hostIndex >= 0 ? decoded.slice(hostIndex + 1) : decoded;
    const hostSegments = hostPart.split(":");
    server = hostSegments[0] ?? "";
    port = hostSegments[1] ? Number.parseInt(hostSegments[1], 10) : undefined;
  }

  return {
    name,
    type: "ss",
    server,
    port
  };
}

function looksLikeClashYaml(content: string): boolean {
  return /(^|\n)(proxies|proxy-groups|rules):\s*($|\n)/m.test(content);
}

function isSectionHeader(value: string): value is "proxies:" | "proxy-groups:" | "rules:" {
  return value === "proxies:" || value === "proxy-groups:" || value === "rules:";
}

function buildGroupMembership(groups: ProxyGroup[]): Map<string, string[]> {
  const memberships = new Map<string, string[]>();

  for (const group of groups) {
    for (const candidate of group.candidates) {
      const current = memberships.get(candidate) ?? [];
      current.push(group.id);
      memberships.set(candidate, current);
    }
  }

  return memberships;
}

function parseInlineMap(value: string): Record<string, unknown> {
  const body = value.slice(1, -1).trim();
  const parts = splitInlineEntries(body);
  const result: Record<string, unknown> = {};

  for (const part of parts) {
    const pair = splitKeyValue(part);
    if (pair) {
      result[pair.key] = parseScalar(pair.value);
    }
  }

  return result;
}

function splitInlineEntries(body: string): string[] {
  const entries: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;
  let bracketDepth = 0;

  for (const char of body) {
    if ((char === "\"" || char === "'") && quote === null) {
      quote = char;
      current += char;
      continue;
    }

    if (quote && char === quote) {
      quote = null;
      current += char;
      continue;
    }

    if (!quote && (char === "[" || char === "{")) {
      bracketDepth += 1;
    } else if (!quote && (char === "]" || char === "}")) {
      bracketDepth -= 1;
    }

    if (!quote && bracketDepth === 0 && char === ",") {
      entries.push(current.trim());
      current = "";
      continue;
    }

    current += char;
  }

  if (current.trim()) {
    entries.push(current.trim());
  }

  return entries;
}

function splitKeyValue(value: string): { key: string; value: string } | null {
  const separatorIndex = value.indexOf(":");
  if (separatorIndex <= 0) {
    return null;
  }

  return {
    key: value.slice(0, separatorIndex).trim(),
    value: value.slice(separatorIndex + 1).trim()
  };
}

function parseScalar(value: string): unknown {
  const normalized = stripQuotes(value.trim());

  if (normalized === "true") {
    return true;
  }

  if (normalized === "false") {
    return false;
  }

  if (/^-?\d+$/.test(normalized)) {
    return Number.parseInt(normalized, 10);
  }

  if (normalized.startsWith("[") && normalized.endsWith("]")) {
    return splitInlineEntries(normalized.slice(1, -1)).map((item) => stripQuotes(item.trim()));
  }

  return normalized;
}

function stripQuotes(value: string): string {
  if (
    (value.startsWith("\"") && value.endsWith("\"")) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}

function normalizeGroupType(value: unknown): ProxyGroup["type"] {
  switch (String(value ?? "unknown")) {
    case "select":
    case "url-test":
    case "fallback":
    case "load-balance":
    case "relay":
      return String(value) as ProxyGroup["type"];
    default:
      return "unknown";
  }
}

function toOptionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function toOptionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function tryDecodeBase64(value: string): string | null {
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
  if (remainder === 0) {
    return sanitized;
  }

  return sanitized.padEnd(sanitized.length + (4 - remainder), "=");
}

function createProfileId(): string {
  return `profile_${globalThis.crypto?.randomUUID?.() ?? Date.now()}`;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function countIndent(value: string): number {
  const match = value.match(/^ */);
  return match?.[0].length ?? 0;
}
