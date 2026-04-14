import type { NativeRequest, NativeResponse } from "@proxy-ex/contracts";
import { defineBackground } from "wxt/utils/define-background";

import { createBrowserProxyAdapter } from "../src/api/browser-proxy";
import { createCompanionClient, createNativeRequest } from "../src/api/companion";
import { createProfilesRepository } from "../src/features/profiles/profile-storage";
import { createSubscriptionsRepository } from "../src/features/subscriptions/subscription-storage";
import { createCompanionProfilesSynchronizer } from "../src/background/companion-profile-sync";
import { createGlobalProxyStateRepository } from "../src/background/global-proxy-storage";
import { removeAllContextMenus } from "../src/background/context-menus";
import { createProfileController } from "../src/background/profile-controller";
import { createProxyRuntimeController } from "../src/background/runtime-controller";
import { createSitePolicyController } from "../src/background/site-policy-controller";
import { createSubscriptionController } from "../src/background/subscription-controller";
import {
  SITE_POLICY_MENU_DIRECT,
  SITE_POLICY_MENU_PROXY,
  SITE_POLICY_MENU_REMOVE,
  handleSitePolicyMenuAction
} from "../src/background/site-policy";
import { createSitePolicyStorageRepository } from "../src/background/site-policy-storage";

const extensionGlobal = globalThis as typeof globalThis & {
  browser?: {
    action?: {
      onClicked?: {
        addListener: (listener: () => void | Promise<void>) => void;
      };
    };
    contextMenus?: {
      removeAll?: () => void | Promise<void>;
      create?: (options: Record<string, unknown>) => void;
      onClicked?: {
        addListener: (
          listener: (info: Record<string, unknown>, tab?: { url?: string }) => void | Promise<void>,
        ) => void;
      };
    };
    runtime?: {
      lastError?: {
        message?: string;
      } | null;
      onInstalled?: { addListener: (listener: () => void | Promise<void>) => void };
      openOptionsPage?: ((callback: () => void) => void) | (() => Promise<void> | void);
      onStartup?: { addListener: (listener: () => void | Promise<void>) => void };
      onMessage?: {
        addListener: (
          listener: (
            message: unknown,
            sender: unknown,
            sendResponse: (response?: unknown) => void,
          ) => boolean | void,
        ) => void;
      };
    };
  };
  chrome?: {
    action?: {
      onClicked?: {
        addListener: (listener: () => void | Promise<void>) => void;
      };
    };
    contextMenus?: {
      removeAll?: (callback?: () => void) => void;
      create?: (options: Record<string, unknown>) => void;
      onClicked?: {
        addListener: (
          listener: (info: Record<string, unknown>, tab?: { url?: string }) => void | Promise<void>,
        ) => void;
      };
    };
    runtime?: {
      lastError?: {
        message?: string;
      } | null;
      onInstalled?: { addListener: (listener: () => void | Promise<void>) => void };
      openOptionsPage?: ((callback: () => void) => void) | (() => Promise<void> | void);
      onStartup?: { addListener: (listener: () => void | Promise<void>) => void };
      onMessage?: {
        addListener: (
          listener: (
            message: unknown,
            sender: unknown,
            sendResponse: (response?: unknown) => void,
          ) => boolean | void,
        ) => void;
      };
    };
  };
};

