$ErrorActionPreference = 'Stop'

$projectRoot = $PSScriptRoot
$frontendDir = Join-Path $projectRoot 'studio\frontend'
$nodeModulesDir = Join-Path $frontendDir 'node_modules'
$electronViteCmd = Join-Path $nodeModulesDir '.bin\electron-vite.cmd'
$electronExe = Join-Path $nodeModulesDir 'electron\dist\electron.exe'

if (-not (Get-Command 'npm.cmd' -ErrorAction SilentlyContinue)) {
    Write-Host 'npm was not found. Install Node.js LTS, then open a new PowerShell window.' -ForegroundColor Red
    exit 1
}

if (-not (Get-Command 'python' -ErrorAction SilentlyContinue)) {
    Write-Host 'python was not found. Install Python and make sure the python command is on PATH.' -ForegroundColor Red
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
