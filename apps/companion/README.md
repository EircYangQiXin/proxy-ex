# Companion Skeleton

This directory contains the minimal Go companion skeleton for the browser
extension project.

## Current Scope

- Native Messaging framing over stdin/stdout
- Message types: `ping`, `runtime.status`, `runtime.start`, `runtime.stop`, `profiles.sync`
- Stage active Mihomo config to `generated/active-mihomo.yaml`
- Start and stop Mihomo from the staged config
- Windows native host manifest templates and install scripts

## Directory Layout

```text
apps/companion/
|-- cmd/companion/main.go
|-- internal/api/service.go
|-- internal/mihomo/service.go
|-- internal/nativehost/host.go
|-- internal/nativehost/types.go
|-- manifests/
|-- internal/profile/service.go
|-- internal/sitepolicy/service.go
`-- scripts/
```

## Native Message Examples

Request:

```json
{
  "id": "req-1",
  "type": "ping"
}
```

Response payload:

```json
{
  "message": "pong",
  "version": "0.1.0-dev"
}
```

## Runtime Environment

The companion resolves Mihomo runtime configuration from environment variables:

- `PROXYEX_MIHOMO_BINARY`
  - Absolute path to the Mihomo executable.
  - Required before calling `runtime.start`.
- `PROXYEX_MIHOMO_GENERATED_DIR`
  - Optional override for generated runtime config output.
  - Default: `%AppData%\\ProxyEx\\generated`

## Native Host Templates

The `manifests/` directory contains browser-specific templates:

- `chrome-host.template.json`
- `firefox-host.template.json`

Both templates use replacement tokens that are filled by the install script:

- `__HOST_NAME__`
- `__DESCRIPTION__`
- `__BINARY_PATH__`
- `__ALLOWED_ORIGINS__`
- `__ALLOWED_EXTENSIONS__`

Chrome requires `allowed_origins`, for example
`chrome-extension://<extension-id>/`.
Firefox requires `allowed_extensions`, which must match the Gecko extension id.

## Scripts

The PowerShell scripts now support first-pass Windows native host setup under
`HKCU`.

### Install

`scripts/install-host.ps1` generates browser manifests and optionally writes
registry keys for Chrome and Firefox.

Main parameters:

- `HostName`: native host name used by the extension.
- `ChromeExtensionId`: Chrome extension id for `allowed_origins`.
- `FirefoxExtensionId`: Firefox Gecko extension id for `allowed_extensions`.
- `BinaryPath`: absolute or relative path to the companion executable.
- `ManifestRoot`: output directory for generated manifest files.
- `Description`: manifest description text.
- `SkipRegistry`: generate manifests only, do not write registry keys.

Example:

```powershell
.\scripts\install-host.ps1 `
  -HostName "com.proxyex.nativehost" `
  -ChromeExtensionId "abcdefghijklmnopabcdefghijklmnop" `
  -FirefoxExtensionId "proxyex@example.com" `
  -BinaryPath "D:\apps\proxy-ex\proxy-ex-companion.exe" `
  -ManifestRoot "D:\apps\proxy-ex\native-host"
```

Dry run example:

```powershell
.\scripts\install-host.ps1 `
  -HostName "com.proxyex.nativehost" `
  -ChromeExtensionId "abcdefghijklmnopabcdefghijklmnop" `
  -BinaryPath "D:\apps\proxy-ex\proxy-ex-companion.exe" `
  -WhatIf
```

### Uninstall

`scripts/uninstall-host.ps1` removes only:

- `HKCU:\Software\Google\Chrome\NativeMessagingHosts\<HostName>`
- `HKCU:\Software\Mozilla\NativeMessagingHosts\<HostName>`
- generated files:
  - `<ManifestRoot>\<HostName>.chrome.json`
  - `<ManifestRoot>\<HostName>.firefox.json`

The script does not remove arbitrary directories and does not touch other host
registrations.

Example:

```powershell
.\scripts\uninstall-host.ps1 `
  -HostName "com.proxyex.nativehost" `
  -ManifestRoot "D:\apps\proxy-ex\native-host"
```

### Browser Notes

- Chrome reads the manifest file path from
  `HKCU:\Software\Google\Chrome\NativeMessagingHosts\<HostName>`.
- Firefox reads the manifest file path from
  `HKCU:\Software\Mozilla\NativeMessagingHosts\<HostName>`.
- Chrome host manifests use `allowed_origins`.
- Firefox host manifests use `allowed_extensions`.
- The companion binary path should point to the final packaged `.exe`.
