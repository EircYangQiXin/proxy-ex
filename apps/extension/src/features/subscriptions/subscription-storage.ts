import type {
  SubscriptionEntry,
  SubscriptionsState
} from "../../types/subscription-management";

export const SUBSCRIPTIONS_STORAGE_KEY = "proxyex.subscriptionsState";

export interface SubscriptionsStorageArea {
  get(keys: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export interface SubscriptionsRepository {
  loadState(): Promise<SubscriptionsState>;
  saveState(state: SubscriptionsState): Promise<void>;
}

interface ExtensionGlobal {
  browser?: {
    storage?: {
      local?: SubscriptionsStorageArea;
    };
  };
  chrome?: {
    storage?: {
      local?: {
        get(
          keys: string,
          callback: (items: Record<string, unknown>) => void,
        ): void;
        set(
          items: Record<string, unknown>,
          callback?: () => void,
        ): void;
      };
    };
  };
}

export function createSubscriptionsState(): SubscriptionsState {
  return {
    subscriptions: []
  };
}

export function createSubscriptionsRepository(
  storageArea = resolveStorageArea(),
): SubscriptionsRepository {
  return {
    async loadState(): Promise<SubscriptionsState> {
      const stored = await storageArea.get(SUBSCRIPTIONS_STORAGE_KEY);
      return normalizeSubscriptionsState(stored[SUBSCRIPTIONS_STORAGE_KEY]);
    },
    async saveState(state: SubscriptionsState): Promise<void> {
      await storageArea.set({
        [SUBSCRIPTIONS_STORAGE_KEY]: state
      });
    }
  };
}

function normalizeSubscriptionsState(candidate: unknown): SubscriptionsState {
  if (!candidate || typeof candidate !== "object") {
    return createSubscriptionsState();
  }

  const value = candidate as Partial<SubscriptionsState>;
  return {
    subscriptions: Array.isArray(value.subscriptions)
      ? value.subscriptions
          .map((subscription) => normalizeSubscriptionEntry(subscription))
          .filter((subscription): subscription is SubscriptionEntry => subscription !== null)
      : []
  };
}

function normalizeSubscriptionEntry(candidate: unknown): SubscriptionEntry | null {
  if (!candidate || typeof candidate !== "object") {
    return null;
  }

  const value = candidate as Partial<SubscriptionEntry>;
  if (
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    typeof value.url !== "string" ||
    typeof value.profileId !== "string"
  ) {
    return null;
  }

  const lastUpdatedAt = toNullableString(value.lastUpdatedAt);
  const lastAttemptAt = toNullableString(value.lastAttemptAt) ?? lastUpdatedAt;
  const lastError = toNullableString(value.lastError);

  return {
    id: value.id,
    name: value.name,
    url: value.url,
    profileId: value.profileId,
    lastAttemptAt,
    lastUpdatedAt,
    lastError,
    lastErrorAt:
      toNullableString(value.lastErrorAt) ??
      (lastError ? lastAttemptAt ?? lastUpdatedAt : null)
  };
}

function toNullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function resolveStorageArea(): SubscriptionsStorageArea {
  const extensionGlobal = globalThis as typeof globalThis & ExtensionGlobal;
  const browserStorage = extensionGlobal.browser?.storage?.local;
  if (browserStorage) {
    return browserStorage;
  }

  const chromeStorage = extensionGlobal.chrome?.storage?.local;
  if (!chromeStorage) {
    throw new Error("Extension storage.local API is unavailable.");
  }

  return {
    get(keys: string): Promise<Record<string, unknown>> {
      return new Promise((resolve) => {
        chromeStorage.get(keys, resolve);
      });
    },
    set(items: Record<string, unknown>): Promise<void> {
      return new Promise((resolve) => {
        chromeStorage.set(items, () => resolve());
      });
    }
  };
}
