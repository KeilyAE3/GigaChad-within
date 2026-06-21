param(
  [string]$OutputDir = "release-packages",
  [string]$PackageName = "GigaChad-within"
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$stagingRoot = Join-Path $repoRoot ".package-staging"
$packageRoot = Join-Path $stagingRoot $PackageName
$outputRoot = Join-Path $repoRoot $OutputDir
$zipPath = Join-Path $outputRoot "$PackageName.zip"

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

$desktopMateReleaseSource = Join-Path $repoRoot "DesktopMate\release\win-unpacked"
if (Test-Path $desktopMateReleaseSource) {
  $desktopMateReleaseTarget = Join-Path $packageRoot "DesktopMate\release\win-unpacked"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $desktopMateReleaseTarget) | Out-Null
  Copy-Item $desktopMateReleaseSource $desktopMateReleaseTarget -Recurse -Force
} else {
  Write-Warning "DesktopMate release build was not found: $desktopMateReleaseSource"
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

function Test-PythonCommand {
  param(
    [string]$Command,
    [string[]]$Arguments = @()
  )

  $previousErrorActionPreference = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & $Command @Arguments --version > $null 2> $null
    return $LASTEXITCODE -eq 0
  } finally {
    $ErrorActionPreference = $previousErrorActionPreference
  }
}

$pythonExe = $null
$pythonArgs = @()

if ((Get-Command py -ErrorAction SilentlyContinue) -and (Test-PythonCommand "py" @("-3.11"))) {
  $pythonExe = "py"
  $pythonArgs = @("-3.11")
} elseif ((Get-Command py -ErrorAction SilentlyContinue) -and (Test-PythonCommand "py" @("-3"))) {
  $pythonExe = "py"
  $pythonArgs = @("-3")
} elseif ((Get-Command python -ErrorAction SilentlyContinue) -and (Test-PythonCommand "python")) {
  $pythonExe = "python"
  $pythonArgs = @()
} else {
  throw "Python 3.11 or compatible python was not found. Install Python 3.11 first, then run this packaging script again."
}

& $pythonExe @pythonArgs -m pip download `
  --dest $wheelhousePath `
  --only-binary=:all: `
  -r (Join-Path $packageRoot "python-runtime-requirements.txt")

if ($LASTEXITCODE -ne 0) {
  throw "pip download failed. Check Python and requirement compatibility."
}

if (Test-Path $zipPath) {
  Remove-Item $zipPath -Force
}

Compress-Archive -Path (Join-Path $packageRoot "*") -DestinationPath $zipPath -Force

Write-Host "Package created:"
Write-Host $zipPath
