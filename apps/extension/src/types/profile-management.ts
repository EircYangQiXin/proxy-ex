import type { ProfileSourceType, ProxyProfile } from "@proxy-ex/contracts";

export const INTERNAL_LIST_PROFILES = "proxyex.profile.list";
export const INTERNAL_IMPORT_PROFILE = "proxyex.profile.import";
export const INTERNAL_ACTIVATE_PROFILE = "proxyex.profile.activate";

export interface ImportProfilePayload {
  content: string;
  sourceType: ProfileSourceType;
  name?: string;
}

export interface ActivateProfilePayload {
  profileId: string;
}

export interface ProfilesState {
  profiles: ProxyProfile[];
  activeProfileId: string | null;
}
