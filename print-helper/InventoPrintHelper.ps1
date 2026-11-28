<#
  Invento Print Helper
  --------------------
  Lets Invento (in Chrome/Edge/Firefox) print receipts and barcode labels
  straight to any printer installed in Windows - USB, network or Bluetooth -
  through the printer's own Windows driver. No print window, and no
  "Windows is using this printer's driver" problem.

  It listens only on this computer (http://127.0.0.1:17777) and only answers
  web pages whose address is in allowedOrigins (config.json next to this file).

    GET  /status    -> { ok, version }
    GET  /printers  -> { printers: [ { name, default } ] }
    POST /print     <- { printer, title, data }  (data = base64 raw printer bytes)

  Works with Windows PowerShell 5.1 (built into Windows 10/11). Nothing to install.
#>
param([int]$Port = 17777)

$ErrorActionPreference = 'Stop'
$Version = '1.0.0'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$LogDir = Join-Path $env:LOCALAPPDATA 'InventoPrintHelper'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$LogFile = Join-Path $LogDir 'helper.log'

function Write-Log([string]$msg) {
  $line = "{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $msg
  try { Add-Content -Path $LogFile -Value $line -Encoding UTF8 } catch {}
  Write-Host $line
}

# Web pages allowed to print. Add your own domain in config.json if it isn't covered.
$AllowedOrigins = @(
  'https://getinvento.app', 'https://*.getinvento.app',
  'https://*.vercel.app',
  'http://localhost', 'http://localhost:*', 'http://127.0.0.1', 'http://127.0.0.1:*'
)
$ConfigPath = Join-Path $Here 'config.json'
if (Test-Path $ConfigPath) {
  try {
    $cfg = Get-Content -Raw -Path $ConfigPath | ConvertFrom-Json
    if ($cfg.allowedOrigins) { $AllowedOrigins = @($cfg.allowedOrigins) }
    if ($cfg.port) { $Port = [int]$cfg.port }
  } catch { Write-Log "config.json ignored: $($_.Exception.Message)" }
}

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class InventoRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }

  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool ClosePrinter(IntPtr handle);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern int StartDocPrinter(IntPtr handle, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFO info);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndDocPrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool StartPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool WritePrinter(IntPtr handle, byte[] bytes, int count, out int written);

  // Sends the bytes to the printer as a RAW job: the driver passes them
  // through untouched (ESC/POS receipts, TSPL/ZPL labels).
  public static void Send(string printer, byte[] data, string title) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero))
      throw new Exception("Can't open printer \"" + printer + "\" (error " + Marshal.GetLastWin32Error() + ")");
    try {
      DOCINFO di = new DOCINFO();
      di.pDocName = string.IsNullOrEmpty(title) ? "Invento" : title;
      di.pDataType = "RAW";
      if (StartDocPrinter(h, 1, di) == 0)
        throw new Exception("Printer refused the job (error " + Marshal.GetLastWin32Error() + ")");
      try {
        if (!StartPagePrinter(h)) throw new Exception("StartPage failed (error " + Marshal.GetLastWin32Error() + ")");
        int written;
        if (!WritePrinter(h, data, data.Length, out written) || written != data.Length)
          throw new Exception("Write failed (error " + Marshal.GetLastWin32Error() + ")");
        EndPagePrinter(h);
      } finally {
        EndDocPrinter(h);
      }
    } finally {
      ClosePrinter(h);
    }
  }
}
'@

function Get-Printers {
  $list = @()
  try {
    $list = Get-CimInstance -ClassName Win32_Printer | ForEach-Object { [pscustomobject]@{ name = $_.Name; default = [bool]$_.Default } }
  } catch {
    $list = Get-WmiObject -Class Win32_Printer | ForEach-Object { [pscustomobject]@{ name = $_.Name; default = [bool]$_.Default } }
  }
  return @($list)
}

function Test-Origin([string]$origin) {
  if (-not $origin) { return $false }
  foreach ($pattern in $AllowedOrigins) { if ($origin -like $pattern) { return $true } }
  return $false
}

$Reasons = @{ 200 = 'OK'; 204 = 'No Content'; 400 = 'Bad Request'; 403 = 'Forbidden'; 404 = 'Not Found'; 413 = 'Payload Too Large'; 500 = 'Internal Server Error' }

function Send-Response($stream, [int]$status, $body, [string]$origin) {
  $json = if ($null -ne $body) { $body | ConvertTo-Json -Depth 5 -Compress } else { '' }
  $payload = [System.Text.Encoding]::UTF8.GetBytes($json)
  $h = "HTTP/1.1 $status $($Reasons[$status])`r`n"
  $h += "Content-Type: application/json; charset=utf-8`r`n"
  $h += "Content-Length: $($payload.Length)`r`n"
  if (Test-Origin $origin) {
    $h += "Access-Control-Allow-Origin: $origin`r`n"
    $h += "Vary: Origin`r`n"
    $h += "Access-Control-Allow-Methods: GET, POST, OPTIONS`r`n"
    $h += "Access-Control-Allow-Headers: Content-Type`r`n"
    $h += "Access-Control-Allow-Private-Network: true`r`n"
    $h += "Access-Control-Max-Age: 600`r`n"
  }
  $h += "Connection: close`r`n`r`n"
  $head = [System.Text.Encoding]::ASCII.GetBytes($h)
  $stream.Write($head, 0, $head.Length)
  if ($payload.Length) { $stream.Write($payload, 0, $payload.Length) }
  $stream.Flush()
}

