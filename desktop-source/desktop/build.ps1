#requires -Version 5.1
<#
.SYNOPSIS
  Builds the Scoutdesk Desktop Windows x64 installer (Scoutdesk-Setup-x64.exe).

.DESCRIPTION
  Repeatable build pipeline:
    1. Pinned dependency install (npm ci) and React workspace build.
    2. Website (React/Vite) production build.
    3. Test gates: root + local-first test suite, desktop licensing suite, updater suite.
    4. Installer artwork regeneration, pinned Electron / Node / Chrome download with SHA-256 checks.
    5. App staging (resources\app), executable metadata (icon, version strings), optional Authenticode.
    6. NSIS wizard compile, optional Authenticode signing of the installer.
    7. SHA-256 + release manifest, sync website fallback metadata and rebuild the web app.

  Run from anywhere on Windows x64 with Node.js 22+ on PATH, npm, and NSIS 3 installed at
  "C:\Program Files (x86)\NSIS\makensis.exe".
  A normal build produces an UNSIGNED installer and says so in the manifest.
  Use -Release together with a code-signing certificate (see -SignCertThumbprint) for a
  signed release build; -Release fails if the certificate, signtool or tests are missing.

.PARAMETER Release
  Enforce production release requirements: tests must run, npm ci must run, and the installer
  and Scoutdesk.exe must be Authenticode-signed with a valid timestamped certificate.

.PARAMETER SignCertThumbprint
  SHA-1 thumbprint of the Authenticode code-signing certificate in Cert:\CurrentUser\My or
  Cert:\LocalMachine\My. Defaults to the SCOUTDESK_SIGN_CERT_THUMBPRINT environment variable.

.PARAMETER SkipTests
  Skip the test gates (not allowed with -Release). For local packaging experiments only.

.PARAMETER SkipWebBuild
  Skip the React/Vite website build and release metadata sync (not allowed with -Release).

.PARAMETER SkipNpmCi
  Skip the root npm ci (not allowed with -Release).

.PARAMETER KeepWork
  Keep the temporary staging directory for inspection.
#>
param(
  [switch]$Release,
  [string]$SignCertThumbprint = $env:SCOUTDESK_SIGN_CERT_THUMBPRINT,
  [switch]$SkipTests,
  [switch]$SkipWebBuild,
  [switch]$SkipNpmCi,
  [switch]$KeepWork
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root

# ----------------------------- Pinned inputs -----------------------------
$AppName = 'Scoutdesk Desktop'
$Publisher = 'Muhammad Aleem'
$AppExe = 'Scoutdesk.exe'
$InstallerName = 'Scoutdesk-Setup-x64.exe'
$AppUserModelId = 'com.scoutdesk.desktop'
$Version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
# Human-facing product version: 1.0.0 -> 1.0. Semver stays in the manifest/manifest checks.
if ($Version -match '^(\d+\.\d+)\.0$') { $DisplayVersion = $Matches[1] } else { $DisplayVersion = $Version }
$Version4 = if ($Version -match '^\d+\.\d+\.\d+$') { "$Version.0" } else { $Version }
$VersionedName = "Scoutdesk-$DisplayVersion-Setup.exe"
$ElectronVersion = '45.8.2'
$ElectronSha = '995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3'
$NodeVersion = '24.14.0'
$NodeSha = '63c259c81e5d472b5f11c8d506070130cb04a1ecf84b80377a34ed6ec9048088'
$ChromeVersion = '160.0.8195.19'
$ChromeSha = '4dec27f774b4f0dd935c81fcddd480ec8bba5f80acc3d57331164966d7dd9e25'
$MinimumSupportedVersion = '1.0.0'

function Step([string]$Message) { Write-Host ""; Write-Host "==> $Message" -ForegroundColor Cyan }
function Fail([string]$Message) { throw "BUILD FAILED: $Message" }

function Invoke-Native([string]$FilePath, [string[]]$Arguments, [string]$WorkDir = $root) {
  Push-Location $WorkDir
  try {
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) { Fail "$FilePath $($Arguments -join ' ') exited with code $LASTEXITCODE" }
  } finally {
    Pop-Location
  }
}

