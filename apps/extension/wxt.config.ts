import { defineConfig } from "wxt";

export default defineConfig({
  manifest: {
    name: "ProxyEx",
    description: "Browser proxy companion extension skeleton for Chrome and Firefox.",
    version: "0.1.0",
    permissions: ["storage", "tabs", "contextMenus", "nativeMessaging", "proxy"],
    host_permissions: ["<all_urls>"],
    action: {
      default_title: "ProxyEx"
    },
    browser_specific_settings: {
      gecko: {
        id: "proxyex@example.com",
        strict_min_version: "121.0"
      }
    }
  }
});
