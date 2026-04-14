import type { NativeRequest, NativeResponse, RuntimeStatus } from "@proxy-ex/contracts";

import { createNativeRequest } from "../api/companion";
import type { BrowserProxyAdapter } from "../api/browser-proxy";
import type { CompanionClient } from "../api/companion";
import { getActiveProfile } from "../features/profiles/profile-storage";
import type { ProfilesRepository } from "../features/profiles/profile-storage";
import type { SubscriptionsRepository } from "../features/subscriptions/subscription-storage";
import type { ExtensionRuntimeState, GlobalProxyMutationPayload } from "../types/extension-control";
import {
  INTERNAL_DISABLE_GLOBAL_PROXY,
  INTERNAL_ENABLE_GLOBAL_PROXY,
  INTERNAL_GET_RUNTIME_STATE,
  INTERNAL_START_MIHOMO,
  INTERNAL_STOP_MIHOMO
} from "../types/extension-control";
import type {
  GlobalProxyStateRepository,
  PersistedGlobalProxyState
} from "./global-proxy-storage";
import type { SitePolicyStorageRepository } from "./site-policy-storage";

export {
  INTERNAL_DISABLE_GLOBAL_PROXY,
  INTERNAL_ENABLE_GLOBAL_PROXY,
  INTERNAL_GET_RUNTIME_STATE,
  INTERNAL_START_MIHOMO,
  INTERNAL_STOP_MIHOMO
} from "../types/extension-control";

export interface ProxyRuntimeController {
  restore(): Promise<void>;
  getRuntimeState(): Promise<ExtensionRuntimeState>;
  handleRequest(
    request: NativeRequest<unknown>,
  ): Promise<NativeResponse<ExtensionRuntimeState> | null>;
}

export interface ProxyRuntimeControllerDeps {
  proxyAdapter: Pick<BrowserProxyAdapter, "enable" | "disable">;
  globalProxyRepository: GlobalProxyStateRepository;
  sitePolicyRepository: Pick<SitePolicyStorageRepository, "loadRules">;
  companionClient: Pick<CompanionClient, "request">;
  profileRepository: Pick<ProfilesRepository, "loadState">;
  subscriptionsRepository: Pick<SubscriptionsRepository, "loadState">;
}

export function createProxyRuntimeController(
  deps: ProxyRuntimeControllerDeps,
): ProxyRuntimeController {
  return {
    async restore(): Promise<void> {
      const state = await deps.globalProxyRepository.loadState();
      if (state.enabled) {
        await deps.proxyAdapter.enable({
          mode: "fixed",
          host: state.host,
          port: state.port
        });
        return;
      }

      await deps.proxyAdapter.disable();
    },
    async getRuntimeState(): Promise<ExtensionRuntimeState> {
      return buildRuntimeState(deps);
    },
    async handleRequest(
      request: NativeRequest<unknown>,
    ): Promise<NativeResponse<ExtensionRuntimeState> | null> {
      if (request.type === INTERNAL_GET_RUNTIME_STATE) {
        return createSuccessResponse(request.id, await buildRuntimeState(deps));
      }

      if (request.type === INTERNAL_ENABLE_GLOBAL_PROXY) {
        const currentState = await deps.globalProxyRepository.loadState();
        const nextState = toEnabledGlobalProxyState(currentState, request.payload);
        await deps.proxyAdapter.enable({
          mode: "fixed",
          host: nextState.host,
          port: nextState.port
        });
        await deps.globalProxyRepository.saveState(nextState);
        return createSuccessResponse(request.id, await buildRuntimeState(deps, nextState));
      }

      if (request.type === INTERNAL_DISABLE_GLOBAL_PROXY) {
        const currentState = await deps.globalProxyRepository.loadState();
        const nextState: PersistedGlobalProxyState = {
          ...currentState,
          enabled: false
        };

        await deps.proxyAdapter.disable();
        await deps.globalProxyRepository.saveState(nextState);
        return createSuccessResponse(request.id, await buildRuntimeState(deps, nextState));
      }

      if (request.type === INTERNAL_START_MIHOMO) {
        return proxyCompanionRuntimeMutation(request.id, "runtime.start", deps);
      }

      if (request.type === INTERNAL_STOP_MIHOMO) {
        return proxyCompanionRuntimeMutation(request.id, "runtime.stop", deps);
      }

      return null;
    }
  };
}

