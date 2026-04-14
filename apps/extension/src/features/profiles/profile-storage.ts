import type { ProxyProfile } from "@proxy-ex/contracts";

import type { ProfilesState } from "../../types/profile-management";

export const PROFILES_STORAGE_KEY = "proxyex.profilesState";

export interface ProfilesStorageArea {
  get(keys: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export interface ProfilesRepository {
  loadState(): Promise<ProfilesState>;
  saveState(state: ProfilesState): Promise<void>;
}

interface ExtensionGlobal {
  browser?: {
    storage?: {
      local?: ProfilesStorageArea;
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

export function createProfilesState(): ProfilesState {
  return {
    profiles: [],
    activeProfileId: null
  };
}

export function createProfilesRepository(
  storageArea = resolveStorageArea(),
): ProfilesRepository {
  return {
    async loadState(): Promise<ProfilesState> {
      const stored = await storageArea.get(PROFILES_STORAGE_KEY);
      return normalizeProfilesState(stored[PROFILES_STORAGE_KEY]);
    },
    async saveState(state: ProfilesState): Promise<void> {
      await storageArea.set({
        [PROFILES_STORAGE_KEY]: state
      });
    }
  };
}

export function getActiveProfile(
  state: ProfilesState,
): ProxyProfile | null {
  return state.profiles.find((profile) => profile.id === state.activeProfileId) ?? null;
}

function normalizeProfilesState(candidate: unknown): ProfilesState {
  if (!candidate || typeof candidate !== "object") {
    return createProfilesState();
  }

  const value = candidate as Partial<ProfilesState>;
  return {
    profiles: Array.isArray(value.profiles) ? (value.profiles as ProxyProfile[]) : [],
    activeProfileId: typeof value.activeProfileId === "string" ? value.activeProfileId : null
  };
}

function resolveStorageArea(): ProfilesStorageArea {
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
