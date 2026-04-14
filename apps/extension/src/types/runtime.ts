import type { RuntimeStatus } from "@proxy-ex/contracts";
import type { ExtensionRuntimeState } from "./extension-control";

export type RuntimeHealth = "idle" | "ready" | "degraded";

export interface RuntimeSnapshot {
  health: RuntimeHealth;
  proxyEnabled: boolean;
  activeSiteHost: string | null;
  runtimeStatus: RuntimeStatus | null;
  extensionRuntime: ExtensionRuntimeState | null;
  lastSyncAt: string | null;
}

export interface RuntimeStore {
  getState(): RuntimeSnapshot;
  setState(patch: Partial<RuntimeSnapshot>): RuntimeSnapshot;
  subscribe(listener: (snapshot: RuntimeSnapshot) => void): () => void;
}
