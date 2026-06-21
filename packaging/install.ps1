param(
  [string]$PackageRoot = $PSScriptRoot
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
  throw "Python 3.11 or compatible python was not found. Install Python 3.11 first, then run this installer again."
}

if (-not (Test-Path $venvPath)) {
  & $pythonExe @pythonArgs -m venv $venvPath
  if ($LASTEXITCODE -ne 0) {
    throw "Virtual environment creation failed."
  }
}

$venvPython = Join-Path $venvPath "Scripts\python.exe"
if (-not (Test-Path $venvPython)) {
  throw "Virtual environment Python was not created: $venvPython"
}

& $venvPython -m pip install --no-index --find-links $wheelhousePath -r $requirementsPath
if ($LASTEXITCODE -ne 0) {
  throw "Python package installation failed."
}

Write-Host "Python runtime is ready:"
Write-Host $venvPython
