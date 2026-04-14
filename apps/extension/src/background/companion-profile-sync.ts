import type { ProxyProfile } from "@proxy-ex/contracts";

import { createNativeRequest } from "../api/companion";
import type { CompanionClient } from "../api/companion";
import type { ProfilesRepository } from "../features/profiles/profile-storage";
import type { ProfilesState } from "../types/profile-management";

export const COMPANION_SYNC_PROFILES = "profiles.sync";

export interface CompanionProfilesSyncPayload {
  profiles: ProxyProfile[];
  activeProfileId: string | null;
}

export interface CompanionProfilesSyncResult {
  profileCount: number;
  activeProfileId?: string;
}

export interface CompanionProfilesSynchronizer {
  syncState(state: ProfilesState): Promise<boolean>;
  syncStoredState(): Promise<boolean>;
}

export interface CompanionProfilesSynchronizerDeps {
  companionClient: Pick<CompanionClient, "request">;
  profilesRepository: Pick<ProfilesRepository, "loadState">;
}

export function createCompanionProfilesSynchronizer(
  deps: CompanionProfilesSynchronizerDeps,
): CompanionProfilesSynchronizer {
  async function syncState(state: ProfilesState): Promise<boolean> {
    const response = await deps.companionClient.request<CompanionProfilesSyncResult>(
      createNativeRequest<CompanionProfilesSyncPayload>(COMPANION_SYNC_PROFILES, {
        profiles: state.profiles,
        activeProfileId: state.activeProfileId
      }),
    );

    return response.ok;
  }

  return {
    syncState,
    async syncStoredState(): Promise<boolean> {
      return syncState(await deps.profilesRepository.loadState());
    }
  };
}
