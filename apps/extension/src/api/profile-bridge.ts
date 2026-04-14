import type { NativeRequest, NativeResponse } from "@proxy-ex/contracts";

import { createNativeRequest } from "./companion";
import { createExtensionRuntimeBridge } from "./runtime-bridge";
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

export function createListProfilesRequest(): NativeRequest<Record<string, never>> {
  return createNativeRequest(INTERNAL_LIST_PROFILES, {});
}

export function createImportProfileRequest(
  payload: ImportProfilePayload,
): NativeRequest<ImportProfilePayload> {
  return createNativeRequest(INTERNAL_IMPORT_PROFILE, payload);
}

export function createActivateProfileRequest(
  payload: ActivateProfilePayload,
): NativeRequest<ActivateProfilePayload> {
  return createNativeRequest(INTERNAL_ACTIVATE_PROFILE, payload);
}

export async function requestProfilesState(): Promise<NativeResponse<ProfilesState>> {
  return createExtensionRuntimeBridge().request<ProfilesState>(createListProfilesRequest());
}

export async function importProfile(
  payload: ImportProfilePayload,
): Promise<NativeResponse<ProfilesState>> {
  return createExtensionRuntimeBridge().request<ProfilesState>(createImportProfileRequest(payload));
}

export async function activateProfile(
  payload: ActivateProfilePayload,
): Promise<NativeResponse<ProfilesState>> {
  return createExtensionRuntimeBridge().request<ProfilesState>(createActivateProfileRequest(payload));
}
