@echo off
rem Starts the Invento Print Helper in the background (no window).
start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0InventoPrintHelper.ps1"
echo Invento Print Helper started. You can close this window.
timeout /t 3 >nul
