<#
 Build a release zip of the tool. Run on machine A, inside a clone of the repository.

 Usage:
   powershell -ExecutionPolicy Bypass -File scripts/release.ps1 [-Ref HEAD] [-OutDir <folder>]

 Output (default folder: releases/):
   qa-platform-<version>-<commit>.zip
   qa-platform-<version>-<commit>.zip.sha256

 Only files tracked by git at <Ref> are included. Uncommitted changes are not.
#>
param(
  [string]$Ref = 'HEAD',
  [string]$OutDir = ''
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
Set-Location $Root
if (-not $OutDir) { $OutDir = Join-Path $Root 'releases' }

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'git was not found on PATH.' }

$commit = (git rev-parse --short $Ref | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or -not $commit) { throw ('Cannot resolve ref ' + $Ref) }

if (git status --porcelain) {
  Write-Warning 'The working tree has uncommitted changes. They are NOT included; the release is built from the committed state.'
}

$pkgText = (git show ($Ref + ':package.json')) -join [Environment]::NewLine
$version = ($pkgText | ConvertFrom-Json).version

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$name = 'qa-platform-{0}-{1}.zip' -f $version, $commit
$zip = Join-Path $OutDir $name
if (Test-Path $zip) { Remove-Item $zip -Force }

git archive --format=zip --prefix=qa-platform/ -o $zip $Ref
if ($LASTEXITCODE -ne 0) { throw 'git archive failed.' }

$hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
$line = '{0}  {1}' -f $hash, $name
[System.IO.File]::WriteAllText(($zip + '.sha256'), $line + [Environment]::NewLine, (New-Object System.Text.UTF8Encoding $false))

$sizeMb = [math]::Round((Get-Item $zip).Length / 1MB, 2)
Write-Host ''
Write-Host ('Release : ' + $zip)
Write-Host ('Version : {0} ({1}, ref {2})' -f $version, $commit, $Ref)
Write-Host ('Size    : {0} MB' -f $sizeMb)
Write-Host ('SHA256  : ' + $hash)
Write-Host ''
Write-Host 'Copy BOTH files (the zip and the .sha256 file) to the external storage.'