# Reads one HTTP request: returns @{ method; path; headers; body(byte[]) } or $null.
function Read-Request($stream) {
  $buf = New-Object byte[] 8192
  $ms = New-Object System.IO.MemoryStream
  $headerEnd = -1
  while ($headerEnd -lt 0) {
    $n = $stream.Read($buf, 0, $buf.Length)
    if ($n -le 0) { return $null }
    $ms.Write($buf, 0, $n)
    if ($ms.Length -gt 65536) { return $null }
    $all = $ms.ToArray()
    for ($i = 3; $i -lt $all.Length; $i++) {
      if ($all[$i - 3] -eq 13 -and $all[$i - 2] -eq 10 -and $all[$i - 1] -eq 13 -and $all[$i] -eq 10) { $headerEnd = $i + 1; break }
    }
  }
  $all = $ms.ToArray()
  $headText = [System.Text.Encoding]::ASCII.GetString($all, 0, $headerEnd)
  $lines = $headText -split "`r`n"
  $parts = $lines[0] -split ' '
  $headers = @{}
  foreach ($line in $lines[1..($lines.Length - 1)]) {
    $idx = $line.IndexOf(':')
    if ($idx -gt 0) { $headers[$line.Substring(0, $idx).Trim().ToLower()] = $line.Substring($idx + 1).Trim() }
  }
  $length = 0
  if ($headers.ContainsKey('content-length')) { $length = [int]$headers['content-length'] }
  if ($length -gt 20MB) { return @{ method = $parts[0]; path = $parts[1]; headers = $headers; tooLarge = $true } }
  $body = New-Object System.IO.MemoryStream
  if ($all.Length -gt $headerEnd) { $body.Write($all, $headerEnd, $all.Length - $headerEnd) }
  while ($body.Length -lt $length) {
    $n = $stream.Read($buf, 0, [Math]::Min($buf.Length, $length - $body.Length))
    if ($n -le 0) { break }
    $body.Write($buf, 0, $n)
  }
  return @{ method = $parts[0].ToUpper(); path = ($parts[1] -split '\?')[0]; headers = $headers; body = $body.ToArray() }
}

function Invoke-Request($req) {
  $origin = $req.headers['origin']
  if ($req.tooLarge) { return @(413, @{ error = 'Print job too large' }) }
  if ($req.method -eq 'OPTIONS') { return @(204, $null) }
  # Browsers always send Origin on these cross-site calls; refuse unknown sites.
  if ($origin -and -not (Test-Origin $origin)) {
    Write-Log "Refused page $origin (not in allowedOrigins)"
    return @(403, @{ error = "This site isn't allowed to print. Add it to allowedOrigins in config.json." })
  }
  switch ("$($req.method) $($req.path)") {
    'GET /status' { return @(200, @{ ok = $true; version = $Version }) }
    'GET /printers' { return @(200, @{ printers = @(Get-Printers) }) }
    'POST /print' {
      $json = [System.Text.Encoding]::UTF8.GetString($req.body) | ConvertFrom-Json
      if (-not $json.printer -or -not $json.data) { return @(400, @{ error = 'printer and data are required' }) }
      $bytes = [Convert]::FromBase64String([string]$json.data)
      [InventoRawPrinter]::Send([string]$json.printer, $bytes, [string]$json.title)
      Write-Log "Printed $($bytes.Length) bytes on '$($json.printer)' for $origin"
      return @(200, @{ ok = $true })
    }
    default { return @(404, @{ error = 'Not found' }) }
  }
}

try {
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
  $listener.Start()
} catch {
  Write-Log "Port $Port is busy - the helper is probably already running."
  exit 0
}
Write-Log "Invento Print Helper $Version listening on http://127.0.0.1:$Port"

while ($true) {
  $client = $listener.AcceptTcpClient()
  try {
    $client.ReceiveTimeout = 15000
    $client.SendTimeout = 15000
    $stream = $client.GetStream()
    $req = Read-Request $stream
    if ($req) {
      try {
        $result = Invoke-Request $req
      } catch {
        Write-Log "Error: $($_.Exception.Message)"
        $result = @(500, @{ error = $_.Exception.Message })
      }
      Send-Response $stream $result[0] $result[1] $req.headers['origin']
    }
  } catch {
    Write-Log "Connection error: $($_.Exception.Message)"
  } finally {
    $client.Close()
  }
}
