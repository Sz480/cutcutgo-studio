$ErrorActionPreference = 'Stop'

$projectRoot = $PSScriptRoot
$frontendDir = Join-Path $projectRoot 'studio\frontend'
$nodeModulesDir = Join-Path $frontendDir 'node_modules'
$backendPython = Join-Path $projectRoot '.venv\Scripts\python.exe'
$electronViteCmd = Join-Path $nodeModulesDir '.bin\electron-vite.cmd'
$electronExe = Join-Path $nodeModulesDir 'electron\dist\electron.exe'

if (-not (Get-Command 'npm.cmd' -ErrorAction SilentlyContinue)) {
    Write-Host 'npm was not found. Install Node.js LTS, then open a new PowerShell window.' -ForegroundColor Red
    exit 1
}

if (-not (Test-Path $backendPython)) {
    Write-Host 'Project Python environment is missing. Install Python 3.11, then run:' -ForegroundColor Red
    Write-Host '  py -3.11 -m venv .venv' -ForegroundColor Red
    Write-Host '  .\.venv\Scripts\python.exe -m pip install -r studio\backend\requirements.txt' -ForegroundColor Red
    exit 1
}

$pythonVersion = & $backendPython -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')"
if ($LASTEXITCODE -ne 0 -or $pythonVersion -ne '3.11') {
    Write-Host "The project environment must use Python 3.11 (found $pythonVersion). Recreate .venv with Python 3.11." -ForegroundColor Red
    exit 1
}

& $backendPython -c 'import fastapi, uvicorn, pydantic, serial, PIL, vtracer, multipart' 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host 'Backend packages are missing. Run: .\.venv\Scripts\python.exe -m pip install -r studio\backend\requirements.txt' -ForegroundColor Red
    exit 1
}

if (-not (Test-Path $electronViteCmd) -or -not (Test-Path $electronExe)) {
    Write-Host 'Frontend dependencies are missing or incomplete. Run: cd studio\frontend; npm ci' -ForegroundColor Red
    exit 1
}

Push-Location $frontendDir
try {
    & npm.cmd run dev
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
