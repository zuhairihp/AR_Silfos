# Zero-dependency Windows PowerShell static HTTP server for Silfosing 3D
param(
  [int]$Port = 8080
)

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add("http://localhost:$Port/")
$Listener.Start()

Write-Host "Silfosing 3D Simulator berjalan di: http://localhost:$Port/" -ForegroundColor Cyan
Write-Host "Tekan Ctrl+C untuk berhenti." -ForegroundColor Gray

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".png"  = "image/png"
  ".svg"  = "image/svg+xml"
  ".ico"  = "image/x-icon"
}

try {
  while ($Listener.IsListening) {
    $Context = $Listener.GetContext()
    $ReqPath = $Context.Request.Url.LocalPath.TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($ReqPath)) { $ReqPath = "index.html" }

    $SafePath = Join-Path $Root ($ReqPath -replace '/', '\')
    $Res = $Context.Response

    if ((Test-Path $SafePath -PathType Leaf) -and ($SafePath.StartsWith($Root))) {
      $Ext = [System.IO.Path]::GetExtension($SafePath).ToLower()
      $Res.ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
      $Bytes = [System.IO.File]::ReadAllBytes($SafePath)
      $Res.ContentLength64 = $Bytes.Length
      $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
    } else {
      $Res.StatusCode = 404
      $Msg = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
      $Res.OutputStream.Write($Msg, 0, $Msg.Length)
    }
    $Res.OutputStream.Close()
  }
} finally {
  $Listener.Stop()
}
