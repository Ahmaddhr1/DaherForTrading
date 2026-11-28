@echo off
rem Starts the Invento Print Helper now and every time Windows starts.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
pause
