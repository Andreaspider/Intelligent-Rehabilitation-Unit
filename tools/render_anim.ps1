# 康复护理单元 · 整体三维演示：逐帧渲染 + FFmpeg 合成
# 前提：已在项目根目录运行  python tools\serve.py 8765
# 用法：powershell -ExecutionPolicy Bypass -File tools\render_anim.ps1 [-ffmpeg <ffmpeg.exe 路径>] [-chunks 1]
# 说明：多个无头 Edge 同时渲染时偶有实例停滞，默认单实例；结束后自动补渲缺帧
param([string]$ffmpeg = "", [int]$chunks = 1, [int]$port = 8765, [int]$frames = 600)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$anim = Join-Path $root "exports\anim"
New-Item -ItemType Directory -Force $anim | Out-Null
Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*kf_anim_prof_*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep 1
Remove-Item "$anim\af_*.png", "$anim\done_*.json" -ErrorAction SilentlyContinue
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if (-not (Test-Path $edge)) { $edge = "C:\Program Files\Microsoft\Edge\Application\msedge.exe" }
$per = [int][math]::Ceiling($frames / $chunks)
$starts = @()
for ($i = 0; $i -lt $chunks; $i++) {
  [int]$a = $i * $per; [int]$b = [math]::Min($frames - 1, $a + $per - 1); $starts += $a
  $prof = "$env:TEMP\kf_anim_prof_$i"
  $url = "http://127.0.0.1:$port/web/anim3d.html?from=$a&to=$b"
  Start-Process $edge -ArgumentList @("--headless=new", "--user-data-dir=$prof", "--window-size=1920,1080", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-first-run", "--remote-debugging-port=0", $url) | Out-Null
}
$t0 = Get-Date; $lastN = -1; $lastT = Get-Date
while ($true) {
  $done = ($starts | Where-Object { Test-Path ("$anim\done_{0:D5}.json" -f $_) }).Count
  $n = (Get-ChildItem "$anim\af_*.png" -ErrorAction SilentlyContinue).Count
  Write-Host ("{0:N0} s  frames {1}/{2}" -f ((Get-Date) - $t0).TotalSeconds, $n, $frames)
  if ($done -eq $chunks) { break }
  if ($n -ne $lastN) { $lastN = $n; $lastT = Get-Date } elseif (((Get-Date) - $lastT).TotalSeconds -gt 60) { Write-Host "渲染停滞，转入补渲"; break }
  if (((Get-Date) - $t0).TotalMinutes -gt 40) { throw "render timeout" }
  Start-Sleep 10
}
Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*kf_anim_prof_*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
# 补渲缺帧（逐段、单实例）
for ($pass = 0; $pass -lt 3; $pass++) {
  $have = Get-ChildItem "$anim\af_*.png" | ForEach-Object { [int]$_.BaseName.Substring(3) }
  $miss = 0..($frames - 1) | Where-Object { $have -notcontains $_ }
  if (-not $miss) { break }
  [int]$a = $miss[0]; [int]$b = $a; while ($miss -contains ($b + 1)) { $b++ }
  Write-Host "补渲 $a-$b"
  $marker = "$anim\done_{0:D5}.json" -f $a; Remove-Item $marker -ErrorAction SilentlyContinue
  Start-Process $edge -ArgumentList @("--headless=new", "--user-data-dir=$env:TEMP\kf_anim_fix_$pass", "--window-size=1920,1080", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-first-run", "--remote-debugging-port=0", "http://127.0.0.1:$port/web/anim3d.html?from=$a&to=$b") | Out-Null
  $t = 0; while (-not (Test-Path $marker) -and $t -lt 900) { Start-Sleep 2; $t += 2 }
  Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*kf_anim_fix_*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  $pass = -1; if ($t -ge 900) { throw "补渲超时" }
}
if (-not $ffmpeg) { $ffmpeg = (Get-Command ffmpeg -ErrorAction SilentlyContinue).Source }
if (-not $ffmpeg) { throw "未找到 ffmpeg，请用 -ffmpeg 指定路径" }
$out = Join-Path $root "visualization\animation_3d\康复护理单元_整体三维演示.mp4"
New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
# H.264 High@4.1，yuv420p，30 fps，无音轨，faststart：PowerPoint / WPS 均可直接嵌入
& $ffmpeg -hide_banner -loglevel error -y -framerate 30 -i "$anim\af_%05d.png" -c:v libx264 -preset slow -crf 17 -profile:v high -level 4.1 -pix_fmt yuv420p -r 30 -an -movflags +faststart -metadata title="康复护理单元 整体三维演示" $out
Write-Host "ok $out"
