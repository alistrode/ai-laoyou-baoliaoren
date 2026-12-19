param(
  [string]$Time = "08:05",
  [string]$TaskName = "AI-Laoyou-Daily"
)

# ASCII-only helper: registers one daily Windows scheduled task for the collector.
# The web server also has its own in-process scheduler while it is running.

$ErrorActionPreference = "Stop"
$project = Split-Path -Parent $PSScriptRoot
$collector = Join-Path $project "scripts\daily-collect.ps1"
$powershell = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"

if (-not (Test-Path $collector)) {
  throw "Collector script not found: $collector"
}

$action = "`"$powershell`" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$collector`""
$create = & schtasks.exe /Create /TN $TaskName /TR $action /SC DAILY /ST $Time /F 2>&1
if ($LASTEXITCODE -ne 0) {
  $create | ForEach-Object { Write-Host $_ }
  throw "schtasks /Create failed with exit code $LASTEXITCODE"
}
$create | ForEach-Object { Write-Host $_ }

$query = & schtasks.exe /Query /TN $TaskName /FO LIST 2>&1
$query | ForEach-Object { Write-Host $_ }
Write-Host ""
Write-Host "Daily collector registered: $TaskName at $Time (Asia/Shanghai local time)."
Write-Host "Collector: $collector"
