import type { NativeRequest, NativeResponse, ProxyProfile } from "@proxy-ex/contracts";

import { parseImportedProfile } from "../features/profiles/profile-parser";
import { buildProfileRuntimeConfig } from "../features/profiles/profile-runtime-config";
import type { ProfilesRepository } from "../features/profiles/profile-storage";
import type { SubscriptionsRepository } from "../features/subscriptions/subscription-storage";
import type { ProfilesState } from "../types/profile-management";
import type {
  AddSubscriptionPayload,
  PreviewSubscriptionPayload,
  RefreshSubscriptionPayload,
  RefreshAllSubscriptionsPayload,
  RemoveSubscriptionPayload,
  SubscriptionPreviewResult,
  SubscriptionEntry,
  SubscriptionsState
} from "../types/subscription-management";
import {
  INTERNAL_ADD_SUBSCRIPTION,
  INTERNAL_LIST_SUBSCRIPTIONS,
  INTERNAL_PREVIEW_SUBSCRIPTION,
  INTERNAL_REFRESH_ALL_SUBSCRIPTIONS,
  INTERNAL_REFRESH_SUBSCRIPTION,
  INTERNAL_REMOVE_SUBSCRIPTION
} from "../types/subscription-management";

export {
  INTERNAL_ADD_SUBSCRIPTION,
  INTERNAL_LIST_SUBSCRIPTIONS,
  INTERNAL_PREVIEW_SUBSCRIPTION,
  INTERNAL_REFRESH_ALL_SUBSCRIPTIONS,
  INTERNAL_REFRESH_SUBSCRIPTION,
  INTERNAL_REMOVE_SUBSCRIPTION
} from "../types/subscription-management";

export interface SubscriptionController {
  handleRequest(
    request: NativeRequest<unknown>,
  ): Promise<NativeResponse<SubscriptionsState | SubscriptionPreviewResult> | null>;
}

export interface SubscriptionControllerDeps {
  subscriptionsRepository: Pick<SubscriptionsRepository, "loadState" | "saveState">;
  profilesRepository: Pick<ProfilesRepository, "loadState" | "saveState">;
  fetchText?: (url: string) => Promise<string>;
  parseImport?: typeof parseImportedProfile;
  onProfilesChanged?: (state: ProfilesState) => Promise<void> | void;
}

