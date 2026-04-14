import type { NativeRequest, NativeResponse, ProxyProfile } from "@proxy-ex/contracts";

import { parseImportedProfile } from "../features/profiles/profile-parser";
import { buildProfileRuntimeConfig } from "../features/profiles/profile-runtime-config";
import type { ProfilesRepository } from "../features/profiles/profile-storage";
import type {
  ActivateProfilePayload,
  ImportProfilePayload,
  ProfilesState
} from "../types/profile-management";
import {
  INTERNAL_ACTIVATE_PROFILE,
  INTERNAL_IMPORT_PROFILE,
  INTERNAL_LIST_PROFILES
} from "../types/profile-management";

export {
  INTERNAL_ACTIVATE_PROFILE,
  INTERNAL_IMPORT_PROFILE,
  INTERNAL_LIST_PROFILES
} from "../types/profile-management";

export interface ProfileController {
  handleRequest(request: NativeRequest<unknown>): Promise<NativeResponse<ProfilesState> | null>;
}

export interface ProfileControllerDeps {
  repository: Pick<ProfilesRepository, "loadState" | "saveState">;
  parseImport?: typeof parseImportedProfile;
  onProfilesChanged?: (state: ProfilesState) => Promise<void> | void;
}

export function createProfileController(
  deps: ProfileControllerDeps,
): ProfileController {
  const parseImport = deps.parseImport ?? parseImportedProfile;
  const onProfilesChanged = deps.onProfilesChanged;

  return {
    async handleRequest(
      request: NativeRequest<unknown>,
    ): Promise<NativeResponse<ProfilesState> | null> {
      if (request.type === INTERNAL_LIST_PROFILES) {
        return createSuccessResponse(request.id, await deps.repository.loadState());
      }

      if (request.type === INTERNAL_IMPORT_PROFILE) {
        try {
          const payload = request.payload as ImportProfilePayload;
          const nextProfile = withRuntimeArtifacts({
            ...parseImport(payload),
            rawContent: payload.content
          });
          const currentState = await deps.repository.loadState();
          const nextState: ProfilesState = {
            profiles: [...currentState.profiles, nextProfile],
            activeProfileId: nextProfile.id
          };

          await deps.repository.saveState(nextState);
          await safelyNotifyProfilesChanged(onProfilesChanged, nextState);
          return createSuccessResponse(request.id, nextState);
        } catch (error: unknown) {
          return createErrorResponse(
            request.id,
            "profile_import_failed",
            error instanceof Error ? error.message : "Profile import failed.",
          );
        }
      }

      if (request.type === INTERNAL_ACTIVATE_PROFILE) {
        const payload = request.payload as ActivateProfilePayload;
        const currentState = await deps.repository.loadState();
        const exists = currentState.profiles.some((profile) => profile.id === payload.profileId);
        if (!exists) {
          return createErrorResponse(
            request.id,
            "profile_not_found",
            `Profile ${payload.profileId} was not found.`,
          );
        }

        const nextState: ProfilesState = {
          profiles: currentState.profiles,
          activeProfileId: payload.profileId
        };

        await deps.repository.saveState(nextState);
        await safelyNotifyProfilesChanged(onProfilesChanged, nextState);
        return createSuccessResponse(request.id, nextState);
      }

      return null;
    }
  };
}

function withRuntimeArtifacts(profile: ProxyProfile): ProxyProfile {
  return {
    ...profile,
    runtimeConfig: buildProfileRuntimeConfig(profile)
  };
}

async function safelyNotifyProfilesChanged(
  callback: ProfileControllerDeps["onProfilesChanged"],
  state: ProfilesState,
): Promise<void> {
  if (!callback) {
    return;
  }

  try {
    await callback(state);
  } catch (error: unknown) {
    console.warn("ProxyEx profile sync callback failed.", error);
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
