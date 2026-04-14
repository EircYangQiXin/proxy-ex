export type ProxyMode = "direct" | "global" | "site-policy";

export type ProfileSourceType =
  | "file"
  | "subscription"
  | "share-link"
  | "manual";

export type ProfileFormat = "clash" | "mihomo" | "v2ray-links";

export type SitePolicyMode = "proxy" | "direct";

export type SitePolicyScope = "domain" | "host" | "exact-url";

export interface ProxyNode {
  id: string;
  name: string;
  type: string;
  server?: string;
  port?: number;
  udp?: boolean;
  delayMs?: number | null;
  groupIds: string[];
}

export interface ProxyGroup {
  id: string;
  name: string;
  type:
    | "select"
    | "url-test"
    | "fallback"
    | "load-balance"
    | "relay"
    | "unknown";
  selected?: string;
  candidates: string[];
}

export interface RuleEntry {
  id: string;
  type: string;
  value: string;
  target: string;
  source: "inline" | "rule-provider";
}

export interface ProxyProfile {
  id: string;
  name: string;
  sourceType: ProfileSourceType;
  format: ProfileFormat;
  updatedAt: string;
  proxies: ProxyNode[];
  groups: ProxyGroup[];
  rules: RuleEntry[];
  rawContent?: string;
  runtimeConfig?: string;
  rawConfigPath?: string;
}

export interface SitePolicyRule {
  id: string;
  pattern: string;
  mode: SitePolicyMode;
  scope: SitePolicyScope;
  createdAt: string;
  source: "context-menu" | "manual";
}

export interface MihomoStatus {
  running: boolean;
  controllerReachable: boolean;
  mode: string;
}

export interface RuntimeStatus {
  companionVersion: string;
  nativeMessagingReady: boolean;
  profileCount: number;
  activeProfileId?: string;
  sitePolicyCount: number;
  mihomo: MihomoStatus;
}

export interface NativeRequest<TPayload = unknown> {
  id: string;
  type: string;
  payload: TPayload;
}

export interface NativeSuccessResponse<TData = unknown> {
  id: string;
  ok: true;
  data: TData;
  error: null;
}

export interface NativeErrorResponse {
  id: string;
  ok: false;
  data: null;
  error: {
    code: string;
    message: string;
  };
}

export type NativeResponse<TData = unknown> =
  | NativeSuccessResponse<TData>
  | NativeErrorResponse;
