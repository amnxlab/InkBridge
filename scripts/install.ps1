<#
.SYNOPSIS
  Install or update the InkBridge plugin in an Obsidian vault (any vault).

.EXAMPLE
  .\scripts\install.ps1 -Vault "D:\Notes\MyVault" -Folder "Attachments/InkBridge" -Enable -Hotkey
  .\scripts\install.ps1 -Vault "D:\Notes\NewVault" -Enable -Hotkey
  .\scripts\install.ps1 -UpdateAll        # refresh every vault that already has InkBridge

.NOTES
  Copies dist\main.js, manifest.json and styles.css to <vault>\.obsidian\plugins\inkbridge\.
  Keeps the vault's existing InkBridge settings (data.json). Never touches notes.
  Paired iPads are stored per computer (%USERPROFILE%\.inkbridge), so a device paired
  once works in every vault.
#>
[CmdletBinding()]
param(
  [string]$Vault,
  [switch]$UpdateAll,
  [string]$Folder,
  [int]$Port,
  [switch]$Enable,
  [switch]$Hotkey,
  [string]$Dist
)
$ErrorActionPreference = "Stop"
if (-not $Dist) { $Dist = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) "..\dist" }
$Utf8 = New-Object System.Text.UTF8Encoding($false)   # Obsidian expects JSON without a BOM

function Write-Json([string]$Path, $Object) {
  [IO.File]::WriteAllText($Path, ($Object | ConvertTo-Json -Depth 10), $Utf8)
}
function Read-Json([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  $raw = [IO.File]::ReadAllText($Path)
  if ($raw.Trim() -eq "") { return $null }
  return $raw | ConvertFrom-Json
}

$files = "main.js", "manifest.json", "styles.css"
foreach ($f in $files) {
  if (-not (Test-Path -LiteralPath (Join-Path $Dist $f))) { throw "dist\$f is missing. Build first: npm run build" }
}
$version = (Read-Json (Join-Path $Dist "manifest.json")).version

function Install-InkBridge([string]$VaultPath, [bool]$IsUpdate) {
  $obs = Join-Path $VaultPath ".obsidian"
  if (-not (Test-Path -LiteralPath $obs)) { throw "$VaultPath is not an Obsidian vault (no .obsidian folder). Open it in Obsidian once first." }
  $target = Join-Path $obs "plugins\inkbridge"
  New-Item -ItemType Directory -Force -Path $target | Out-Null
  foreach ($f in $files) { Copy-Item -LiteralPath (Join-Path $Dist $f) -Destination (Join-Path $target $f) -Force }
  Write-Host "InkBridge $version -> $target"
  if ($IsUpdate) { return }

  # Per-vault settings (only the keys given; everything else keeps its current value)
  $dataPath = Join-Path $target "data.json"
  $data = Read-Json $dataPath
  if ($null -eq $data) { $data = [pscustomobject]@{} }
  $changed = $false
  if ($Folder) {
    if ($Folder -match '(^|[\\/])\.\.([\\/]|$)' -or $Folder -match '^[\\/]' -or $Folder -match '^[A-Za-z]:') { throw "Folder must be a path inside the vault, e.g. Attachments/InkBridge" }
    $data | Add-Member -NotePropertyName folder -NotePropertyValue ($Folder -replace '\\', '/') -Force; $changed = $true
  }
  if ($Port) { $data | Add-Member -NotePropertyName port -NotePropertyValue $Port -Force; $changed = $true }
  if ($changed) { Write-Json $dataPath $data; Write-Host "  settings: $($data | ConvertTo-Json -Compress)" }

  if ($Enable) {
    $cpPath = Join-Path $obs "community-plugins.json"
    $list = @(Read-Json $cpPath)
    $list = @($list | Where-Object { $_ })
    if ($list -notcontains "inkbridge") {
      $list += "inkbridge"
      [IO.File]::WriteAllText($cpPath, (ConvertTo-Json -InputObject $list), $Utf8)
      Write-Host "  enabled in community-plugins.json"
    } else { Write-Host "  already enabled" }
  }

  if ($Hotkey) {
    $hkPath = Join-Path $obs "hotkeys.json"
    $hk = Read-Json $hkPath
    if ($null -eq $hk) { $hk = [pscustomobject]@{} }
    $taken = $null
    foreach ($p in $hk.PSObject.Properties) {
      foreach ($b in @($p.Value)) {
        $mods = @($b.modifiers) | Sort-Object
        if ($b.key -eq "I" -and (($mods -join ",") -eq "Alt,Mod" -or ($mods -join ",") -eq "Alt,Ctrl")) { $taken = $p.Name }
      }
    }
    if ($hk.PSObject.Properties.Name -contains "inkbridge:start-writing") { Write-Host "  hotkey: Start writing already has a binding - left unchanged" }
    elseif ($taken) { Write-Host "  hotkey: Ctrl+Alt+I is already used by '$taken' - NOT assigned. Pick another key in Settings > Hotkeys." -ForegroundColor Yellow }
    else {
      $hk | Add-Member -NotePropertyName "inkbridge:start-writing" -NotePropertyValue @(@{ modifiers = @("Mod", "Alt"); key = "I" }) -Force
      Write-Json $hkPath $hk
      Write-Host "  hotkey: Ctrl+Alt+I -> InkBridge: Start writing"
    }
  }
}

if ($UpdateAll) {
  $cfg = Read-Json (Join-Path $env:APPDATA "obsidian\obsidian.json")
  if ($null -eq $cfg) { throw "No Obsidian vault list found." }
  $n = 0
  foreach ($v in $cfg.vaults.PSObject.Properties) {
    $p = $v.Value.path
    if (Test-Path -LiteralPath (Join-Path $p ".obsidian\plugins\inkbridge\manifest.json")) { Install-InkBridge $p $true; $n++ }
  }
  Write-Host "Updated $n vault(s)."
} elseif ($Vault) {
  Install-InkBridge (Resolve-Path -LiteralPath $Vault).Path $false
} else {
  throw "Give -Vault <path> or -UpdateAll."
}

if (Get-Process Obsidian -ErrorAction SilentlyContinue) {
  Write-Host ""
  Write-Host "Obsidian is running. To load the new version: Settings > Community plugins > turn InkBridge off and on" -ForegroundColor Yellow
  Write-Host "(or restart Obsidian). If you used -Enable or -Hotkey while Obsidian was open, restart it so it reads them." -ForegroundColor Yellow
}
