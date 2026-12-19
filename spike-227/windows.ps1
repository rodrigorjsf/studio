# Spike #227, Windows: run by the maintainer in an ordinary terminal (Windows Terminal or
# PowerShell opened from the Start menu), never from a terminal started by the Claude Desktop.
# Uses the real Claude config (%USERPROFILE%\.claude), where the spike plugin is installed.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File <this file> -Action configure
#   powershell -NoProfile -ExecutionPolicy Bypass -File <this file> -Action folder -Folder "$env:USERPROFILE\.estudio"
#   powershell -NoProfile -ExecutionPolicy Bypass -File <this file> -Action check
#   powershell -NoProfile -ExecutionPolicy Bypass -File <this file> -Action revoke
#
# No token, secret or channel number is printed.
param(
  [Parameter(Mandatory = $true)][ValidateSet('configure', 'folder', 'check', 'revoke')][string]$Action,
  [string]$Folder = ''
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue
$Plugin = 'estudio@studio'
$Tool = 'mcp__plugin_estudio_services__'
$Work = Join-Path $env:USERPROFILE 'estudio-spike-227'
New-Item -ItemType Directory -Force -Path $Work | Out-Null
Set-Location $Work

function Context {
  # A folder newly created under LOCALAPPDATA is redirected only inside the Claude package.
  $probe = Join-Path $env:LOCALAPPDATA ('estudio-spike-probe-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $probe | Out-Null
  $redirected = [bool]((Get-Item $probe -Force).Target)
  Remove-Item $probe -Force
  if ($redirected) { Write-Host '  ! This terminal runs INSIDE the Claude package. Open one from the Start menu.' -ForegroundColor Yellow; exit 1 }
  Write-Host '  ok: this terminal runs outside the Claude package' -ForegroundColor Green
}

function Configure([hashtable]$values) {
  ($values | ConvertTo-Json -Compress) | & claude.cmd plugin configure $Plugin --values-stdin
  & claude.cmd plugin configure $Plugin | Select-String 'google_(client|auth)' | ForEach-Object {
    $line = $_.Line
    $name = ([regex]::Match($line, 'google_[a-z_]+')).Value
    if ($line -match 'not set') { Write-Host "  - $name not set" } else { Write-Host "  - $name set" }
  }
}

function Run([string[]]$tools, [string]$prompt) {
  $ErrorActionPreference = 'Continue'
  if (-not $env:CLAUDE_CODE_OAUTH_TOKEN -and (Get-Command wsl.exe -ErrorAction SilentlyContinue)) {
    # The maintainer's long-lived token, kept in WSL; set for this script's process only.
    $token = (& wsl.exe -e sh -c 'cat "$HOME/.config/claude-code/setup-token" 2>/dev/null' | Out-String).Trim()
    if ($token) { $env:CLAUDE_CODE_OAUTH_TOKEN = $token; Write-Host '  using the long-lived token kept in WSL (this process only)' }
    Remove-Variable token
  }
  $allowed = ($tools | ForEach-Object { $Tool + $_ }) -join ','
  $lines = & claude.cmd -p --output-format stream-json --verbose --allowedTools $allowed -- $prompt 2>&1 | ForEach-Object { "$_" }
  $results = 0
  foreach ($line in $lines) {
    try { $event = $line | ConvertFrom-Json } catch { if ($line.Trim()) { Write-Host "  claude: $line" -ForegroundColor Yellow }; continue }
    if ($event.type -eq 'result' -and $event.is_error) { Write-Host "  claude failed: $($event.result)" -ForegroundColor Red }
    if ($event.type -eq 'user') { $results += @($event.message.content | Where-Object { $_.type -eq 'tool_result' }).Count }
    if ($event.type -eq 'assistant') {
      foreach ($part in $event.message.content) { if ($part.type -eq 'tool_use' -and $part.name -like "$Tool*") { Write-Host ('CALL ' + $part.name.Replace($Tool, '') + ' ' + ($part.input | ConvertTo-Json -Compress)) -ForegroundColor Cyan } }
    }
    if ($event.type -eq 'user') {
      foreach ($part in $event.message.content) {
        if ($part.type -ne 'tool_result') { continue }
        $text = if ($part.content -is [string]) { $part.content } else { ($part.content | ForEach-Object { $_.text }) -join '' }
        if (-not $text) { continue }
        $text = $text -replace '"(channelViewCount|last28DaysViews)":"?[0-9]+"?', '"$1":"<n>"'
        Write-Host $text
      }
    }
  }
  if ($results -eq 0) { Write-Host '  ! No tool ran. If claude asked for a login, run claude.cmd, then /login, then /exit, and try again.' -ForegroundColor Yellow }
}

switch ($Action) {
  'configure' {
    Context
    Write-Host 'Google Auth Platform > Clients > your Desktop client: copy the Client ID and the Client secret.'
    do { $id = (Read-Host 'Client ID').Trim() } until ($id -match '^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$')
    $secure = Read-Host 'Client secret (hidden)' -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $secret = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    Configure @{ google_client_id = $id; google_client_secret = $secret.Trim(); google_auth_dir = $Folder }
    Remove-Variable secret
    Write-Host 'Saved. It applies to the next new Claude Code session (Desktop Code tab or CLI).'
  }
  'folder' {
    Configure @{ google_auth_dir = $Folder }
    Write-Host 'Saved. It applies to the next new Claude Code session (Desktop Code tab or CLI).'
  }
  'check' {
    Context
    Run @('spike_google_status', 'spike_google_read') 'One call each, in order: spike_google_status; spike_google_read with mode "refresh". Make every call even if one fails. Do not call any other tool. Reply only "done".'
  }
  'revoke' {
    Context
    Run @('spike_google_revoke', 'spike_google_read', 'spike_google_status') 'One call each, in order: spike_google_revoke with forgetFile false; spike_google_read with mode "refresh"; spike_google_status. Make every call even if one fails. Do not call any other tool. Reply only "done".'
  }
}