const browserApi = extensionGlobal.browser ?? extensionGlobal.chrome;
const proxyAdapter = createBrowserProxyAdapter();
const companionClient = createCompanionClient();
const companionProfilesSynchronizer = createCompanionProfilesSynchronizer({
  companionClient,
  profilesRepository: {
    loadState: () => getProfilesRepository().loadState()
  }
});
let sitePolicyRepository: ReturnType<typeof createSitePolicyStorageRepository> | null = null;
let globalProxyRepository: ReturnType<typeof createGlobalProxyStateRepository> | null = null;
let profilesRepository: ReturnType<typeof createProfilesRepository> | null = null;
let subscriptionsRepository: ReturnType<typeof createSubscriptionsRepository> | null = null;
const sitePolicyController = createSitePolicyController({
  repository: {
    loadRules: () => getSitePolicyRepository().loadRules(),
    saveRules: (rules) => getSitePolicyRepository().saveRules(rules)
  },
  proxyAdapter
});
const profileController = createProfileController({
  onProfilesChanged: async (state) => {
    await companionProfilesSynchronizer.syncState(state);
  },
  repository: {
    loadState: () => getProfilesRepository().loadState(),
    saveState: (state) => getProfilesRepository().saveState(state)
  }
});
const subscriptionController = createSubscriptionController({
  onProfilesChanged: async (state) => {
    await companionProfilesSynchronizer.syncState(state);
  },
  subscriptionsRepository: {
    loadState: () => getSubscriptionsRepository().loadState(),
    saveState: (state) => getSubscriptionsRepository().saveState(state)
  },
  profilesRepository: {
    loadState: () => getProfilesRepository().loadState(),
    saveState: (state) => getProfilesRepository().saveState(state)
  }
});
const runtimeController = createProxyRuntimeController({
  proxyAdapter,
  companionClient,
  sitePolicyRepository: {
    loadRules: () => getSitePolicyRepository().loadRules()
  },
  globalProxyRepository: {
    loadState: () => getGlobalProxyRepository().loadState(),
    saveState: (state) => getGlobalProxyRepository().saveState(state)
  },
  profileRepository: {
    loadState: () => getProfilesRepository().loadState()
  },
  subscriptionsRepository: {
    loadState: () => getSubscriptionsRepository().loadState()
  }
});
let backgroundReady: Promise<void> | null = null;

async function registerSiteMenus(): Promise<void> {
  if (!browserApi?.contextMenus) {
    return;
  }

  await maybeRemoveAllMenus();

  browserApi.contextMenus.create?.({
    id: SITE_POLICY_MENU_PROXY,
    title: "通过 ProxyEx 代理此网站",
    contexts: ["page"]
  });

  browserApi.contextMenus.create?.({
    id: SITE_POLICY_MENU_DIRECT,
    title: "对此网站直连",
    contexts: ["page"]
  });

  browserApi.contextMenus.create?.({
    id: SITE_POLICY_MENU_REMOVE,
    title: "移除此网站规则",
    contexts: ["page"]
  });
}

async function maybeRemoveAllMenus(): Promise<void> {
  if (!browserApi?.contextMenus) {
    return;
  }

  await removeAllContextMenus(browserApi.contextMenus);
}

async function warmupCompanionChannel(): Promise<void> {
  const response = await companionClient.request(createNativeRequest("ping", {}));
  if (!response.ok) {
    throw new Error(response.error.message);
  }
}

async function bootstrapBackground(): Promise<void> {
  await registerSiteMenus();
  await runtimeController.restore();
  await hydrateSitePolicies();
  try {
    await warmupCompanionChannel();
  } catch (error: unknown) {
    console.warn("ProxyEx companion warmup failed.", error);
  }
  await companionProfilesSynchronizer.syncStoredState();
}

function ensureBackgroundReady(): Promise<void> {
  if (!backgroundReady) {
    backgroundReady = bootstrapBackground().catch((error) => {
      backgroundReady = null;
      throw error;
    });
  }

  return backgroundReady;
}