export function createSubscriptionController(
  deps: SubscriptionControllerDeps,
): SubscriptionController {
  const fetchText = deps.fetchText ?? fetchSubscriptionText;
  const parseImport = deps.parseImport ?? parseImportedProfile;
  const onProfilesChanged = deps.onProfilesChanged;

  return {
    async handleRequest(
      request: NativeRequest<unknown>,
    ): Promise<NativeResponse<SubscriptionsState | SubscriptionPreviewResult> | null> {
      if (request.type === INTERNAL_LIST_SUBSCRIPTIONS) {
        return createSuccessResponse(request.id, await deps.subscriptionsRepository.loadState());
      }

      if (request.type === INTERNAL_ADD_SUBSCRIPTION) {
        try {
          const payload = request.payload as AddSubscriptionPayload;
          const [subscriptionsState, profilesState] = await Promise.all([
            deps.subscriptionsRepository.loadState(),
            deps.profilesRepository.loadState()
          ]);

          const existing = subscriptionsState.subscriptions.find((item) => item.url === payload.url) ?? null;
          const text = await fetchText(payload.url);
          const parsedProfile = parseImport({
            content: text,
            sourceType: "subscription",
            name: payload.name?.trim() || existing?.name || deriveSubscriptionName(payload.url)
          });
          const profile = withProfileIdentity(
            withRuntimeArtifacts({
              ...parsedProfile,
              rawContent: text
            }),
            existing?.profileId ?? parsedProfile.id,
          );
          const nextProfilesState = upsertProfileState(profilesState, profile, profilesState.activeProfileId ?? profile.id);
          const nextSubscription = createSubscriptionEntry(
            payload.url,
            profile.id,
            payload.name?.trim() || parsedProfile.name || deriveSubscriptionName(payload.url),
            existing?.id,
          );
          const nextSubscriptionsState = upsertSubscriptionState(subscriptionsState, nextSubscription);

          await deps.profilesRepository.saveState(nextProfilesState);
          await deps.subscriptionsRepository.saveState(nextSubscriptionsState);
          await safelyNotifyProfilesChanged(onProfilesChanged, nextProfilesState);

          return createSuccessResponse(request.id, nextSubscriptionsState);
        } catch (error: unknown) {
          return createErrorResponse(
            request.id,
            "subscription_add_failed",
            error instanceof Error ? error.message : "Subscription add failed.",
          );
        }
      }

      if (request.type === INTERNAL_PREVIEW_SUBSCRIPTION) {
        try {
          const payload = request.payload as PreviewSubscriptionPayload;
          const content = await fetchText(payload.url);
          return createSuccessResponse<SubscriptionPreviewResult>(request.id, {
            url: payload.url,
            content,
            fetchedAt: new Date().toISOString()
          });
        } catch (error: unknown) {
          return createErrorResponse(
            request.id,
            "subscription_preview_failed",
            error instanceof Error ? error.message : "Subscription preview failed.",
          );
        }
      }

      if (request.type === INTERNAL_REFRESH_ALL_SUBSCRIPTIONS) {
        void (request.payload as RefreshAllSubscriptionsPayload);
        const [subscriptionsState, profilesState] = await Promise.all([
          deps.subscriptionsRepository.loadState(),
          deps.profilesRepository.loadState()
        ]);

        if (subscriptionsState.subscriptions.length === 0) {
          return createSuccessResponse(request.id, subscriptionsState);
        }

        const refreshResults = await Promise.all(
          subscriptionsState.subscriptions.map((subscription) =>
            refreshSubscriptionEntry(subscription, fetchText, parseImport),
          ),
        );
        const nextProfilesState = refreshResults.reduce(
          (state, result) =>
            result.profile ? upsertProfileState(state, result.profile, state.activeProfileId) : state,
          profilesState,
        );
        const nextSubscriptionsState = {
          subscriptions: refreshResults.map((result) => result.subscription)
        };

        await deps.profilesRepository.saveState(nextProfilesState);
        await deps.subscriptionsRepository.saveState(nextSubscriptionsState);
        await safelyNotifyProfilesChanged(onProfilesChanged, nextProfilesState);

        return createSuccessResponse(request.id, nextSubscriptionsState);
      }

      if (request.type === INTERNAL_REFRESH_SUBSCRIPTION) {
        const payload = request.payload as RefreshSubscriptionPayload;
        const [subscriptionsState, profilesState] = await Promise.all([
          deps.subscriptionsRepository.loadState(),
          deps.profilesRepository.loadState()
        ]);
        const existing = subscriptionsState.subscriptions.find((item) => item.id === payload.subscriptionId);
        if (!existing) {
          return createErrorResponse(
            request.id,
            "subscription_not_found",
            `Subscription ${payload.subscriptionId} was not found.`,
          );
        }

        const result = await refreshSubscriptionEntry(existing, fetchText, parseImport);
        if (!result.profile) {
          const nextSubscriptionsState = {
            subscriptions: subscriptionsState.subscriptions.map((item) =>
              item.id === existing.id ? result.subscription : item,
            )
          };

          await deps.subscriptionsRepository.saveState(nextSubscriptionsState);

          return createErrorResponse(
            request.id,
            "subscription_refresh_failed",
            result.subscription.lastError ?? "Subscription refresh failed.",
          );
        }

        const nextProfilesState = upsertProfileState(
          profilesState,
          result.profile,
          profilesState.activeProfileId,
        );
        const nextSubscriptionsState = {
          subscriptions: subscriptionsState.subscriptions.map((item) =>
            item.id === existing.id ? result.subscription : item,
          )
        };

        await deps.profilesRepository.saveState(nextProfilesState);
        await deps.subscriptionsRepository.saveState(nextSubscriptionsState);
        await safelyNotifyProfilesChanged(onProfilesChanged, nextProfilesState);

        return createSuccessResponse(request.id, nextSubscriptionsState);
      }

      if (request.type === INTERNAL_REMOVE_SUBSCRIPTION) {
        const payload = request.payload as RemoveSubscriptionPayload;
        const [subscriptionsState, profilesState] = await Promise.all([
          deps.subscriptionsRepository.loadState(),
          deps.profilesRepository.loadState()
        ]);
        const existing = subscriptionsState.subscriptions.find((item) => item.id === payload.subscriptionId);
        if (!existing) {
          return createErrorResponse(
            request.id,
            "subscription_not_found",
            `Subscription ${payload.subscriptionId} was not found.`,
          );
        }

        const nextSubscriptionsState = {
          subscriptions: subscriptionsState.subscriptions.filter((item) => item.id !== existing.id)
        };
        const nextProfiles = profilesState.profiles.filter((profile) => profile.id !== existing.profileId);
        const nextProfilesState: ProfilesState = {
          profiles: nextProfiles,
          activeProfileId:
            profilesState.activeProfileId === existing.profileId
              ? nextProfiles[0]?.id ?? null
              : profilesState.activeProfileId
        };

        await deps.subscriptionsRepository.saveState(nextSubscriptionsState);
        await deps.profilesRepository.saveState(nextProfilesState);
        await safelyNotifyProfilesChanged(onProfilesChanged, nextProfilesState);

        return createSuccessResponse(request.id, nextSubscriptionsState);
      }

      return null;
    }
  };
}

