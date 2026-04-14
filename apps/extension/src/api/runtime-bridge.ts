import type { NativeRequest, NativeResponse, RuntimeStatus } from "@proxy-ex/contracts";

import { createNativeRequest } from "./companion";
import type { ExtensionRuntimeState, GlobalProxyMutationPayload } from "../types/extension-control";
import {
  INTERNAL_DISABLE_GLOBAL_PROXY,
  INTERNAL_ENABLE_GLOBAL_PROXY,
  INTERNAL_GET_RUNTIME_STATE,
  INTERNAL_START_MIHOMO,
  INTERNAL_STOP_MIHOMO
} from "../types/extension-control";

export interface ExtensionRuntimeBridgeTransport {
  sendMessage(request: NativeRequest<unknown>): Promise<unknown>;
}

export interface ExtensionRuntimeBridge {
  request<TResponse = unknown>(
    request: NativeRequest<unknown>,
  ): Promise<NativeResponse<TResponse>>;
}

interface BrowserRuntimeApi {
  sendMessage?: (message: unknown) => Promise<unknown>;
}

interface ChromeRuntimeApi {
  lastError?: {
    message?: string;
  };
  sendMessage?: (message: unknown, callback: (response?: unknown) => void) => void;
}

interface ExtensionGlobal {
  browser?: {
    runtime?: BrowserRuntimeApi;
  };
  chrome?: {
    runtime?: ChromeRuntimeApi;
  };
}

export function createExtensionRuntimeBridge(
  transport?: ExtensionRuntimeBridgeTransport,
): ExtensionRuntimeBridge {
  const resolvedTransport = transport ?? createRuntimeBridgeTransport();

  return {
    async request<TResponse = unknown>(
      request: NativeRequest<unknown>,
    ): Promise<NativeResponse<TResponse>> {
      if (!resolvedTransport) {
        return createErrorResponse(
          request.id,
          "runtime_bridge_unavailable",
          "Extension runtime messaging API is unavailable.",
        );
      }

      try {
        const response = await resolvedTransport.sendMessage(request);
        return normalizeResponse<TResponse>(request.id, response);
      } catch (error: unknown) {
        return createErrorResponse(
          request.id,
          "runtime_bridge_failed",
          error instanceof Error ? error.message : "Extension runtime messaging failed.",
        );
      }
    }
  };
}

export function createPingRequest(): NativeRequest<Record<string, never>> {
  return createNativeRequest("ping", {});
}

export function createRuntimeStatusRequest(): NativeRequest<Record<string, never>> {
  return createNativeRequest("runtime.status", {});
}

export function createExtensionRuntimeStateRequest(): NativeRequest<Record<string, never>> {
  return createNativeRequest(INTERNAL_GET_RUNTIME_STATE, {});
}

export function createEnableGlobalProxyRequest(
  payload: GlobalProxyMutationPayload,
): NativeRequest<GlobalProxyMutationPayload> {
  return createNativeRequest(INTERNAL_ENABLE_GLOBAL_PROXY, payload);
}

export function createDisableGlobalProxyRequest(): NativeRequest<Record<string, never>> {
  return createNativeRequest(INTERNAL_DISABLE_GLOBAL_PROXY, {});
}

export function createStartMihomoRequest(): NativeRequest<Record<string, never>> {
  return createNativeRequest(INTERNAL_START_MIHOMO, {});
}

export function createStopMihomoRequest(): NativeRequest<Record<string, never>> {
  return createNativeRequest(INTERNAL_STOP_MIHOMO, {});
}

export async function requestRuntimeStatus(
  bridge = createExtensionRuntimeBridge(),
): Promise<NativeResponse<RuntimeStatus>> {
  return bridge.request<RuntimeStatus>(createRuntimeStatusRequest());
}

export async function requestExtensionRuntimeState(
  bridge = createExtensionRuntimeBridge(),
): Promise<NativeResponse<ExtensionRuntimeState>> {
  return bridge.request<ExtensionRuntimeState>(createExtensionRuntimeStateRequest());
}

export async function enableGlobalProxy(
  payload: GlobalProxyMutationPayload,
  bridge = createExtensionRuntimeBridge(),
): Promise<NativeResponse<ExtensionRuntimeState>> {
  return bridge.request<ExtensionRuntimeState>(createEnableGlobalProxyRequest(payload));
}

export async function disableGlobalProxy(
  bridge = createExtensionRuntimeBridge(),
): Promise<NativeResponse<ExtensionRuntimeState>> {
  return bridge.request<ExtensionRuntimeState>(createDisableGlobalProxyRequest());
}

export async function startMihomo(
  bridge = createExtensionRuntimeBridge(),
): Promise<NativeResponse<ExtensionRuntimeState>> {
  return bridge.request<ExtensionRuntimeState>(createStartMihomoRequest());
}

export async function stopMihomo(
  bridge = createExtensionRuntimeBridge(),
): Promise<NativeResponse<ExtensionRuntimeState>> {
  return bridge.request<ExtensionRuntimeState>(createStopMihomoRequest());
}

function createRuntimeBridgeTransport(): ExtensionRuntimeBridgeTransport | null {
  const extensionGlobal = globalThis as typeof globalThis & ExtensionGlobal;
  const browserRuntime = extensionGlobal.browser?.runtime;
  const chromeRuntime = extensionGlobal.chrome?.runtime;

  if (browserRuntime?.sendMessage) {
    const sendMessage = browserRuntime.sendMessage.bind(browserRuntime);
    return {
      async sendMessage(request: NativeRequest<unknown>): Promise<unknown> {
        return sendMessage(request);
      }
    };
  }

  if (chromeRuntime?.sendMessage) {
    const sendMessage = chromeRuntime.sendMessage.bind(chromeRuntime);
    return {
      async sendMessage(request: NativeRequest<unknown>): Promise<unknown> {
        return new Promise<unknown>((resolve, reject) => {
          sendMessage(request, (response) => {
            if (chromeRuntime.lastError) {
              reject(
                new Error(chromeRuntime.lastError.message ?? "Extension runtime messaging failed."),
              );
              return;
            }

            resolve(response);
          });
        });
      }
    };
  }

  return null;
}

function normalizeResponse<TResponse>(
  requestId: string,
  response: unknown,
): NativeResponse<TResponse> {
  if (response && typeof response === "object" && "ok" in response) {
    return response as NativeResponse<TResponse>;
  }

  return createErrorResponse(
    requestId,
    "invalid_runtime_response",
    "Background returned an invalid response payload.",
  );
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
