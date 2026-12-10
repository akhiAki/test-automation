<#
 Create the runtime folders next to the tool code and check prerequisites.
 Safe to run many times. Run on the machine that will run the tool:

   powershell -ExecutionPolicy Bypass -File scripts/init-layout.ps1 [-InitProjectsRepo]

 -InitProjectsRepo  also turns projects/ into its own git repository (for the internal GitLab)
                    with a .gitignore that keeps clones, work trees, virtualenvs, .env and state out.
#>
param([switch]$InitProjectsRepo)

$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent

function Say([string]$m) { Write-Host ('==> ' + $m) -ForegroundColor Cyan }
function Ok([string]$m) { Write-Host ('    ok   ' + $m) -ForegroundColor Green }
function Warn([string]$m) { Write-Host ('    WARN ' + $m) -ForegroundColor Yellow }

Say ('Tool root: ' + $Root)

Say 'Creating folders'
$dirs = @('config', 'tools/browsers', 'tools/venv', 'tools/db', 'tools/bin', 'docs-library', 'projects', 'runs', 'reports', 'releases')
foreach ($d in $dirs) {
  $p = Join-Path $Root $d
  if (Test-Path $p) { Ok ($d + ' (exists)') }
  else { New-Item -ItemType Directory -Force -Path $p | Out-Null; Ok ($d + ' (created)') }
}

Say 'Creating local settings from the examples (only if missing)'
$pairs = @(
  @('config/.env.example', 'config/.env'),
  @('config/model-profile.example.yaml', 'config/model-profile.yaml')
)
foreach ($pair in $pairs) {
  $from = Join-Path $Root $pair[0]
  $to = Join-Path $Root $pair[1]
  if (Test-Path $to) { Ok ($pair[1] + ' (exists)') }
  elseif (Test-Path $from) { Copy-Item $from $to; Ok ($pair[1] + ' (created; edit it)') }
  else { Warn ('missing example: ' + $pair[0]) }
}

$envFile = Join-Path $Root 'config/.env'
if (Test-Path $envFile) {
  icacls $envFile /inheritance:r /grant:r ($env:USERNAME + ':(R,W)') | Out-Null
  if ($LASTEXITCODE -eq 0) { Ok 'config/.env is readable only by the current user' }
  else { Warn 'could not restrict permissions on config/.env' }
}

Say 'Checking prerequisites'
function Get-Ver([string]$cmd, [string]$arg) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { return $null }
  return ((& $cmd $arg 2>&1) | Out-String).Trim()
}
$nodeV = Get-Ver 'node' '--version'
if (-not $nodeV) { Warn 'node not found (need 22.18 or newer)' }
else {
  $nv = [version]($nodeV.TrimStart('v').Split('-')[0])
  if ($nv -ge [version]'22.18.0') { Ok ('node ' + $nodeV) }
  else { Warn ('node ' + $nodeV + ' is older than 22.18') }
}
foreach ($t in @(@('git', '--version'), @('yarn', '--version'), @('python', '--version'), @('docker', '--version'))) {
  $v = Get-Ver $t[0] $t[1]
  if ($v) { Ok ($t[0] + ': ' + $v) } else { Warn ($t[0] + ' not found') }
}

if ($InitProjectsRepo) {
  Say 'Preparing projects/ as its own git repository'
  $projects = Join-Path $Root 'projects'
  if (-not (Test-Path (Join-Path $projects '.git'))) {
    if (Get-Command git -ErrorAction SilentlyContinue) {
      git -C $projects init | Out-Null
      Ok 'git repository created (add your internal GitLab remote yourself)'
    }
    else { Warn 'git not found; projects/ was not initialised' }
  }
  else { Ok 'projects/ is already a git repository' }
  $gi = Join-Path $projects '.gitignore'
  if (-not (Test-Path $gi)) {
    $rules = @('*/repo/', '*/work/', '*/.venv/', '*/.env', '*/state/')
    [System.IO.File]::WriteAllText($gi, (($rules -join [Environment]::NewLine) + [Environment]::NewLine), (New-Object System.Text.UTF8Encoding $false))
    Ok 'projects/.gitignore written'
  }
}

Write-Host ''
Say 'Next: edit config/.env and config/model-profile.yaml, then follow the checklist in docs/USAGE.md.'
