# 渲染指定帧做检查：  powershell -File tools\anim_preview.ps1 -frames "0,60,150"
# 渲染封面：          powershell -File tools\anim_preview.ps1 -query cover=1
param([string]$frames = "", [string]$query = "", [int]$port = 8765, [int]$timeout = 300)
$root = Split-Path $PSScriptRoot -Parent
$done = Join-Path $root "exports\anim\pv_done.json"
Remove-Item $done -ErrorAction SilentlyContinue
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$prof = "$env:TEMP\kf_edge_prof_pv"
$q = if ($query) { $query } else { "frames=$frames" }
$url = "http://127.0.0.1:$port/web/anim3d.html?$q"
Start-Process $edge -ArgumentList @("--headless=new", "--user-data-dir=$prof", "--window-size=1920,1080", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-first-run", "--remote-debugging-port=0", $url) | Out-Null
$t = 0; while (-not (Test-Path $done) -and $t -lt $timeout) { Start-Sleep 1; $t++ }
Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*kf_edge_prof_pv*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
if (Test-Path $done) { "ok $t s" } else { "TIMEOUT" }
