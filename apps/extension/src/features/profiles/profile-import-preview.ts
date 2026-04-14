import { parseImportedProfile } from "./profile-parser";

export type ProfileImportPreviewKind =
  | "empty"
  | "clash"
  | "share-links"
  | "base64-share-links"
  | "unsupported";

export interface ProfileImportPreviewLink {
  protocol: string;
  displayName: string;
  server: string | null;
  port: number | null;
}

export interface ProfileImportPreview {
  kind: ProfileImportPreviewKind;
  nodeCount: number;
  protocolCounts: Partial<Record<"vmess" | "vless" | "trojan" | "ss", number>>;
  decodedContent: string | null;
  shareLinks: ProfileImportPreviewLink[];
}

const SUPPORTED_PROTOCOLS = ["vmess://", "vless://", "trojan://", "ss://"] as const;

export function analyzeProfileImportContent(content: string): ProfileImportPreview {
  const normalized = content.trim();
  if (!normalized) {
    return {
      kind: "empty",
      nodeCount: 0,
      protocolCounts: {},
      decodedContent: null,
      shareLinks: []
    };
  }

  if (looksLikeClashYaml(normalized)) {
    return {
      kind: "clash",
      nodeCount: 0,
      protocolCounts: {},
      decodedContent: null,
      shareLinks: []
    };
  }

  const directLinks = extractDirectShareLinks(normalized);
  if (directLinks.length > 0) {
    return buildShareLinksPreview("share-links", normalized, null);
  }

  const decodedContent = tryDecodeBase64(normalized)?.trim() ?? null;
  if (decodedContent && extractDirectShareLinks(decodedContent).length > 0) {
    return buildShareLinksPreview("base64-share-links", normalized, decodedContent);
  }

  return {
    kind: "unsupported",
    nodeCount: 0,
    protocolCounts: {},
    decodedContent: null,
    shareLinks: []
  };
}

function buildShareLinksPreview(
  kind: "share-links" | "base64-share-links",
  content: string,
  decodedContent: string | null,
): ProfileImportPreview {
  const profile = parseImportedProfile({
    content,
    sourceType: kind === "base64-share-links" ? "subscription" : "share-link"
  });

  const protocolCounts = profile.proxies.reduce<ProfileImportPreview["protocolCounts"]>((accumulator, proxy) => {
    if (proxy.type === "vmess" || proxy.type === "vless" || proxy.type === "trojan" || proxy.type === "ss") {
      accumulator[proxy.type] = (accumulator[proxy.type] ?? 0) + 1;
    }

    return accumulator;
  }, {});

  return {
    kind,
    nodeCount: profile.proxies.length,
    protocolCounts,
    decodedContent,
    shareLinks: profile.proxies.map((proxy) => ({
      protocol: proxy.type,
      displayName: proxy.name,
      server: proxy.server ?? null,
      port: proxy.port ?? null
    }))
  };
}

function extractDirectShareLinks(content: string): string[] {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => SUPPORTED_PROTOCOLS.some((protocol) => line.startsWith(protocol)));
}

function looksLikeClashYaml(content: string): boolean {
  return /(^|\n)(proxies|proxy-groups|rules):\s*($|\n)/m.test(content);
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
