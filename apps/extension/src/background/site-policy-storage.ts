import type { SitePolicyRule } from "@proxy-ex/contracts";

export const SITE_POLICY_STORAGE_KEY = "proxyex.sitePolicies";

export interface SitePolicyStorageArea {
  get(keys: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export interface SitePolicyStorageRepository {
  loadRules(): Promise<SitePolicyRule[]>;
  saveRules(rules: SitePolicyRule[]): Promise<void>;
}

interface ExtensionGlobal {
  browser?: {
    storage?: {
      local?: SitePolicyStorageArea;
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

export function createSitePolicyStorageRepository(
  storageArea = resolveStorageArea(),
): SitePolicyStorageRepository {
  return {
    async loadRules(): Promise<SitePolicyRule[]> {
      const stored = await storageArea.get(SITE_POLICY_STORAGE_KEY);
      const rules = stored[SITE_POLICY_STORAGE_KEY];
      return Array.isArray(rules) ? (rules as SitePolicyRule[]) : [];
    },
    async saveRules(rules: SitePolicyRule[]): Promise<void> {
      await storageArea.set({
        [SITE_POLICY_STORAGE_KEY]: rules
      });
    }
  };
}

function resolveStorageArea(): SitePolicyStorageArea {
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
