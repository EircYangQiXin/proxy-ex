interface BrowserTabsApi {
  query?: (queryInfo: { active: boolean; currentWindow: boolean }) => Promise<Array<{ url?: string }>>;
}

interface ChromeTabsApi {
  query?: (
    queryInfo: { active: boolean; currentWindow: boolean },
    callback: (tabs: Array<{ url?: string }>) => void,
  ) => void;
}

interface ExtensionGlobal {
  browser?: {
    tabs?: BrowserTabsApi;
  };
  chrome?: {
    tabs?: ChromeTabsApi;
  };
}

export async function getActiveTabHost(): Promise<string | null> {
  const tabs = await queryActiveTabs();
  const url = tabs[0]?.url;
  if (!url) {
    return null;
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    return parsed.hostname || null;
  } catch {
    return null;
  }
}

async function queryActiveTabs(): Promise<Array<{ url?: string }>> {
  const extensionGlobal = globalThis as typeof globalThis & ExtensionGlobal;
  const browserTabs = extensionGlobal.browser?.tabs;
  const chromeTabs = extensionGlobal.chrome?.tabs;

  if (browserTabs?.query) {
    return browserTabs.query({
      active: true,
      currentWindow: true
    });
  }

  if (chromeTabs?.query) {
    return new Promise((resolve) => {
      chromeTabs.query?.(
        {
          active: true,
          currentWindow: true
        },
        (tabs) => resolve(tabs),
      );
    });
  }

  return [];
}