async function fetchSubscriptionText(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Subscription request failed with status ${response.status}.`);
  }

  return response.text();
}

function createSubscriptionEntry(
  url: string,
  profileId: string,
  name: string,
  id?: string,
): SubscriptionEntry {
  const syncedAt = new Date().toISOString();

  return {
    id: id ?? `subscription_${globalThis.crypto?.randomUUID?.() ?? Date.now()}`,
    name,
    url,
    profileId,
    lastAttemptAt: syncedAt,
    lastUpdatedAt: syncedAt,
    lastError: null,
    lastErrorAt: null
  };
}

function deriveSubscriptionName(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname || url;
  } catch {
    return url;
  }
}

function withProfileIdentity(
  profile: ProxyProfile,
  profileId: string,
): ProxyProfile {
  return {
    ...profile,
    id: profileId
  };
}

function withRuntimeArtifacts(profile: ProxyProfile): ProxyProfile {
  return {
    ...profile,
    runtimeConfig: buildProfileRuntimeConfig(profile)
  };
}

function upsertProfileState(
  state: ProfilesState,
  profile: ProxyProfile,
  activeProfileId: string | null,
): ProfilesState {
  const nextProfiles = state.profiles.some((item) => item.id === profile.id)
    ? state.profiles.map((item) => (item.id === profile.id ? profile : item))
    : [...state.profiles, profile];

  return {
    profiles: nextProfiles,
    activeProfileId
  };
}

function upsertSubscriptionState(
  state: SubscriptionsState,
  subscription: SubscriptionEntry,
): SubscriptionsState {
  const existingIndex = state.subscriptions.findIndex(
    (item) => item.id === subscription.id || item.url === subscription.url,
  );

  if (existingIndex < 0) {
    return {
      subscriptions: [...state.subscriptions, subscription]
    };
  }

  return {
    subscriptions: state.subscriptions.map((item, index) =>
      index === existingIndex ? subscription : item,
    )
  };
}

interface RefreshSubscriptionResult {
  subscription: SubscriptionEntry;
  profile: ProxyProfile | null;
}

async function refreshSubscriptionEntry(
  subscription: SubscriptionEntry,
  fetchText: (url: string) => Promise<string>,
  parseImport: typeof parseImportedProfile,
): Promise<RefreshSubscriptionResult> {
  const attemptedAt = new Date().toISOString();

  try {
    const text = await fetchText(subscription.url);
    const parsedProfile = parseImport({
      content: text,
      sourceType: "subscription",
      name: subscription.name
    });

    return {
      subscription: {
        ...subscription,
        name: parsedProfile.name || subscription.name,
        lastAttemptAt: attemptedAt,
        lastUpdatedAt: attemptedAt,
        lastError: null,
        lastErrorAt: null
      },
      profile: withProfileIdentity(
        withRuntimeArtifacts({
          ...parsedProfile,
          rawContent: text
        }),
        subscription.profileId,
      )
    };
  } catch (error: unknown) {
    return {
      subscription: {
        ...subscription,
        lastAttemptAt: attemptedAt,
        lastError: error instanceof Error ? error.message : "Subscription refresh failed.",
        lastErrorAt: attemptedAt
      },
      profile: null
    };
  }
}

async function safelyNotifyProfilesChanged(
  callback: SubscriptionControllerDeps["onProfilesChanged"],
  state: ProfilesState,
): Promise<void> {
  if (!callback) {
    return;
  }

  try {
    await callback(state);
  } catch (error: unknown) {
    console.warn("ProxyEx subscription profile sync callback failed.", error);
  }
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
