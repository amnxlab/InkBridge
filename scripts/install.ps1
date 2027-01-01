<#
.SYNOPSIS
  Install or update the InkBridge plugin in an Obsidian vault (any vault).

.EXAMPLE
  .\scripts\install.ps1 -Vault "D:\Notes\MyVault" -Folder "Attachments/InkBridge" -Enable -Hotkey
  .\scripts\install.ps1 -Vault "D:\Notes\NewVault" -Enable -Hotkey
  .\scripts\install.ps1 -UpdateAll        # refresh every vault that already has InkBridge

.NOTES
  Copies dist\main.js, manifest.json and styles.css to <vault>\.obsidian\plugins\inkbridge\.
  Also puts the handwriting-to-maths model (134 MB, pinned files, SHA-256 checked) in the plugin's
  math\ folder. It is downloaded once to %LOCALAPPDATA%\InkBridge\math-model and copied from there to
  every vault. -NoMath skips it (the plugin then downloads it itself when it starts, unless
  handwriting to maths is turned off in its settings).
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
  [switch]$NoMath,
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

# The maths model: the same files, versions and hashes as src\math\model.ts (a unit test keeps them in step).
$HF = "https://huggingface.co/breezedeus/pix2text-mfr-1.5/resolve/1cef9f0bdcd6a4c63df7de1311fb0894593340cc"
$ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist"
$MathFiles = @(
  @{ name = "encoder_model.onnx"; url = "$HF/encoder_model.onnx"; bytes = 87510770; sha256 = "080a3f660f08bc9ebcacdd96e34be6b6400f8c7e62d7cd0dd8251badc37f610b" },
  @{ name = "decoder_model.onnx"; url = "$HF/decoder_model.onnx"; bytes = 32026253; sha256 = "917deb98e91a0453c5f234f58a0f32f9fb037de8527c7eb4ed394daf9e692f2a" },
  @{ name = "tokenizer.json"; url = "$HF/tokenizer.json"; bytes = 113168; sha256 = "4ffbeb2143e6a38324bb6111b7a8109530d38a076a8439aa5777535f0a32758a" },
  @{ name = "ort-wasm-simd-threaded.wasm"; url = "$ORT/ort-wasm-simd-threaded.wasm"; bytes = 14848852; sha256 = "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d" }
)
function Test-MathFile([string]$Path, $File) {
  if (-not (Test-Path -LiteralPath $Path)) { return $false }
  if ((Get-Item -LiteralPath $Path).Length -ne $File.bytes) { return $false }
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLower() -eq $File.sha256
}
function Get-MathModel {
  # Downloads what the cache is missing; a file whose size or hash is wrong is deleted, never used.
  $cache = Join-Path $env:LOCALAPPDATA "InkBridge\math-model"
  New-Item -ItemType Directory -Force -Path $cache | Out-Null
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $old = $ProgressPreference; $ProgressPreference = "SilentlyContinue"   # the progress bar makes PS 5.1 downloads very slow
  try {
    foreach ($f in $MathFiles) {
      $dst = Join-Path $cache $f.name
      if (Test-MathFile $dst $f) { continue }
      Write-Host ("  maths model: downloading {0} ({1:N1} MB)" -f $f.name, ($f.bytes / 1MB))
      $part = "$dst.part"
      Invoke-WebRequest -Uri $f.url -OutFile $part -UseBasicParsing
      if (-not (Test-MathFile $part $f)) { Remove-Item -LiteralPath $part -Force; throw "$($f.name): size or SHA-256 does not match the pinned file. Nothing was installed for maths; the plugin will try again itself." }
      Move-Item -LiteralPath $part -Destination $dst -Force
    }
  } finally { $ProgressPreference = $old }
  return $cache
}
function Install-MathModel([string]$Target) {
  $dir = Join-Path $Target "math"
  $missing = @($MathFiles | Where-Object { -not (Test-MathFile (Join-Path $dir $_.name) $_) })
  if ($missing.Count -eq 0) { Write-Host "  maths model: already installed"; return }
  $cache = Get-MathModel
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  foreach ($f in $missing) { Copy-Item -LiteralPath (Join-Path $cache $f.name) -Destination (Join-Path $dir $f.name) -Force }
  Write-Host "  maths model -> $dir"
}

function Install-InkBridge([string]$VaultPath, [bool]$IsUpdate) {
  $obs = Join-Path $VaultPath ".obsidian"
  if (-not (Test-Path -LiteralPath $obs)) { throw "$VaultPath is not an Obsidian vault (no .obsidian folder). Open it in Obsidian once first." }
  $target = Join-Path $obs "plugins\inkbridge"
  New-Item -ItemType Directory -Force -Path $target | Out-Null
  foreach ($f in $files) { Copy-Item -LiteralPath (Join-Path $Dist $f) -Destination (Join-Path $target $f) -Force }
  Write-Host "InkBridge $version -> $target"
  if (-not $NoMath) {
    try { Install-MathModel $target } catch { Write-Host "  maths model NOT installed: $($_.Exception.Message)" -ForegroundColor Yellow }
  }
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
