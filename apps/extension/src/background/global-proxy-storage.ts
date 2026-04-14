export const GLOBAL_PROXY_STATE_STORAGE_KEY = "proxyex.globalProxyState";
export const DEFAULT_GLOBAL_PROXY_HOST = "127.0.0.1";
export const DEFAULT_GLOBAL_PROXY_PORT = 7892;

export interface PersistedGlobalProxyState {
  enabled: boolean;
  host: string;
  port: number;
}

export interface GlobalProxyStorageArea {
  get(keys: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export interface GlobalProxyStateRepository {
  loadState(): Promise<PersistedGlobalProxyState>;
  saveState(state: PersistedGlobalProxyState): Promise<void>;
}

interface ExtensionGlobal {
  browser?: {
    storage?: {
      local?: GlobalProxyStorageArea;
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

export function createInitialGlobalProxyState(): PersistedGlobalProxyState {
  return {
    enabled: false,
    host: DEFAULT_GLOBAL_PROXY_HOST,
    port: DEFAULT_GLOBAL_PROXY_PORT
  };
}

export function createGlobalProxyStateRepository(
  storageArea = resolveStorageArea(),
): GlobalProxyStateRepository {
  return {
    async loadState(): Promise<PersistedGlobalProxyState> {
      const stored = await storageArea.get(GLOBAL_PROXY_STATE_STORAGE_KEY);
      return normalizeStoredState(stored[GLOBAL_PROXY_STATE_STORAGE_KEY]);
    },
    async saveState(state: PersistedGlobalProxyState): Promise<void> {
      await storageArea.set({
        [GLOBAL_PROXY_STATE_STORAGE_KEY]: state
      });
    }
  };
}

function normalizeStoredState(candidate: unknown): PersistedGlobalProxyState {
  const initialState = createInitialGlobalProxyState();
  if (!candidate || typeof candidate !== "object") {
    return initialState;
  }

  const value = candidate as Partial<PersistedGlobalProxyState>;
  return {
    enabled: typeof value.enabled === "boolean" ? value.enabled : initialState.enabled,
    host: typeof value.host === "string" && value.host.length > 0 ? value.host : initialState.host,
    port:
      typeof value.port === "number" && Number.isInteger(value.port) && value.port > 0
        ? value.port
        : initialState.port
  };
}

function resolveStorageArea(): GlobalProxyStorageArea {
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
