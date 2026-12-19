param()

# ASCII-only daily collector entry point for Windows Task Scheduler.
# Runs the full-text Node pipeline, then appends a compact log.

$ErrorActionPreference = "Stop"
$project = Split-Path -Parent $PSScriptRoot
Set-Location $project

$logDir = Join-Path $project "data\logs"
if (-not (Test-Path $logDir)) {
  New-Item -ItemType Directory -Force -Path $logDir | Out-Null
}
$logFile = Join-Path $logDir ("daily-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".log")

$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCommand) {
  $nodePath = $nodeCommand.Source
} elseif (Test-Path "C:\Program Files\nodejs\node.exe") {
  $nodePath = "C:\Program Files\nodejs\node.exe"
} else {
  "Node.js 20+ not found in PATH." | Out-File -FilePath $logFile -Encoding utf8 -Append
  exit 1
}

$scriptPath = Join-Path $project "scripts\collect.mjs"
$stamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
"[$stamp] collect start" | Out-File -FilePath $logFile -Encoding utf8 -Append
try {
  $output = & $nodePath $scriptPath --quiet 2>&1
  $exitCode = $LASTEXITCODE
  if ($null -ne $output) {
    $output | Out-File -FilePath $logFile -Encoding utf8 -Append
  }
  if ($exitCode -ne 0) {
    "[$stamp] collect failed with exit code $exitCode" | Out-File -FilePath $logFile -Encoding utf8 -Append
    exit $exitCode
  }
  "[$stamp] collect ok" | Out-File -FilePath $logFile -Encoding utf8 -Append
  exit 0
} catch {
  "[$stamp] collect exception: $($_.Exception.Message)" | Out-File -FilePath $logFile -Encoding utf8 -Append
  exit 1
}