function Find-SignTool {
  foreach ($base in @("${env:ProgramFiles(x86)}\Windows Kits\10\bin", "${env:ProgramFiles}\Windows Kits\10\bin")) {
    if (Test-Path $base) {
      $candidates = Get-ChildItem $base -Directory | Where-Object { $_.Name -match '^10\.' } | Sort-Object Name -Descending
      foreach ($dir in $candidates) {
        $candidate = Join-Path $dir.FullName 'x64\signtool.exe'
        if (Test-Path $candidate) { return $candidate }
      }
    }
  }
  $cmd = Get-Command signtool.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return $null
}

function Get-CachedArtifact([string]$Url, [string]$FileName, [string]$Hash) {
  $cacheDir = Join-Path $env:TEMP 'Scoutdesk-Build-Cache'
  New-Item -ItemType Directory -Force $cacheDir | Out-Null
  $target = Join-Path $cacheDir $FileName
  if (Test-Path $target) {
    if ((Get-FileHash -Algorithm SHA256 $target).Hash -ieq $Hash) {
      Write-Host "  cache hit  $FileName"
      return $target
    }
    Write-Warning "Cached $FileName failed SHA-256 verification; downloading again."
    Remove-Item $target -Force
  }
  $part = "$target.part"
  if (Test-Path $part) { Remove-Item $part -Force }
  Write-Host "  downloading $FileName ..."
  Invoke-WebRequest -Uri $Url -OutFile $part -UseBasicParsing
  $actual = (Get-FileHash -Algorithm SHA256 $part).Hash
  if ($actual -ine $Hash) {
    Remove-Item $part -Force -ErrorAction SilentlyContinue
    Fail "SHA-256 mismatch for $FileName. Expected $Hash but downloaded $actual."
  }
  Move-Item $part $target -Force
  return $target
}

# Updates the bundled-installer fallback metadata in Website/lib/release.js (the public download
# page prefers the backend's latest approved release, otherwise serves this built installer).
function Set-WebReleaseMetadata([string]$FileName, [long]$Bytes, [string]$Sha256, [bool]$Signed) {
  $releasePath = Join-Path $root 'Website\lib\release.js'
  if (-not (Test-Path $releasePath)) { return $false }
  $text = [IO.File]::ReadAllText($releasePath)
  $sizeLabel = [string]::Format([Globalization.CultureInfo]::InvariantCulture, '{0:0.0}', ($Bytes / 1MB)) + ' MB'
  $signedLiteral = if ($Signed) { 'true' } else { 'false' }
  $signingLabel = if ($Signed) { 'Publisher-signed (Authenticode)' } else { 'Not yet code-signed' }
  $rules = @(
    @('(?m)^(\s*version: )''[^'']*''', ('${1}' + "'" + $DisplayVersion + "'")),
    @('(?m)^(\s*filename: )''[^'']*''', ('${1}' + "'" + $FileName + "'")),
    @('(?m)^(\s*sizeBytes: )\d+', ('${1}' + $Bytes)),
    @('(?m)^(\s*sizeLabel: )''[^'']*''', ('${1}' + "'" + $sizeLabel + "'")),
    @('(?m)^(\s*sha256: )''[^'']*''', ('${1}' + "'" + $Sha256 + "'")),
    @('(?m)^(\s*signed: )(?:true|false)', ('${1}' + $signedLiteral)),
    @('(?m)^(\s*signingLabel: )''[^'']*''', ('${1}' + "'" + $signingLabel + "'"))
  )
  foreach ($rule in $rules) {
    $rx = [regex]::new($rule[0])
    if ($rx.Matches($text).Count -lt 1) { Fail "web/lib/release.js did not match expected pattern: $($rule[0])" }
    $text = $rx.Replace($text, $rule[1], 1)
  }
  [IO.File]::WriteAllText($releasePath, $text, (New-Object System.Text.UTF8Encoding($false)))
  return $true
}

