# Stops the Invento Print Helper and removes it from Windows startup.
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'Invento Print Helper.lnk'
Remove-Item -Path $link -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
  Where-Object { $_.CommandLine -like '*InventoPrintHelper.ps1*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Write-Host 'Invento Print Helper removed.'
