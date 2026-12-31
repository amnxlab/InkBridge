@echo off
rem Install InkBridge into a vault:   install.cmd "D:\Path\To\Vault"
rem Update every vault that has it:   install.cmd -UpdateAll
if "%~1"=="" (
  echo Usage: install.cmd "C:\path\to\vault"   ^|   install.cmd -UpdateAll
  exit /b 1
)
if /I "%~1"=="-UpdateAll" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install.ps1" -UpdateAll
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install.ps1" -Vault "%~1" -Enable -Hotkey
)
