[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [string]$HostName = "com.proxyex.nativehost",
    [string]$ChromeExtensionId,
    [string]$FirefoxExtensionId,
    [string]$BinaryPath,
    [string]$ManifestRoot = (Join-Path $PSScriptRoot "..\runtime\native-host"),
    [string]$Description = "Proxy Ex native messaging companion",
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

function ConvertTo-JsonStringContent {
    param(
        [AllowEmptyString()]
        [string]$Value
    )

    $encoded = ConvertTo-Json -InputObject $Value -Compress
    return $encoded.Substring(1, $encoded.Length - 2)
}

function Write-ManifestFile {
    param(
        [Parameter(Mandatory = $true)]
        [string]$TemplatePath,
        [Parameter(Mandatory = $true)]
        [string]$OutputPath,
        [Parameter(Mandatory = $true)]
        [hashtable]$Replacements
    )

    $template = Get-Content -LiteralPath $TemplatePath -Raw
    foreach ($key in $Replacements.Keys) {
        $template = $template.Replace($key, $Replacements[$key])
    }

    if ($PSCmdlet.ShouldProcess($OutputPath, "Write native host manifest")) {
        Set-Content -LiteralPath $OutputPath -Value $template -Encoding utf8
    }
}

function Set-RegistryManifestPath {
    param(
        [Parameter(Mandatory = $true)]
        [string]$RegistryKey,
        [Parameter(Mandatory = $true)]
        [string]$ManifestPath
    )

    if ($SkipRegistry) {
        Write-Host "Skipping registry registration for $RegistryKey"
        return
    }

    if ($PSCmdlet.ShouldProcess($RegistryKey, "Register native host manifest")) {
        New-Item -Path $RegistryKey -Force | Out-Null
        Set-Item -Path $RegistryKey -Value $ManifestPath
    }
}

if ([string]::IsNullOrWhiteSpace($BinaryPath)) {
    throw "BinaryPath is required."
}

if ([string]::IsNullOrWhiteSpace($ChromeExtensionId) -and [string]::IsNullOrWhiteSpace($FirefoxExtensionId)) {
    throw "At least one browser extension id must be provided."
}

$scriptRoot = $PSScriptRoot
$companionRoot = [System.IO.Path]::GetFullPath((Join-Path $scriptRoot ".."))
$templateRoot = Join-Path $companionRoot "manifests"
$manifestRootPath = Resolve-PlannedPath -PathValue $ManifestRoot -BasePath $scriptRoot
$binaryFullPath = Resolve-PlannedPath -PathValue $BinaryPath -BasePath (Get-Location).Path

if (-not (Test-Path -LiteralPath $templateRoot -PathType Container)) {
    throw "Template directory not found: $templateRoot"
}

if (-not (Test-Path -LiteralPath $binaryFullPath -PathType Leaf)) {
    if ($WhatIfPreference) {
        Write-Warning "BinaryPath does not exist yet: $binaryFullPath"
    }
    else {
        throw "BinaryPath does not exist: $binaryFullPath"
    }
}

if ($PSCmdlet.ShouldProcess($manifestRootPath, "Create manifest output directory")) {
    New-Item -ItemType Directory -Path $manifestRootPath -Force | Out-Null
}

$writtenFiles = @()
$registeredKeys = @()

if (-not [string]::IsNullOrWhiteSpace($ChromeExtensionId)) {
    $chromeManifestPath = Join-Path $manifestRootPath "$HostName.chrome.json"
    $chromeOrigins = @("chrome-extension://$ChromeExtensionId/")
    $chromeReplacements = @{
        "__HOST_NAME__" = ConvertTo-JsonStringContent -Value $HostName
        "__DESCRIPTION__" = ConvertTo-JsonStringContent -Value $Description
        "__BINARY_PATH__" = ConvertTo-JsonStringContent -Value $binaryFullPath
        "__ALLOWED_ORIGINS__" = (ConvertTo-Json -InputObject $chromeOrigins -Compress)
    }
    Write-ManifestFile `
        -TemplatePath (Join-Path $templateRoot "chrome-host.template.json") `
        -OutputPath $chromeManifestPath `
        -Replacements $chromeReplacements
    $chromeRegKey = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName"
    Set-RegistryManifestPath -RegistryKey $chromeRegKey -ManifestPath $chromeManifestPath
    $writtenFiles += $chromeManifestPath
    $registeredKeys += $chromeRegKey
}

if (-not [string]::IsNullOrWhiteSpace($FirefoxExtensionId)) {
    $firefoxManifestPath = Join-Path $manifestRootPath "$HostName.firefox.json"
    $firefoxExtensions = @($FirefoxExtensionId)
    $firefoxReplacements = @{
        "__HOST_NAME__" = ConvertTo-JsonStringContent -Value $HostName
        "__DESCRIPTION__" = ConvertTo-JsonStringContent -Value $Description
        "__BINARY_PATH__" = ConvertTo-JsonStringContent -Value $binaryFullPath
        "__ALLOWED_EXTENSIONS__" = (ConvertTo-Json -InputObject $firefoxExtensions -Compress)
    }
    Write-ManifestFile `
        -TemplatePath (Join-Path $templateRoot "firefox-host.template.json") `
        -OutputPath $firefoxManifestPath `
        -Replacements $firefoxReplacements
    $firefoxRegKey = "HKCU:\Software\Mozilla\NativeMessagingHosts\$HostName"
    Set-RegistryManifestPath -RegistryKey $firefoxRegKey -ManifestPath $firefoxManifestPath
    $writtenFiles += $firefoxManifestPath
    $registeredKeys += $firefoxRegKey
}

Write-Host ""
Write-Host "Native host manifests prepared."
Write-Host "HostName: $HostName"
Write-Host "BinaryPath: $binaryFullPath"
Write-Host "ManifestRoot: $manifestRootPath"
Write-Host ""
Write-Host "Generated files:"
$writtenFiles | ForEach-Object { Write-Host " - $_" }
Write-Host ""
if ($SkipRegistry) {
    Write-Host "Registry registration skipped."
}
else {
    Write-Host "Registered keys:"
    $registeredKeys | ForEach-Object { Write-Host " - $_" }
}
Write-Host ""
Write-Host "Next steps:"
Write-Host "1. Confirm the browser extension id values are final."
Write-Host "2. Load the extension in Chrome or Firefox."
Write-Host "3. Test Native Messaging with the generated host name."