export default defineBackground(() => {
  void ensureBackgroundReady().catch(logBootstrapError);

  browserApi?.runtime?.onInstalled?.addListener(() => {
    void ensureBackgroundReady().catch(logBootstrapError);
  });

  browserApi?.runtime?.onStartup?.addListener(() => {
    void ensureBackgroundReady().catch(logBootstrapError);
  });

  browserApi?.contextMenus?.onClicked?.addListener((info, tab) => {
    void ensureBackgroundReady()
      .then(() => handleMenuClick(info, tab))
      .catch(logBootstrapError);
  });

  browserApi?.runtime?.onMessage?.addListener((message, _sender, sendResponse) => {
    if (!isNativeRequest(message)) {
      sendResponse(
        createErrorResponse(
          "background-invalid-request",
          "invalid_native_request",
          "Expected a NativeRequest envelope with id and type.",
        ),
      );

      return false;
    }

    void ensureBackgroundReady()
      .then(() => handleRuntimeMessage(message))
      .then((response) => {
        sendResponse(response);
      })
      .catch((error: unknown) => {
        sendResponse({
          id: "background-error",
          ok: false,
          data: null,
          error: {
            code: "background_request_failed",
            message: error instanceof Error ? error.message : "Unknown background error."
          }
        });
      });

    return true;
  });
});

async function handleRuntimeMessage(
  message: NativeRequest<unknown>,
): Promise<NativeResponse<unknown>> {
  const internalResponse = await runtimeController.handleRequest(message);
  if (internalResponse) {
    return internalResponse;
  }

  const sitePolicyResponse = await sitePolicyController.handleRequest(message);
  if (sitePolicyResponse) {
    return sitePolicyResponse;
  }

  const profileResponse = await profileController.handleRequest(message);
  if (profileResponse) {
    return profileResponse;
  }

  const subscriptionResponse = await subscriptionController.handleRequest(message);
  if (subscriptionResponse) {
    return subscriptionResponse;
  }

  return companionClient.request(message);
}

async function hydrateSitePolicies(): Promise<void> {
  const rules = await getSitePolicyRepository().loadRules();
  for (const rule of rules) {
    await proxyAdapter.setSitePolicy({
      host: rule.pattern,
      mode: rule.mode
    });
  }
}

async function handleMenuClick(
  info: Record<string, unknown>,
  tab?: { url?: string },
): Promise<void> {
  const result = await handleSitePolicyMenuAction(
    {
      menuItemId: String(info.menuItemId ?? ""),
      pageUrl: toOptionalString(info.pageUrl),
      frameUrl: toOptionalString(info.frameUrl),
      linkUrl: toOptionalString(info.linkUrl) ?? tab?.url
    },
    {
      loadRules: () => getSitePolicyRepository().loadRules(),
      saveRules: (rules) => getSitePolicyRepository().saveRules(rules),
      proxyAdapter
    },
  );

  if (!result.ok) {
    throw new Error(result.error ?? "Failed to update site policy.");
  }
}

function isNativeRequest(message: unknown): message is NativeRequest<unknown> {
  if (!message || typeof message !== "object") {
    return false;
  }

  const candidate = message as Partial<NativeRequest<unknown>>;
  return typeof candidate.id === "string" && typeof candidate.type === "string";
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

function logBootstrapError(error: unknown): void {
  console.warn("ProxyEx background bootstrap failed.", error);
}

function toOptionalString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function getSitePolicyRepository(): ReturnType<typeof createSitePolicyStorageRepository> {
  if (!sitePolicyRepository) {
    sitePolicyRepository = createSitePolicyStorageRepository();
  }

  return sitePolicyRepository;
}

function getGlobalProxyRepository(): ReturnType<typeof createGlobalProxyStateRepository> {
  if (!globalProxyRepository) {
    globalProxyRepository = createGlobalProxyStateRepository();
  }

  return globalProxyRepository;
}

function getProfilesRepository(): ReturnType<typeof createProfilesRepository> {
  if (!profilesRepository) {
    profilesRepository = createProfilesRepository();
  }

  return profilesRepository;
}

function getSubscriptionsRepository(): ReturnType<typeof createSubscriptionsRepository> {
  if (!subscriptionsRepository) {
    subscriptionsRepository = createSubscriptionsRepository();
  }

  return subscriptionsRepository;
}
