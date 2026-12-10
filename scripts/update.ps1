<#
 Install or update the tool from a release zip. Run on machine B, from anywhere:

   powershell -ExecutionPolicy Bypass -File scripts/update.ps1 -Zip <path-to-zip> [-Sha256 <hash>] [-SkipInstall]

 Rollback to a backup made by an earlier update:

   powershell -ExecutionPolicy Bypass -File scripts/update.ps1 -Zip releases/backup-<version>-<time>.zip -SkipHash

 What it does: verifies the checksum, backs up the code that will be replaced (releases/backup-*.zip),
 replaces the tool code, docs, templates and scripts, installs dependencies if the project has any,
 and runs a smoke test.

 What it never touches: config (except the *.example files), projects, tools, docs-library, runs,
 reports, releases, node_modules. Do not edit tracked files in place: they are replaced on update.
 Put local changes in config/ or in projects/<name>/.
#>
param(
  [Parameter(Mandatory = $true)][string]$Zip,
  [string]$Sha256 = '',
  [switch]$SkipHash,
  [switch]$SkipInstall
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
$Releases = Join-Path $Root 'releases'
$Protected = @('config', 'projects', 'tools', 'docs-library', 'runs', 'reports', 'releases', 'node_modules', '.git')

function Say([string]$m) { Write-Host ('==> ' + $m) -ForegroundColor Cyan }
function Fail([string]$m) { Write-Host ('ERROR: ' + $m) -ForegroundColor Red; exit 1 }

if (-not (Test-Path $Zip)) { Fail ('Zip not found: ' + $Zip) }
$Zip = (Resolve-Path $Zip).Path

# 1. Verify the checksum
if ($SkipHash) { Write-Host 'WARNING: checksum verification skipped.' -ForegroundColor Yellow }
else {
  $expected = $Sha256
  if (-not $expected) {
    $hashFile = $Zip + '.sha256'
    if (-not (Test-Path $hashFile)) { Fail 'No checksum found. Put <zip>.sha256 next to the zip, pass -Sha256 <hash>, or use -SkipHash for a local backup.' }
    $expected = ((Get-Content $hashFile -Raw).Trim().Split(' '))[0]
  }
  $actual = (Get-FileHash $Zip -Algorithm SHA256).Hash
  if ($actual.ToLower() -ne $expected.ToLower()) { Fail ('Checksum mismatch. Expected ' + $expected + ' but the file is ' + $actual) }
  Say 'Checksum OK'
}

# 2. Extract to a temporary folder
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ('qa-update-' + [guid]::NewGuid().ToString('N'))
Say 'Extracting'
Expand-Archive -Path $Zip -DestinationPath $tmp -Force
$src = $tmp
$top = @(Get-ChildItem $tmp -Force)
if ($top.Count -eq 1 -and $top[0].PSIsContainer) { $src = $top[0].FullName }
if (-not (Test-Path (Join-Path $src 'package.json'))) {
  Remove-Item $tmp -Recurse -Force
  Fail 'The zip does not look like a release (no package.json).'
}

$newVersion = ((Get-Content (Join-Path $src 'package.json') -Raw) | ConvertFrom-Json).version
$oldVersion = 'none'
$oldPkg = Join-Path $Root 'package.json'
if (Test-Path $oldPkg) { $oldVersion = ((Get-Content $oldPkg -Raw) | ConvertFrom-Json).version }

# 3. Back up what will be replaced
$managed = @(Get-ChildItem $src -Force | Where-Object { $Protected -notcontains $_.Name } | ForEach-Object { $_.Name })
$existing = @($managed | Where-Object { Test-Path (Join-Path $Root $_) } | ForEach-Object { Join-Path $Root $_ })
$backup = ''
if ($existing.Count -gt 0) {
  New-Item -ItemType Directory -Force -Path $Releases | Out-Null
  $backup = Join-Path $Releases ('backup-{0}-{1}.zip' -f $oldVersion, (Get-Date -Format 'yyyyMMdd-HHmmss'))
  Say ('Backing up the current code to ' + $backup)
  Compress-Archive -Path $existing -DestinationPath $backup -Force
}

# 4. Replace the code (scripts are copied over last and never deleted while running)
Say ('Installing version ' + $newVersion + ' (was ' + $oldVersion + ')')
foreach ($name in ($managed | Where-Object { $_ -ne 'scripts' })) {
  $from = Join-Path $src $name
  $to = Join-Path $Root $name
  if ((Get-Item $from -Force).PSIsContainer) {
    if (Test-Path $to) { Remove-Item $to -Recurse -Force }
    Copy-Item $from $to -Recurse -Force
  }
  else { Copy-Item $from $to -Force }
}

$srcCfg = Join-Path $src 'config'
if (Test-Path $srcCfg) {
  $dstCfg = Join-Path $Root 'config'
  New-Item -ItemType Directory -Force -Path $dstCfg | Out-Null
  Get-ChildItem $srcCfg -Force -File |
    Where-Object { $_.Name -like '*.example.*' -or $_.Name -eq '.env.example' } |
    ForEach-Object { Copy-Item $_.FullName (Join-Path $dstCfg $_.Name) -Force }
}

$srcScripts = Join-Path $src 'scripts'
if (Test-Path $srcScripts) {
  New-Item -ItemType Directory -Force -Path (Join-Path $Root 'scripts') | Out-Null
  Copy-Item (Join-Path $srcScripts '*') (Join-Path $Root 'scripts') -Recurse -Force
}

# 5. Install dependencies, if the project declares any
if (-not $SkipInstall) {
  $pkg = (Get-Content (Join-Path $Root 'package.json') -Raw) | ConvertFrom-Json
  $names = @($pkg.PSObject.Properties.Name)
  if (($names -contains 'dependencies') -or ($names -contains 'devDependencies')) {
    if (Get-Command yarn -ErrorAction SilentlyContinue) {
      Say 'Installing dependencies with yarn'
      Push-Location $Root
      $yv = (yarn --version | Out-String).Trim()
      if ($yv.StartsWith('1.')) { yarn install --frozen-lockfile } else { yarn install --immutable }
      Pop-Location
    }
    else { Write-Host 'WARNING: yarn not found; install the dependencies manually.' -ForegroundColor Yellow }
  }
  else { Say 'No dependencies to install' }
}

# 6. Smoke test
Say 'Smoke test'
Push-Location $Root
$out = (node src/cli.ts version 2>&1 | Out-String).Trim()
$code = $LASTEXITCODE
Pop-Location
if ($code -ne 0) { Write-Host ('Smoke test FAILED: ' + $out) -ForegroundColor Red }
else { Write-Host ('qa version: ' + $out) -ForegroundColor Green }

# 7. Record and clean up
New-Item -ItemType Directory -Force -Path $Releases | Out-Null
$logLine = '{0}  {1} -> {2}  {3}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $oldVersion, $newVersion, (Split-Path $Zip -Leaf)
Add-Content -Path (Join-Path $Releases 'history.log') -Value $logLine
Remove-Item $tmp -Recurse -Force

Write-Host ''
Say 'Done.'
if ($backup) { Write-Host ('To roll back: scripts/update.ps1 -Zip ' + $backup + ' -SkipHash') }
