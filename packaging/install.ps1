param(
  [string]$PackageRoot = $PSScriptRoot,
  [string]$PythonVersion = "3.11"
)

$ErrorActionPreference = "Stop"

$requirementsPath = Join-Path $PackageRoot "python-runtime-requirements.txt"
$wheelhousePath = Join-Path $PackageRoot "wheelhouse"
$venvPath = Join-Path $PackageRoot ".venv"

if (-not (Test-Path $requirementsPath)) {
  throw "Missing requirements file: $requirementsPath"
}

if (-not (Test-Path $wheelhousePath)) {
  throw "Missing wheelhouse directory: $wheelhousePath"
}

$pythonCommand = Get-Command py -ErrorAction SilentlyContinue
if ($pythonCommand) {
  $pythonExe = "py"
  $pythonArgs = @("-$PythonVersion")
} else {
  $pythonCommand = Get-Command python -ErrorAction SilentlyContinue
  if (-not $pythonCommand) {
    throw "Python was not found. Install Python 3 first, then run this installer again."
  }
  $pythonExe = "python"
  $pythonArgs = @()
}

& $pythonExe @pythonArgs --version | Out-Null
if ($LASTEXITCODE -ne 0) {
  throw "Python $PythonVersion was not found. Install Python $PythonVersion first, then run this installer again."
}

if (-not (Test-Path $venvPath)) {
  & $pythonExe @pythonArgs -m venv $venvPath
}

$venvPython = Join-Path $venvPath "Scripts\python.exe"
if (-not (Test-Path $venvPython)) {
  throw "Virtual environment Python was not created: $venvPython"
}

& $venvPython -m pip install --no-index --find-links $wheelhousePath -r $requirementsPath

Write-Host "Python runtime is ready:"
Write-Host $venvPython
