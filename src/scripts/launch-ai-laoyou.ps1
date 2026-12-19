param(
  [switch]$NoBrowser,
  [int]$Port = 4190,
  [string]$Page = ""
)

# ASCII-only launcher: Windows PowerShell 5.1 safe.
# Starts the local server only when it is not already healthy, then opens the site.

$ErrorActionPreference = "Stop"
$project = Split-Path -Parent $PSScriptRoot
$pagePath = $Page.TrimStart("/")
$url = "http://127.0.0.1:$Port/$pagePath"
$healthUrl = "http://127.0.0.1:$Port/api/health"

function Show-LaunchError([string]$message) {
  try {
    $wsh = New-Object -ComObject WScript.Shell
    [void]$wsh.Popup($message, 0, "AI Laoyou", 16)
  } catch {
    # If a message box cannot be shown, the shortcut will simply do nothing.
  }
}

function Test-LaoyouServer {
  try {
    $response = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 2
    return ($response.StatusCode -eq 200)
  } catch {
    return $false
  }
}

if (-not (Test-LaoyouServer)) {
  $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
  if (-not $nodeCommand) {
    $fallback = "C:\Program Files\nodejs\node.exe"
    if (Test-Path $fallback) {
      $nodePath = $fallback
    } else {
      Show-LaunchError "Node.js 20+ was not found in PATH.`n`nInstall Node.js, or start the server manually:`ncd `"$project`"`nnpm start"
      exit 1
    }
  } else {
    $nodePath = $nodeCommand.Source
  }

  $previousPort = $env:PORT
  $env:PORT = "$Port"
  try {
    Start-Process -FilePath $nodePath -ArgumentList @("server.mjs") -WorkingDirectory $project -WindowStyle Hidden | Out-Null

    $ready = $false
    for ($attempt = 0; $attempt -lt 80; $attempt++) {
      Start-Sleep -Milliseconds 500
      if (Test-LaoyouServer) {
        $ready = $true
        break
      }
    }

    if (-not $ready) {
      Show-LaunchError "The AI Laoyou server did not become ready at $url.`n`nCheck that port $Port is free, then run 'npm start' in:`n$project"
      exit 1
    }
  } finally {
    if ($null -eq $previousPort) {
      Remove-Item Env:PORT -ErrorAction SilentlyContinue
    } else {
      $env:PORT = $previousPort
    }
  }
}

if (-not $NoBrowser) {
  Start-Process $url
}
