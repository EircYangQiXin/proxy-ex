import type { NativeRequest, NativeResponse, SitePolicyRule } from "@proxy-ex/contracts";

import { createNativeRequest } from "./companion";
import { createExtensionRuntimeBridge } from "./runtime-bridge";
import type {
  RemoveSitePolicyPayload,
  UpsertSitePolicyPayload
} from "../types/site-policy-control";
import {
  INTERNAL_LIST_SITE_POLICIES,
  INTERNAL_REMOVE_SITE_POLICY,
  INTERNAL_UPSERT_SITE_POLICY
} from "../types/site-policy-control";

export function createListSitePoliciesRequest(): NativeRequest<Record<string, never>> {
  return createNativeRequest(INTERNAL_LIST_SITE_POLICIES, {});
}

export function createUpsertSitePolicyRequest(
  payload: UpsertSitePolicyPayload,
): NativeRequest<UpsertSitePolicyPayload> {
  return createNativeRequest(INTERNAL_UPSERT_SITE_POLICY, payload);
}

export function createRemoveSitePolicyRequest(
  payload: RemoveSitePolicyPayload,
): NativeRequest<RemoveSitePolicyPayload> {
  return createNativeRequest(INTERNAL_REMOVE_SITE_POLICY, payload);
}

export async function requestSitePolicies(): Promise<NativeResponse<SitePolicyRule[]>> {
  return createExtensionRuntimeBridge().request<SitePolicyRule[]>(createListSitePoliciesRequest());
}

export async function upsertSitePolicy(
  payload: UpsertSitePolicyPayload,
): Promise<NativeResponse<SitePolicyRule[]>> {
  return createExtensionRuntimeBridge().request<SitePolicyRule[]>(createUpsertSitePolicyRequest(payload));
}

export async function removeSitePolicy(
  payload: RemoveSitePolicyPayload,
): Promise<NativeResponse<SitePolicyRule[]>> {
  return createExtensionRuntimeBridge().request<SitePolicyRule[]>(createRemoveSitePolicyRequest(payload));
}
