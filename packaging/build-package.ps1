param(
  [string]$OutputDir = "release-packages",
  [string]$PackageName = "GigaChad-within-package",
  [string]$TargetPythonVersion = "3.11",
  [string]$TargetPythonAbi = "cp311",
  [string]$TargetPythonPlatform = "win_amd64"
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$stagingRoot = Join-Path $repoRoot ".package-staging"
$packageRoot = Join-Path $stagingRoot $PackageName
$outputRoot = Join-Path $repoRoot $OutputDir
$zipPath = Join-Path $outputRoot "$PackageName.zip"
$desktopMateReleaseSource = Join-Path $repoRoot "DesktopMate\release\win-unpacked"
$desktopMateExe = Join-Path $desktopMateReleaseSource "DesktopMate.exe"

if (-not (Test-Path $desktopMateExe)) {
  throw "DesktopMate packaged executable was not found. Run the following command first:`n`ncd DesktopMate`nnpm run package"
}

if (Test-Path $stagingRoot) {
  Remove-Item $stagingRoot -Recurse -Force
}

New-Item -ItemType Directory -Force -Path $packageRoot | Out-Null
New-Item -ItemType Directory -Force -Path $outputRoot | Out-Null

$itemsToCopy = @(
  "AiBridge",
  "DesktopMate",
  "webcam_inbeom",
  "database_by_json",
  "event-bridge"
)

foreach ($item in $itemsToCopy) {
  $source = Join-Path $repoRoot $item
  if (Test-Path $source) {
    Copy-Item $source (Join-Path $packageRoot $item) -Recurse -Force
  }
}

$excludedDirectories = @(
  "node_modules",
  "dist",
  "build",
  "release",
  ".vite",
  ".venv",
  "__pycache__"
)

foreach ($directoryName in $excludedDirectories) {
  Get-ChildItem $packageRoot -Recurse -Directory -Force -Filter $directoryName |
    Remove-Item -Recurse -Force
}

$desktopMateReleaseTarget = Join-Path $packageRoot "DesktopMate\release\win-unpacked"
New-Item -ItemType Directory -Force -Path $desktopMateReleaseTarget | Out-Null
Copy-Item (Join-Path $desktopMateReleaseSource "*") $desktopMateReleaseTarget -Recurse -Force

$desktopMatePackagedExe = Join-Path $desktopMateReleaseTarget "DesktopMate.exe"
if (-not (Test-Path $desktopMatePackagedExe)) {
  throw "DesktopMate packaged executable was not copied into the package staging directory."
}

$excludedFiles = @("*.log", "*.tmp", "*.jsonl", ".env", ".env.local")
foreach ($filePattern in $excludedFiles) {
  Get-ChildItem $packageRoot -Recurse -File -Force -Filter $filePattern |
    Remove-Item -Force
}

Copy-Item (Join-Path $PSScriptRoot "install.ps1") (Join-Path $packageRoot "install.ps1") -Force
Copy-Item (Join-Path $PSScriptRoot "python-runtime-requirements.txt") (Join-Path $packageRoot "python-runtime-requirements.txt") -Force
Copy-Item (Join-Path $PSScriptRoot "package-manifest.json") (Join-Path $packageRoot "package-manifest.json") -Force

$wheelhousePath = Join-Path $packageRoot "wheelhouse"
New-Item -ItemType Directory -Force -Path $wheelhousePath | Out-Null

$pythonCommand = Get-Command py -ErrorAction SilentlyContinue
if ($pythonCommand) {
  $pythonExe = "py"
  $pythonArgs = @("-3")
} else {
  $pythonCommand = Get-Command python -ErrorAction SilentlyContinue
  if (-not $pythonCommand) {
    throw "Python was not found. Install Python 3 first, then run this packaging script again."
  }
  $pythonExe = "python"
  $pythonArgs = @()
}

$pipDownloadArgs = @(
  "-m",
  "pip",
  "download",
  "--dest",
  $wheelhousePath,
  "--only-binary=:all:",
  "--platform",
  $TargetPythonPlatform,
  "--python-version",
  $TargetPythonVersion,
  "--implementation",
  "cp",
  "--abi",
  $TargetPythonAbi,
  "-r",
  (Join-Path $packageRoot "python-runtime-requirements.txt")
)

& $pythonExe @pythonArgs @pipDownloadArgs
if ($LASTEXITCODE -ne 0) {
  throw "Failed to download Python runtime wheels for CPython $TargetPythonVersion ($TargetPythonAbi, $TargetPythonPlatform)."
}

if (Test-Path $zipPath) {
  Remove-Item $zipPath -Force
}

Compress-Archive -Path (Join-Path $packageRoot "*") -DestinationPath $zipPath -Force

Write-Host "Package created:"
Write-Host $zipPath
