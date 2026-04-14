import type { NativeRequest, NativeResponse } from "@proxy-ex/contracts";

import { createNativeRequest } from "./companion";
import { createExtensionRuntimeBridge } from "./runtime-bridge";
import type {
  AddSubscriptionPayload,
  PreviewSubscriptionPayload,
  RefreshAllSubscriptionsPayload,
  RefreshSubscriptionPayload,
  RemoveSubscriptionPayload,
  SubscriptionPreviewResult,
  SubscriptionsState
} from "../types/subscription-management";
import {
  INTERNAL_ADD_SUBSCRIPTION,
  INTERNAL_LIST_SUBSCRIPTIONS,
  INTERNAL_PREVIEW_SUBSCRIPTION,
  INTERNAL_REFRESH_ALL_SUBSCRIPTIONS,
  INTERNAL_REFRESH_SUBSCRIPTION,
  INTERNAL_REMOVE_SUBSCRIPTION
} from "../types/subscription-management";

export function createListSubscriptionsRequest(): NativeRequest<Record<string, never>> {
  return createNativeRequest(INTERNAL_LIST_SUBSCRIPTIONS, {});
}

export function createAddSubscriptionRequest(
  payload: AddSubscriptionPayload,
): NativeRequest<AddSubscriptionPayload> {
  return createNativeRequest(INTERNAL_ADD_SUBSCRIPTION, payload);
}

export function createPreviewSubscriptionRequest(
  payload: PreviewSubscriptionPayload,
): NativeRequest<PreviewSubscriptionPayload> {
  return createNativeRequest(INTERNAL_PREVIEW_SUBSCRIPTION, payload);
}

export function createRefreshSubscriptionRequest(
  payload: RefreshSubscriptionPayload,
): NativeRequest<RefreshSubscriptionPayload> {
  return createNativeRequest(INTERNAL_REFRESH_SUBSCRIPTION, payload);
}

export function createRefreshAllSubscriptionsRequest(
  payload: RefreshAllSubscriptionsPayload = {},
): NativeRequest<RefreshAllSubscriptionsPayload> {
  return createNativeRequest(INTERNAL_REFRESH_ALL_SUBSCRIPTIONS, payload);
}

export function createRemoveSubscriptionRequest(
  payload: RemoveSubscriptionPayload,
): NativeRequest<RemoveSubscriptionPayload> {
  return createNativeRequest(INTERNAL_REMOVE_SUBSCRIPTION, payload);
}

export async function requestSubscriptionsState(): Promise<NativeResponse<SubscriptionsState>> {
  return createExtensionRuntimeBridge().request<SubscriptionsState>(createListSubscriptionsRequest());
}

export async function addSubscription(
  payload: AddSubscriptionPayload,
): Promise<NativeResponse<SubscriptionsState>> {
  return createExtensionRuntimeBridge().request<SubscriptionsState>(createAddSubscriptionRequest(payload));
}

export async function previewSubscription(
  payload: PreviewSubscriptionPayload,
): Promise<NativeResponse<SubscriptionPreviewResult>> {
  return createExtensionRuntimeBridge().request<SubscriptionPreviewResult>(
    createPreviewSubscriptionRequest(payload),
  );
}

export async function refreshSubscription(
  payload: RefreshSubscriptionPayload,
): Promise<NativeResponse<SubscriptionsState>> {
  return createExtensionRuntimeBridge().request<SubscriptionsState>(createRefreshSubscriptionRequest(payload));
}

export async function refreshAllSubscriptions(
  payload: RefreshAllSubscriptionsPayload = {},
): Promise<NativeResponse<SubscriptionsState>> {
  return createExtensionRuntimeBridge().request<SubscriptionsState>(
    createRefreshAllSubscriptionsRequest(payload),
  );
}

export async function removeSubscription(
  payload: RemoveSubscriptionPayload,
): Promise<NativeResponse<SubscriptionsState>> {
  return createExtensionRuntimeBridge().request<SubscriptionsState>(createRemoveSubscriptionRequest(payload));
}