async function buildRuntimeState(
  deps: ProxyRuntimeControllerDeps,
  globalProxyState?: PersistedGlobalProxyState,
): Promise<ExtensionRuntimeState> {
  const [resolvedGlobalProxyState, siteRules, companionState, profilesState, subscriptionsState] = await Promise.all([
    globalProxyState ? Promise.resolve(globalProxyState) : deps.globalProxyRepository.loadState(),
    deps.sitePolicyRepository.loadRules(),
    loadCompanionRuntimeState(deps.companionClient),
    deps.profileRepository.loadState(),
    deps.subscriptionsRepository.loadState()
  ]);
  const activeProfile = getActiveProfile(profilesState);
  const subscriptionSummary = summarizeSubscriptions(subscriptionsState.subscriptions);

  return {
    proxyMode: resolveProxyMode(resolvedGlobalProxyState.enabled, siteRules.length),
    globalProxyEnabled: resolvedGlobalProxyState.enabled,
    globalProxyHost: resolvedGlobalProxyState.host,
    globalProxyPort: resolvedGlobalProxyState.port,
    sitePolicyCount: siteRules.length,
    profileCount: profilesState.profiles.length,
    subscriptionCount: subscriptionSummary.count,
    subscriptionErrorCount: subscriptionSummary.errorCount,
    latestSubscriptionError: subscriptionSummary.latestError,
    activeProfileId: profilesState.activeProfileId,
    activeProfileName: activeProfile?.name ?? null,
    runtimeStatus: companionState.runtimeStatus,
    companionConnected: companionState.connected,
    lastError: companionState.lastError
  };
}

async function loadCompanionRuntimeState(
  companionClient: Pick<CompanionClient, "request">,
): Promise<{
  connected: boolean;
  runtimeStatus: RuntimeStatus | null;
  lastError: string | null;
}> {
  const response = await companionClient.request<RuntimeStatus>(
    createNativeRequest("runtime.status", {}),
  );

  if (!response.ok) {
    return {
      connected: false,
      runtimeStatus: null,
      lastError: response.error.message
    };
  }

  return {
    connected: true,
    runtimeStatus: response.data,
    lastError: null
  };
}

function toEnabledGlobalProxyState(
  currentState: PersistedGlobalProxyState,
  payload: unknown,
): PersistedGlobalProxyState {
  const nextPayload = payload as GlobalProxyMutationPayload | undefined;

  return {
    enabled: true,
    host:
      typeof nextPayload?.host === "string" && nextPayload.host.length > 0
        ? nextPayload.host
        : currentState.host,
    port:
      typeof nextPayload?.port === "number" &&
      Number.isInteger(nextPayload.port) &&
      nextPayload.port > 0
        ? nextPayload.port
        : currentState.port
  };
}

function resolveProxyMode(
  globalProxyEnabled: boolean,
  sitePolicyCount: number,
): "direct" | "global" | "site-policy" {
  if (sitePolicyCount > 0) {
    return "site-policy";
  }

  return globalProxyEnabled ? "global" : "direct";
}

function summarizeSubscriptions(
  subscriptions: Array<{
    name: string;
    url: string;
    lastError: string | null;
    lastErrorAt?: string | null;
    lastAttemptAt?: string | null;
    lastUpdatedAt?: string | null;
  }>,
): {
  count: number;
  errorCount: number;
  latestError: string | null;
} {
  const erroredSubscriptions = subscriptions.filter(
    (subscription) => typeof subscription.lastError === "string" && subscription.lastError.length > 0,
  );
  const latestErroredSubscription = [...erroredSubscriptions].sort(
    (left, right) => resolveSubscriptionTimestamp(right) - resolveSubscriptionTimestamp(left),
  )[0];

  return {
    count: subscriptions.length,
    errorCount: erroredSubscriptions.length,
    latestError: latestErroredSubscription
      ? `${latestErroredSubscription.name || latestErroredSubscription.url}: ${latestErroredSubscription.lastError}`
      : null
  };
}

function resolveSubscriptionTimestamp(subscription: {
  lastErrorAt?: string | null;
  lastAttemptAt?: string | null;
  lastUpdatedAt?: string | null;
}): number {
  const candidate =
    subscription.lastErrorAt ?? subscription.lastAttemptAt ?? subscription.lastUpdatedAt ?? null;
  if (!candidate) {
    return 0;
  }

  const timestamp = Date.parse(candidate);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function createSuccessResponse<TData>(
  id: string,
  data: TData,
): NativeResponse<TData> {
  return {
    id,
    ok: true,
    data,
    error: null
  };
}

async function proxyCompanionRuntimeMutation(
  requestID: string,
  nativeType: "runtime.start" | "runtime.stop",
  deps: ProxyRuntimeControllerDeps,
): Promise<NativeResponse<ExtensionRuntimeState>> {
  const response = await deps.companionClient.request(
    createNativeRequest(nativeType, {}),
  );

  if (!response.ok) {
    return createErrorResponse(requestID, response.error.code, response.error.message);
  }

  return createSuccessResponse(requestID, await buildRuntimeState(deps));
}

function createErrorResponse(
  id: string,
  code: string,
  message: string,
): NativeResponse<never> {
  return {
    id,
    ok: false,
    data: null,
    error: {
      code,
      message
    }
  };
}
