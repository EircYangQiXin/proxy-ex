[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [string]$HostName = "com.proxyex.nativehost",
    [string]$ChromeExtensionId,
    [string]$FirefoxExtensionId,
    [string]$BinaryPath,
    [string]$ManifestRoot = (Join-Path $PSScriptRoot "..\runtime\native-host"),
    [switch]$SkipRegistry
)

$ErrorActionPreference = "Stop"

function Resolve-PlannedPath {
    param(
        [Parameter(Mandatory = $true)]
        [string]$PathValue,
        [Parameter(Mandatory = $true)]
        [string]$BasePath
    )

    if ([System.IO.Path]::IsPathRooted($PathValue)) {
        return [System.IO.Path]::GetFullPath($PathValue)
    }

    return [System.IO.Path]::GetFullPath((Join-Path $BasePath $PathValue))
}

function Remove-RegistryManifestPath {
    param(
        [Parameter(Mandatory = $true)]
        [string]$RegistryKey
    )

    if ($SkipRegistry) {
        Write-Host "Skipping registry cleanup for $RegistryKey"
        return
    }

    if (-not (Test-Path -LiteralPath $RegistryKey)) {
        Write-Host "Registry key not present: $RegistryKey"
        return
    }

    if ($PSCmdlet.ShouldProcess($RegistryKey, "Remove native host registration")) {
        Remove-Item -LiteralPath $RegistryKey -Force
    }
}

$scriptRoot = $PSScriptRoot
$manifestRootPath = Resolve-PlannedPath -PathValue $ManifestRoot -BasePath $scriptRoot
$chromeManifestPath = Join-Path $manifestRootPath "$HostName.chrome.json"
$firefoxManifestPath = Join-Path $manifestRootPath "$HostName.firefox.json"

$targetFiles = @($chromeManifestPath, $firefoxManifestPath)
$targetKeys = @(
    "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName",
    "HKCU:\Software\Mozilla\NativeMessagingHosts\$HostName"
)

foreach ($registryKey in $targetKeys) {
    Remove-RegistryManifestPath -RegistryKey $registryKey
}

foreach ($filePath in $targetFiles) {
    if (-not (Test-Path -LiteralPath $filePath -PathType Leaf)) {
        Write-Host "Manifest file not present: $filePath"
        continue
    }

    if ($PSCmdlet.ShouldProcess($filePath, "Remove generated native host manifest")) {
        Remove-Item -LiteralPath $filePath -Force
    }
}

Write-Host ""
Write-Host "Native host uninstall finished."
Write-Host "HostName: $HostName"
Write-Host "ManifestRoot: $manifestRootPath"
Write-Host ""
if ($SkipRegistry) {
    Write-Host "Registry cleanup skipped."
}
else {
    Write-Host "Removed registrations under HKCU for Chrome and Firefox when present."
}
Write-Host "Removed generated manifest files when present."
