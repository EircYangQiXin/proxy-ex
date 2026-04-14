export const INTERNAL_LIST_SUBSCRIPTIONS = "proxyex.subscription.list";
export const INTERNAL_ADD_SUBSCRIPTION = "proxyex.subscription.add";
export const INTERNAL_PREVIEW_SUBSCRIPTION = "proxyex.subscription.preview";
export const INTERNAL_REFRESH_SUBSCRIPTION = "proxyex.subscription.refresh";
export const INTERNAL_REFRESH_ALL_SUBSCRIPTIONS = "proxyex.subscription.refreshAll";
export const INTERNAL_REMOVE_SUBSCRIPTION = "proxyex.subscription.remove";

export interface SubscriptionEntry {
  id: string;
  name: string;
  url: string;
  profileId: string;
  lastAttemptAt: string | null;
  lastUpdatedAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
}

export interface SubscriptionsState {
  subscriptions: SubscriptionEntry[];
}

export interface AddSubscriptionPayload {
  url: string;
  name?: string;
}

export interface PreviewSubscriptionPayload {
  url: string;
}

export interface SubscriptionPreviewResult {
  url: string;
  content: string;
  fetchedAt: string;
}

export interface RefreshSubscriptionPayload {
  subscriptionId: string;
}

export interface RefreshAllSubscriptionsPayload {
  force?: boolean;
}

export interface RemoveSubscriptionPayload {
  subscriptionId: string;
}
