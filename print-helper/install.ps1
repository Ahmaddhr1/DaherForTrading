# Adds the Invento Print Helper to Windows startup (for this user) and starts it.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$script = Join-Path $here 'InventoPrintHelper.ps1'
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'Invento Print Helper.lnk'
$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($link)
$s.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$s.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$s.WorkingDirectory = $here
$s.WindowStyle = 7
$s.Save()
Start-Process -FilePath $s.TargetPath -ArgumentList $s.Arguments -WindowStyle Hidden
Write-Host 'Installed. The Invento Print Helper now runs and starts with Windows.'
