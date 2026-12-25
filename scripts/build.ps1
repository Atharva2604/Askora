# Builds the Chrome Web Store / Edge Add-ons package locally.
# Usage:  powershell -File scripts/build.ps1
# Output: dist/askora-extension-v<version>.zip  (store-ready, no dev files)
#
# Uses bsdtar (built into Windows 10+) because Compress-Archive writes
# backslash entry separators, which the Chrome Web Store rejects.
param()

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$manifest = Get-Content (Join-Path $root "manifest.json") -Raw | ConvertFrom-Json
$version = $manifest.version

$dist = Join-Path $root "dist"
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$zip = Join-Path $dist "askora-extension-v$version.zip"
if (Test-Path $zip) { Remove-Item $zip }

# Explicit include list - dev files (tests, CI, docs, scripts) never ship.
$include = @(
  "manifest.json",
  "background.js",
  "lib",
  "content",
  "popup",
  "options",
  "icons",
  "_locales"
)

Push-Location $root
try {
  $hasTar = $null -ne (Get-Command tar -ErrorAction SilentlyContinue)
  if ($hasTar) {
    # -a picks zip from the extension; bsdtar writes forward-slash paths
    & tar -a -c -f $zip @include
    if ($LASTEXITCODE -ne 0) { throw "tar failed with exit code $LASTEXITCODE" }
  } else {
    Compress-Archive -Path ($include | ForEach-Object { Join-Path $root $_ }) -DestinationPath $zip
    Write-Warning "tar not found - Compress-Archive may use backslashes, which the Chrome Web Store rejects."
  }
} finally {
  Pop-Location
}

Write-Host "Built $zip ($([math]::Round((Get-Item $zip).Length / 1KB, 1)) KB)"
Write-Host "Upload this zip to the Chrome Web Store and Edge Add-ons."
