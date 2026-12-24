# 康复护理单元 · 一键完整复现（Windows）
# 用法：在项目根目录执行
#   powershell -ExecutionPolicy Bypass -File tools\run_all.ps1 [-python <python.exe>] [-port 8765]
# 步骤：启动本地服务 → 无头 Edge 打开 simulation/run_all.html（全部工况重算）→ 打开 tests/tests.html（自动测试）
#       → 运行 analysis/ 下的 Python 核对脚本 → 把本次输出复制到 results/rerun_<日期>/ → 关闭服务。
# 全程只调用现有模块，不修改算法与参数。需要 Microsoft Edge（Windows 自带）与 Python 3。
param([string]$python = "", [int]$port = 8765, [int]$timeoutMin = 20)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
if (-not $python) { foreach ($c in @("python", "py")) { $g = Get-Command $c -ErrorAction SilentlyContinue; if ($g) { $python = $g.Source; break } } }
if (-not $python) { throw "未找到 Python，请用 -python 指定 python.exe" }
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if (-not (Test-Path $edge)) { $edge = "C:\Program Files\Microsoft\Edge\Application\msedge.exe" }
if (-not (Test-Path $edge)) { throw "未找到 Microsoft Edge" }
$stamp = Get-Date -Format "yyyy-MM-dd"
$outDir = Join-Path $root "results\rerun_$stamp"
$repro = Join-Path $root "exports\repro"
New-Item -ItemType Directory -Force $outDir, $repro | Out-Null
Remove-Item "$repro\*" -Recurse -Force -ErrorAction SilentlyContinue
Copy-Item "$root\results\historical_round4\sensitivity.json" "$repro\historical_sensitivity.json"
$log = New-Object System.Collections.Generic.List[string]
function Say($s) { $line = "[{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $s; Write-Host $line; $log.Add($line) }
Say "项目目录 $root"
Say ("Python: " + (& $python --version 2>&1))
Say ("Edge: " + (Get-Item $edge).VersionInfo.ProductVersion)
Say ("系统: " + [Environment]::OSVersion.VersionString)

$srv = Start-Process $python -ArgumentList @("tools\serve.py", "$port") -WorkingDirectory $root -PassThru -WindowStyle Hidden
try {
  $ok = $false
  for ($i = 0; $i -lt 40; $i++) { try { Invoke-WebRequest "http://127.0.0.1:$port/model/baseline.json" -UseBasicParsing -TimeoutSec 2 | Out-Null; $ok = $true; break } catch { Start-Sleep -Milliseconds 500 } }
  if (-not $ok) { throw "本地服务未能启动（端口 $port 是否被占用？）" }
  Say "本地服务已启动 http://127.0.0.1:$port"

  function Run-Page($path, $doneFile, $tag) {
    Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*kf_repro_*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    $prof = "$env:TEMP\kf_repro_$tag"
    $url = "http://127.0.0.1:$port/$path"
    $t0 = Get-Date
    Start-Process $edge -ArgumentList @("--headless=new", "--user-data-dir=$prof", "--window-size=1400,1000", "--no-first-run", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--remote-debugging-port=0", $url) | Out-Null
    while (-not (Test-Path $doneFile)) {
      if (((Get-Date) - $t0).TotalMinutes -gt $timeoutMin) { throw "$path 超时（$timeoutMin 分钟）" }
      Start-Sleep 2
    }
    Start-Sleep 1
    Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*kf_repro_*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    return [math]::Round(((Get-Date) - $t0).TotalSeconds, 1)
  }

  Say "① 全部工况重算：simulation/run_all.html"
  $s1 = Run-Page "simulation/run_all.html" "$repro\run_all_done.json" "sim"
  $d = Get-Content "$repro\run_all_done.json" -Raw -Encoding UTF8 | ConvertFrom-Json
  if (-not $d.ok) { throw ("run_all 出错：" + $d.error) }
  Say "   完成，用时 $s1 s"

  Say "② 自动测试：tests/tests.html（使用 ① 刚生成的 exports/sensitivity.json）"
  Remove-Item "$root\exports\test_results.json" -ErrorAction SilentlyContinue
  $s2 = Run-Page "tests/tests.html" "$root\exports\test_results.json" "test"
  $tr = Get-Content "$root\exports\test_results.json" -Raw -Encoding UTF8 | ConvertFrom-Json
  Say ("   完成，用时 $s2 s：通过 {0}/{1}" -f $tr.pass, $tr.total)
  foreach ($r in $tr.results) { if (-not $r.ok) { Say ("   未通过：[{0}] {1} {2}" -f $r.group, $r.name, $r.detail) } }
} finally {
  if ($srv -and -not $srv.HasExited) { Stop-Process -Id $srv.Id -Force -ErrorAction SilentlyContinue }
  Say "本地服务已关闭"
}

$ErrorActionPreference = "Continue"
Say "③ Python 核对脚本"
$env:PYTHONIOENCODING = "utf-8"
$g = & $python analysis\geometry_checks.py 2>&1; Say ("   geometry_checks.py 退出码 $LASTEXITCODE")
Copy-Item "$root\analysis\geometry_checks.md" "$outDir\geometry_checks.md" -Force
if (Test-Path "$root\source\task.pdf") {
  $c = & $python analysis\consistency_check.py 2>&1; Say ("   consistency_check.py 退出码 $LASTEXITCODE")
  Copy-Item "$root\analysis\consistency_report.md" "$outDir\consistency_report.md" -Force
} else {
  Say "   consistency_check.py 未运行：source/task.pdf 不在仓库中（任务书未经授权不公开）。放入后可重跑。"
}

Get-ChildItem $repro -File | Where-Object { $_.Name -ne "historical_sensitivity.json" } | Copy-Item -Destination $outDir -Force
Copy-Item "$root\exports\test_results.json" "$outDir\test_results.json" -Force
$log | Set-Content "$outDir\run_log.txt" -Encoding UTF8
Say "结果已复制到 $outDir"
