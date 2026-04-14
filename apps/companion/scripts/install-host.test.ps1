$ErrorActionPreference = "Stop"

$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$companionRoot = Split-Path -Parent $scriptRoot
$installScript = Join-Path $scriptRoot "install-host.ps1"
$uninstallScript = Join-Path $scriptRoot "uninstall-host.ps1"
$workspaceTemp = Join-Path $companionRoot ".tmp\native-host-test"

if (Test-Path $workspaceTemp) {
  Remove-Item -LiteralPath $workspaceTemp -Recurse -Force
}

New-Item -ItemType Directory -Path $workspaceTemp | Out-Null

$binaryDir = Join-Path $workspaceTemp "bin-代理"
New-Item -ItemType Directory -Path $binaryDir | Out-Null
$binaryPath = Join-Path $binaryDir "proxyex-companion.exe"
Set-Content -LiteralPath $binaryPath -Value "placeholder" -Encoding ascii

$hostName = "com.proxyex.nativehost"
$chromeExtensionId = "abcdefghijklmnopqrstuvwxyzabcdef"
$firefoxExtensionId = "proxyex@example.com"
$description = "ProxyEx 代理 Companion"

& $installScript `
  -HostName $hostName `
  -BinaryPath $binaryPath `
  -ChromeExtensionId $chromeExtensionId `
  -FirefoxExtensionId $firefoxExtensionId `
  -ManifestRoot $workspaceTemp `
  -Description $description `
  -SkipRegistry

$chromeManifest = Join-Path $workspaceTemp "$hostName.chrome.json"
$firefoxManifest = Join-Path $workspaceTemp "$hostName.firefox.json"

if (-not (Test-Path $chromeManifest)) {
  throw "Chrome manifest was not created."
}

if (-not (Test-Path $firefoxManifest)) {
  throw "Firefox manifest was not created."
}

$chromeData = Get-Content -LiteralPath $chromeManifest -Raw | ConvertFrom-Json
$firefoxData = Get-Content -LiteralPath $firefoxManifest -Raw | ConvertFrom-Json

if ($chromeData.path -ne $binaryPath) {
  throw "Chrome manifest binary path mismatch."
}

if ($chromeData.description -ne $description) {
  throw "Chrome manifest description mismatch."
}

if ($chromeData.allowed_origins.Count -ne 1 -or $chromeData.allowed_origins[0] -ne "chrome-extension://$chromeExtensionId/") {
  throw "Chrome manifest allowed_origins mismatch."
}

if ($firefoxData.allowed_extensions.Count -ne 1 -or $firefoxData.allowed_extensions[0] -ne $firefoxExtensionId) {
  throw "Firefox manifest allowed_extensions mismatch."
}

if ($firefoxData.path -ne $binaryPath) {
  throw "Firefox manifest binary path mismatch."
}

& $uninstallScript `
  -HostName $hostName `
  -ManifestRoot $workspaceTemp `
  -SkipRegistry

if (Test-Path $chromeManifest) {
  throw "Chrome manifest was not removed."
}

if (Test-Path $firefoxManifest) {
  throw "Firefox manifest was not removed."
}

Write-Host "native-host-script-tests: ok"
