<#
.SYNOPSIS
  Converts the MPLAB X / build.py hex into a UF2, checks it and optionally flashes it.

.DESCRIPTION
  Run this on the machine that has the USB drive access (private notebook).
  Steps: find hex -> sha256 -> hex2uf2 -> sha256 + info -> compare with the rollback
  image (if present) -> optionally copy to the CutcutGo drive (-Flash).
  Nothing is flashed unless you pass -Flash. Only the bootloader build
  (configuration cutcutgo_bl) may be flashed.

.PARAMETER Hex
  Hex file. Default: the MPLAB X output firmware\cutcutgo.X\dist\cutcutgo_bl\production\...hex

.PARAMETER Baseline
  The unmodified source with XC32 4.45 + DFP 1.5.259: expect the known hex and UF2 hashes
  (see firmware/DEVLOG.md, Build 1b/1c). Stops if they differ.

.PARAMETER Flash
  After the checks, copy the UF2 to the CutcutGo drive (device must be in bootloader mode:
  hold Power + Pause while powering on). Asks for confirmation first.

.EXAMPLE
  pwsh firmware\tools\make-uf2.ps1 -Baseline
  pwsh firmware\tools\make-uf2.ps1 -Baseline -Flash
#>
[CmdletBinding()]
param(
    [string]$Hex,
    [string]$Out,
    [switch]$Baseline,
    [switch]$Flash
)

$ErrorActionPreference = 'Stop'

$BaselineHex = 'beb7d6a14e8f47350ea165dffbfcaeedf3680e7d11197727270e4442ec593478'
$BaselineUf2Prefix = 'f948463e86ffc99e'

$Tools = $PSScriptRoot
$Firmware = Split-Path $Tools -Parent
if (-not $Hex) { $Hex = Join-Path $Firmware 'cutcutgo.X\dist\cutcutgo_bl\production\cutcutgo.X.production.hex' }
if (-not $Out) { $Out = Join-Path $Firmware 'build\uf2\cutcutgo.uf2' }
$Rollback = Join-Path $Firmware 'backup\Cutcutgo_maker1_bootloader_app.uf2'
$Uf2Tool = Join-Path $Tools 'uf2tool.py'

if (-not (Test-Path $Hex)) { throw "Hex not found: $Hex (build in MPLAB X, configuration cutcutgo_bl, first)" }
if ($Hex -match 'standalone') { throw 'Standalone hex: this is for a programmer and would overwrite the bootloader. Use the cutcutgo_bl build.' }

$py = Get-Command python -ErrorAction SilentlyContinue
if (-not $py) { $py = Get-Command py -ErrorAction SilentlyContinue }
if (-not $py) { throw 'Python not found in PATH.' }

New-Item -ItemType Directory -Force (Split-Path $Out -Parent) | Out-Null

$hexHash = (Get-FileHash $Hex -Algorithm SHA256).Hash.ToLower()
Write-Host "Hex   : $Hex"
Write-Host "sha256: $hexHash"
if ($Baseline) {
    if ($hexHash -ne $BaselineHex) {
        throw "Hex hash differs from the baseline ($BaselineHex). Wrong XC32 / DFP 1.5.259 / modified source? Not converting."
    }
    Write-Host 'Hex hash matches the baseline.' -ForegroundColor Green
}

& $py.Source $Uf2Tool hex2uf2 $Hex $Out
if ($LASTEXITCODE -ne 0) { throw 'hex2uf2 failed.' }

$uf2Hash = (Get-FileHash $Out -Algorithm SHA256).Hash.ToLower()
Write-Host ''
Write-Host "UF2   : $Out"
Write-Host "sha256: $uf2Hash"
& $py.Source $Uf2Tool info $Out
if ($Baseline) {
    if (-not $uf2Hash.StartsWith($BaselineUf2Prefix)) { throw "UF2 hash differs from the baseline ($BaselineUf2Prefix...)." }
    Write-Host 'UF2 hash matches the baseline.' -ForegroundColor Green
}

if (Test-Path $Rollback) {
    Write-Host ''
    Write-Host 'Comparison with the official image (differences are expected, compiler 4.45 vs 4.35):'
    & $py.Source $Uf2Tool compare $Rollback $Out | Select-Object -First 3
} else {
    Write-Host ''
    Write-Host "Rollback UF2 not present here ($Rollback). Keep a copy ready before flashing." -ForegroundColor Yellow
}

if (-not $Flash) {
    Write-Host ''
    Write-Host 'Not flashed. Put the device in bootloader mode (hold Power + Pause while powering on) and run again with -Flash, or copy the UF2 to the drive yourself.'
    return
}

$vol = Get-Volume | Where-Object { $_.DriveLetter -and $_.FileSystemLabel -like 'cutcutgo*' } | Select-Object -First 1
if (-not $vol) { throw 'No CutcutGo drive found. Is the device in bootloader mode (Power + Pause held while powering on)?' }
$dest = "$($vol.DriveLetter):\"
$answer = Read-Host "Copy $Out to $dest ($($vol.FileSystemLabel)) and flash? Type yes"
if ($answer -ne 'yes') { Write-Host 'Aborted, nothing copied.'; return }
Copy-Item $Out (Join-Path $dest 'cutcutgo.uf2')
Write-Host 'Copied. The device restarts by itself; check the LED (white) and then connect the app.' -ForegroundColor Green
