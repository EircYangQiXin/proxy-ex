type RuntimeApi = {
  lastError?: {
    message?: string;
  } | null;
  openOptionsPage?: ((callback: () => void) => void) | (() => Promise<void> | void);
};

type ActionApi = {
  onClicked?: {
    addListener: (listener: () => void | Promise<void>) => void;
  };
};

export type ExtensionActionApi = {
  action?: ActionApi;
  runtime?: RuntimeApi;
};

export async function openExtensionOptionsPage(api: Pick<ExtensionActionApi, "runtime">): Promise<void> {
  const openOptionsPage = api.runtime?.openOptionsPage;
  if (!openOptionsPage) {
    throw new Error("Browser runtime does not support opening the options page.");
  }

  if (openOptionsPage.length > 0) {
    await new Promise<void>((resolve, reject) => {
      (openOptionsPage as (callback: () => void) => void)(() => {
        const errorMessage = api.runtime?.lastError?.message;
        if (errorMessage) {
          reject(new Error(errorMessage));
          return;
        }

        resolve();
      });
    });
    return;
  }

  await Promise.resolve((openOptionsPage as () => Promise<void> | void)());
}

export function registerActionClickOpenOptions(api: ExtensionActionApi): void {
  api.action?.onClicked?.addListener(() => {
    void openExtensionOptionsPage(api).catch((error: unknown) => {
      console.warn("ProxyEx failed to open the options page.", error);
    });
  });
}
