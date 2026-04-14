export interface ContextMenusApi {
  removeAll?: ((callback?: () => void) => void) | (() => Promise<void>);
}

export async function removeAllContextMenus(
  contextMenus: ContextMenusApi,
): Promise<void> {
  const removeAll = contextMenus.removeAll;
  if (!removeAll) {
    return;
  }

  if (removeAll.length > 0) {
    await new Promise<void>((resolve) => {
      (removeAll as (callback?: () => void) => void)(() => resolve());
    });
    return;
  }

  await Promise.resolve((removeAll as () => Promise<void>)());
}
