import type { NativeRequest, NativeResponse } from "@proxy-ex/contracts";

export const DEFAULT_NATIVE_HOST_NAME = "com.proxyex.nativehost";

export interface CompanionTransport {
  send<TResponse = unknown, TPayload = unknown>(
    request: NativeRequest<TPayload>,
  ): Promise<NativeResponse<TResponse>>;
}

export interface CompanionClient {
  request<TResponse = unknown, TPayload = unknown>(
    request: NativeRequest<TPayload>,
  ): Promise<NativeResponse<TResponse>>;
}

export interface CompanionClientOptions {
  transport?: CompanionTransport;
}

export function createCompanionClient(
  options: CompanionClientOptions = {},
): CompanionClient {
  const transport = options.transport ?? createNativeMessagingTransport();

  return {
    async request<TResponse = unknown, TPayload = unknown>(
      request: NativeRequest<TPayload>,
    ): Promise<NativeResponse<TResponse>> {
      if (!transport) {
        return createErrorResponse(
          request.id,
          "native_transport_unavailable",
          "Native messaging API is unavailable in the current context.",
        );
      }

      return transport.send<TResponse, TPayload>(request);
    }
  };
}

export function createNativeRequest<TPayload = unknown>(
  type: string,
  payload: TPayload,
): NativeRequest<TPayload> {
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `req_${Date.now()}`,
    type,
    payload
  };
}

interface BrowserRuntimeApi {
  sendNativeMessage?: (
    application: string,
    message: unknown,
  ) => Promise<unknown>;
}

interface ChromeRuntimeApi {
  lastError?: {
    message?: string;
  };
  sendNativeMessage?: (
    application: string,
    message: unknown,
    callback: (response?: unknown) => void,
  ) => void;
}

interface ExtensionGlobal {
  browser?: {
    runtime?: BrowserRuntimeApi;
  };
  chrome?: {
    runtime?: ChromeRuntimeApi;
  };
}

export function createNativeMessagingTransport(
  hostName = DEFAULT_NATIVE_HOST_NAME,
): CompanionTransport | null {
  const extensionGlobal = globalThis as typeof globalThis & ExtensionGlobal;
  const browserRuntime = extensionGlobal.browser?.runtime;
  const chromeRuntime = extensionGlobal.chrome?.runtime;

  if (browserRuntime?.sendNativeMessage) {
    const sendNativeMessage = browserRuntime.sendNativeMessage.bind(browserRuntime);

    return {
      async send<TResponse = unknown, TPayload = unknown>(
        request: NativeRequest<TPayload>,
      ): Promise<NativeResponse<TResponse>> {
        try {
          const response = await sendNativeMessage(hostName, request);
          return normalizeResponse<TResponse>(request.id, response);
        } catch (error: unknown) {
          return createErrorResponse(
            request.id,
            "native_transport_failed",
            error instanceof Error ? error.message : "Native messaging request failed.",
          );
        }
      }
    };
  }

  if (chromeRuntime?.sendNativeMessage) {
    const sendNativeMessage = chromeRuntime.sendNativeMessage.bind(chromeRuntime);

    return {
      async send<TResponse = unknown, TPayload = unknown>(
        request: NativeRequest<TPayload>,
      ): Promise<NativeResponse<TResponse>> {
        try {
          const response = await new Promise<unknown>((resolve, reject) => {
            sendNativeMessage(hostName, request, (nativeResponse) => {
              if (chromeRuntime.lastError) {
                reject(new Error(chromeRuntime.lastError.message ?? "Native messaging failed."));
                return;
              }

              resolve(nativeResponse);
            });
          });

          return normalizeResponse<TResponse>(request.id, response);
        } catch (error: unknown) {
          return createErrorResponse(
            request.id,
            "native_transport_failed",
            error instanceof Error ? error.message : "Native messaging request failed.",
          );
        }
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
    "invalid_native_response",
    "Native host returned an invalid response payload.",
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
