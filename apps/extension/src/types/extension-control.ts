import type { ProxyMode, RuntimeStatus } from "@proxy-ex/contracts";

export const INTERNAL_GET_RUNTIME_STATE = "proxyex.runtime.state.get";
export const INTERNAL_ENABLE_GLOBAL_PROXY = "proxyex.runtime.global.enable";
export const INTERNAL_DISABLE_GLOBAL_PROXY = "proxyex.runtime.global.disable";
export const INTERNAL_START_MIHOMO = "proxyex.runtime.mihomo.start";
export const INTERNAL_STOP_MIHOMO = "proxyex.runtime.mihomo.stop";

export interface GlobalProxyMutationPayload {
  host?: string;
  port?: number;
}

export interface ExtensionRuntimeState {
  proxyMode: ProxyMode;
  globalProxyEnabled: boolean;
  globalProxyHost: string;
  globalProxyPort: number;
  sitePolicyCount: number;
  profileCount: number;
  subscriptionCount: number;
  subscriptionErrorCount: number;
  latestSubscriptionError: string | null;
  activeProfileId: string | null;
  activeProfileName: string | null;
  runtimeStatus: RuntimeStatus | null;
  companionConnected: boolean;
  lastError: string | null;
}