# ----------------------------- Pre-flight -----------------------------
if ($Release -and $SkipTests) { Fail '-Release requires the test gates (remove -SkipTests).' }
if ($Release -and $SkipNpmCi) { Fail '-Release requires a clean dependency install (remove -SkipNpmCi).' }
if ($Release -and $SkipWebBuild) { Fail '-Release requires the web build (remove -SkipWebBuild).' }

Step "Pre-flight checks"
$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) { Fail 'Node.js is required on PATH.' }
$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npm) { Fail 'npm.cmd is required on PATH.' }
$nodeVersionText = (& node --version).Trim()
$nodeMajor = [int]($nodeVersionText.TrimStart('v').Split('.')[0])
Write-Host "  Node $nodeVersionText, npm $((& npm.cmd --version).Trim()), app version $DisplayVersion (semver $Version)"
if ($nodeMajor -lt 22) { Fail "Node.js 22 or newer is required to build (found $nodeVersionText)." }

$makensis = Join-Path ${env:ProgramFiles(x86)} 'NSIS\makensis.exe'
if (-not (Test-Path $makensis)) {
  $alt = Join-Path $env:ProgramFiles 'NSIS\makensis.exe'
  if (Test-Path $alt) { $makensis = $alt } else { Fail 'NSIS 3 (makensis.exe) was not found. Install NSIS from https://nsis.sourceforge.io/.' }
}
Write-Host "  NSIS: $makensis"

$work = Join-Path $env:TEMP ("Scoutdesk-Build-" + [guid]::NewGuid().ToString('N'))
$stage = Join-Path $work 'stage'
New-Item -ItemType Directory -Force $stage | Out-Null
$signed = $false
$thumb = $null
$signTool = $null
$signerSubject = $null

