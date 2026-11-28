@echo off
rem Stops the Invento Print Helper and removes it from Windows startup.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall.ps1"
pause
