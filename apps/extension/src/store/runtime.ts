import type { RuntimeSnapshot, RuntimeStore } from "../types/runtime";

export function createInitialRuntimeState(): RuntimeSnapshot {
  return {
    health: "idle",
    proxyEnabled: false,
    activeSiteHost: null,
    runtimeStatus: null,
    extensionRuntime: null,
    lastSyncAt: null
  };
}

export function createRuntimeStore(
  initialState: Partial<RuntimeSnapshot> = {},
): RuntimeStore {
  let state: RuntimeSnapshot = {
    ...createInitialRuntimeState(),
    ...initialState
  };

  const listeners = new Set<(snapshot: RuntimeSnapshot) => void>();

  return {
    getState() {
      return state;
    },
    setState(patch) {
      state = { ...state, ...patch };
      listeners.forEach((listener) => listener(state));
      return state;
    },
    subscribe(listener) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    }
  };
}