try {
  # ----------------------------- Signing setup -----------------------------
  if ($SignCertThumbprint) {
    $candidateThumb = ($SignCertThumbprint -replace '[^0-9A-Fa-f]', '').ToUpperInvariant()
    $cert = $null
    foreach ($store in @('Cert:\CurrentUser\My', 'Cert:\LocalMachine\My')) {
      if (Test-Path $store) {
        $cert = Get-ChildItem $store -CodeSigningCert -ErrorAction SilentlyContinue | Where-Object { $_.Thumbprint -eq $candidateThumb } | Select-Object -First 1
        if ($cert) { break }
      }
    }
    if (-not $cert) {
      if ($Release) { Fail "Code-signing certificate $candidateThumb was not found in CurrentUser\My or LocalMachine\My." }
      Write-Warning "Code-signing certificate $candidateThumb was not found; continuing with an UNSIGNED build."
    } else {
      $signTool = Find-SignTool
      if (-not $signTool) {
        if ($Release) { Fail 'signtool.exe (Windows SDK) was not found; it is required for -Release.' }
        Write-Warning 'signtool.exe was not found; continuing with an UNSIGNED build.'
      } else {
        $thumb = $candidateThumb
        $signerSubject = $cert.Subject
        Write-Host "  Code signing enabled: $signerSubject ($thumb)"
      }
    }
  } elseif ($Release) {
    Fail '-Release requires -SignCertThumbprint (or SCOUTDESK_SIGN_CERT_THUMBPRINT) and a valid Authenticode certificate.'
  } else {
    Write-Warning 'No code-signing certificate supplied. This build will be UNSIGNED and is for testing only.'
  }

  # ----------------------------- 1. Dependencies and React build -----------------------------
  if (-not $SkipNpmCi) {
    Step 'Installing pinned Node dependencies (npm ci)'
    Invoke-Native 'npm.cmd' @('ci', '--no-audit', '--no-fund')
  } else {
    Write-Warning 'Skipping npm ci (-SkipNpmCi).'
  }
  Step 'Building the React workspace (public/app.js)'
  Invoke-Native 'npm.cmd' @('run', 'build')

  # ----------------------------- 2. Web production build -----------------------------
  if (-not $SkipWebBuild) {
    Step 'Building the React/Vite website, portal and Super Admin console'
    Invoke-Native 'npm.cmd' @('run', 'build') (Join-Path $root 'Website')
  } else {
    Write-Warning 'Skipping the web build (-SkipWebBuild).'
  }

  # ----------------------------- 3. Test gates -----------------------------
  if (-not $SkipTests) {
    Step 'Running desktop tests (licensing activation + signed updater)'
    Invoke-Native 'npm.cmd' @('run', 'test:desktop')
    Step 'Running root, local-first and end-to-end tests (npm test)'
    Invoke-Native 'npm.cmd' @('test')
  } else {
    Write-Warning 'Skipping test gates (-SkipTests).'
  }

  # ----------------------------- 4. Artwork and pinned runtimes -----------------------------
  Step 'Generating installer wizard artwork'
  Invoke-Native 'node' @('desktop/make-installer-art.cjs')

  $cacheNote = 'downloads are cached in %TEMP%\Scoutdesk-Build-Cache and re-verified on every build'
  Step "Fetching pinned runtimes ($cacheNote)"
  $electronZip = Get-CachedArtifact "https://github.com/electron/electron/releases/download/v$ElectronVersion/electron-v$ElectronVersion-win32-x64.zip" "electron-v$ElectronVersion-win32-x64.zip" $ElectronSha
  $nodeExe = Get-CachedArtifact "https://nodejs.org/dist/v$NodeVersion/win-x64/node.exe" "node-v$NodeVersion-win-x64.exe" $NodeSha
  $chromeZip = Get-CachedArtifact "https://storage.googleapis.com/chrome-for-testing-public/$ChromeVersion/win64/chrome-headless-shell-win64.zip" "chrome-headless-shell-win64-$ChromeVersion.zip" $ChromeSha

  # ----------------------------- 5. Stage the Electron application -----------------------------
  Step 'Staging Electron runtime and Scoutdesk application files'
  $dist = Join-Path $stage 'dist'
  Expand-Archive -Path $electronZip -DestinationPath $dist -Force
  Rename-Item (Join-Path $dist 'electron.exe') $AppExe
  Remove-Item (Join-Path $dist 'resources\default_app.asar') -Force -ErrorAction SilentlyContinue

  $rcedit = Join-Path $root 'node_modules\rcedit\bin\rcedit-x64.exe'
  if (-not (Test-Path $rcedit)) { Fail "rcedit was not found at $rcedit (did npm ci run?)." }
  $exePath = Join-Path $dist $AppExe
  $version4 = $Version4
  & $rcedit $exePath `
    '--set-icon' (Join-Path $root 'desktop\logo.ico') `
    '--set-file-version' $version4 `
    '--set-product-version' $version4 `
    '--set-requested-execution-level' 'asInvoker' `
    '--set-version-string' 'FileDescription' 'Scoutdesk Desktop - local-first sales workspace' `
    '--set-version-string' 'ProductName' $AppName `
    '--set-version-string' 'CompanyName' $Publisher `
    '--set-version-string' 'LegalCopyright' "Copyright (c) 2026 $Publisher" `
    '--set-version-string' 'OriginalFilename' $AppExe `
    '--set-version-string' 'InternalName' 'Scoutdesk' `
    '--set-version-string' 'FileVersion' $version4 `
    '--set-version-string' 'ProductVersion' $version4
  if ($LASTEXITCODE -ne 0) { Fail 'rcedit could not apply the Scoutdesk icon and version metadata to Scoutdesk.exe.' }

  $app = Join-Path $dist 'resources\app'
  New-Item -ItemType Directory -Force $app | Out-Null
  Copy-Item $nodeExe (Join-Path $app 'node.exe') -Force
  Expand-Archive -Path $chromeZip -DestinationPath (Join-Path $work 'research') -Force
  Move-Item (Join-Path $work 'research\chrome-headless-shell-win64') (Join-Path $app 'research')

  Copy-Item -Path 'desktop', 'public', '*.js', 'package.json', 'package-lock.json', 'Contacts.xlsx', '.env.example' -Destination $app -Recurse -Force

  # Keep test suites and build tooling out of the shipped application payload.
  Get-ChildItem $app -File -Filter '*.test.js' | Remove-Item -Force
  Remove-Item (Join-Path $app 'test.js') -Force -ErrorAction SilentlyContinue
  Get-ChildItem (Join-Path $app 'desktop') -File -Filter '*.test.cjs' -ErrorAction SilentlyContinue | Remove-Item -Force
  foreach ($relative in @('desktop\licensing\activation.test.cjs', 'desktop\art', 'desktop\setup.nsi', 'desktop\build.ps1', 'desktop\make-installer-art.cjs', 'desktop\license.txt')) {
    $target = Join-Path $app $relative
    if (Test-Path $target) { Remove-Item $target -Recurse -Force }
  }

  Step 'Installing production dependencies inside the staged application'
  Invoke-Native 'npm.cmd' @('ci', '--omit=dev', '--no-audit', '--no-fund') $app

  $required = @(
    "$AppExe", 'node.exe', 'research\chrome-headless-shell.exe', 'desktop\main.cjs', 'desktop\preload.cjs',
    'desktop\activation.html', 'desktop\activation-preload.cjs', 'desktop\ai-bridge.cjs', 'desktop\cloud-config.json',
    'desktop\licensing\activation-service.cjs', 'desktop\licensing\dpapi.cjs', 'desktop\licensing\lease-verifier.cjs',
    'licence-state.js', 'local-data.js', 'server.js', 'public\app.js', 'public\index.html', 'node_modules'
  )
  foreach ($relative in $required) {
    # Scoutdesk.exe lives in dist\; the bundled node.exe, Chromium research runtime and app files
    # live in resources\app (the worker resolves them from its own package root).
    $base = if ($relative -eq "$AppExe") { $dist } else { $app }
    if (-not (Test-Path (Join-Path $base $relative))) { Fail "Staged application is missing required file: $relative" }
  }

  if ($thumb) {
    Step "Authenticode signing Scoutdesk.exe ($signerSubject)"
    & $signTool sign /sha1 $thumb /fd SHA256 /tr 'http://timestamp.digicert.com' /td SHA256 $exePath | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail 'signtool failed while signing Scoutdesk.exe.' }
  }

  # ----------------------------- 6. NSIS installer -----------------------------
  Step 'Compiling the NSIS wizard (desktop/setup.nsi)'
  Copy-Item (Join-Path $root 'desktop\setup.nsi') $stage -Force
  Copy-Item (Join-Path $root 'desktop\logo.ico') $stage -Force
  Copy-Item (Join-Path $root 'desktop\license.txt') $stage -Force
  Copy-Item (Join-Path $root 'desktop\art') (Join-Path $stage 'art') -Recurse -Force
  $buildDate = (Get-Date).ToUniversalTime().ToString('yyyyMMdd')
  Push-Location $stage
  try {
    & $makensis "/DAPP_VERSION=$DisplayVersion" "/DAPP_VERSION_4=$Version4" "/DBUILD_DATE=$buildDate" 'setup.nsi'
    if ($LASTEXITCODE -ne 0) { Fail 'NSIS failed to compile setup.nsi.' }
  } finally {
    Pop-Location
  }
  $builtInstaller = Join-Path $stage $InstallerName
  if (-not (Test-Path $builtInstaller)) { Fail "NSIS did not produce $InstallerName." }
  $builtSize = (Get-Item $builtInstaller).Length
  if ($builtSize -lt 52428800) { Fail "Built installer is unexpectedly small ($builtSize bytes)." }

  if ($thumb) {
    Step "Authenticode signing $InstallerName ($signerSubject)"
    & $signTool sign /sha1 $thumb /fd SHA256 /tr 'http://timestamp.digicert.com' /td SHA256 $builtInstaller | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail 'signtool failed while signing the installer.' }
    $signed = $true
  }
  $auth = Get-AuthenticodeSignature $builtInstaller
  if ($Release) {
    if ($auth.Status -ne 'Valid') { Fail "Release installer signature is not valid (status: $($auth.Status))." }
    Write-Host "  Signature: $($auth.Status) - $($auth.SignerCertificate.Subject)"
  } elseif ($auth.Status -eq 'Valid') {
    $signed = $true
  }

  # ----------------------------- 7. Outputs, manifest and checksums -----------------------------
  Step 'Publishing installer, release manifest and SHA-256 checksums'
  $rootInstaller = Join-Path $root $InstallerName
  $rootVersioned = Join-Path $root $VersionedName
  Copy-Item $builtInstaller $rootInstaller -Force
  Copy-Item $builtInstaller $rootVersioned -Force
  $hash = (Get-FileHash -Algorithm SHA256 $rootInstaller).Hash.ToLowerInvariant()
  $size = (Get-Item $rootInstaller).Length
  $builtAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')

  $manifest = [ordered]@{
    product = $AppName
    version = $Version
    display_version = $DisplayVersion
    platform = 'windows-x64'
    channel = 'stable'
    file = $InstallerName
    versioned_file = $VersionedName
    bytes = $size
    sha256 = $hash
    signed = $signed
    signature = if ($signed) { [ordered]@{ type = 'Authenticode'; subject = $signerSubject } } else { $null }
    app_user_model_id = $AppUserModelId
    install_dir = '%LOCALAPPDATA%\Programs\Scoutdesk6'
    uninstall_key = 'HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Scoutdesk6'
    data_dir = '%APPDATA%\Scoutdesk Desktop'
    minimum_supported_version = $MinimumSupportedVersion
    mandatory = $false
    built_at = $builtAt
    release_requires_signed_manifest = $true
    runtime = [ordered]@{
      electron = $ElectronVersion
      node = $NodeVersion
      chrome_headless_shell = $ChromeVersion
      electron_sha256 = $ElectronSha
      node_sha256 = $NodeSha
      chrome_headless_shell_sha256 = $ChromeSha
    }
    tests = [ordered]@{
      root_and_local_first = (-not $SkipTests)
      desktop_licensing_and_updater = (-not $SkipTests)
      web_build = (-not $SkipWebBuild)
    }
  }
  $manifestPath = Join-Path $root 'Scoutdesk-Setup-x64.release.json'
  $manifestJson = ($manifest | ConvertTo-Json -Depth 6) + "`n"
  [IO.File]::WriteAllText($manifestPath, $manifestJson, (New-Object System.Text.UTF8Encoding($false)))

  $shaText = "$hash  $InstallerName`r`n$hash  $VersionedName`r`n"
  [IO.File]::WriteAllText((Join-Path $root 'SHA256.txt'), $shaText, (New-Object System.Text.UTF8Encoding($false)))

  # The public download page falls back to the bundled installer when the backend has no
  # approved release yet: keep its static metadata and the prebuilt React/Vite app in sync.
  if (-not $SkipWebBuild) {
    Step 'Syncing website fallback release metadata and rebuilding the React/Vite site'
    [void](Set-WebReleaseMetadata $VersionedName ([long]$size) $hash $signed)
    Invoke-Native 'npm.cmd' @('run', 'build') (Join-Path $root 'Website')
  }

  Write-Host ""
  Write-Host "==================================================================" -ForegroundColor Green
  Write-Host " Scoutdesk Desktop $DisplayVersion build complete" -ForegroundColor Green
  Write-Host "==================================================================" -ForegroundColor Green
  Write-Host " Installer : $rootInstaller"
  Write-Host " Versioned : $rootVersioned"
  Write-Host " Size      : $size bytes ($([math]::Round($size / 1MB, 1)) MB)"
  Write-Host " SHA-256   : $hash"
  Write-Host " Signed    : $signed$(if ($signed) { " ($signerSubject)" } else { ' (unsigned test build)' })"
  Write-Host " Manifest  : $manifestPath"
  Write-Host " Checksums : $(Join-Path $root 'SHA256.txt')"
  Write-Host ""
  Write-Host "Next: sign in to https://<host>/superadmin as Super Admin -> Software, upload the installer,"
  Write-Host "enter this SHA-256 and publish it on the stable channel to enable verified updates."
} finally {
  if ($KeepWork) {
    Write-Host "Staging directory kept at: $work"
  } else {
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
  }
}
