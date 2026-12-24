param(
  [string]$python = "",
  [string]$edge = "",
  [int]$port = 8765,
  [ValidateRange(1,120)][int]$timeoutMin = 20,
  [string]$taskPdf = ""
)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
if ($taskPdf) { $taskPdf = (Resolve-Path -LiteralPath $taskPdf).Path }
Push-Location -LiteralPath $root
$server = $null
$lock = $null
try {
  if (-not $python) {
    foreach ($name in @("python", "py")) {
      $cmd = Get-Command $name -ErrorAction SilentlyContinue
      if ($cmd) { $python = $cmd.Source; break }
    }
  }
  if (-not $python) { throw "Python not found. Set -python." }
  if (-not $edge) {
    $edge = @([Environment]::GetFolderPath('ProgramFilesX86'), [Environment]::GetFolderPath('ProgramFiles')) |
      ForEach-Object { Join-Path $_ 'Microsoft\Edge\Application\msedge.exe' } |
      Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
  }
  if (-not $edge -or -not (Test-Path -LiteralPath $edge -PathType Leaf)) { throw "Edge not found. Set -edge." }
  if (-not $taskPdf -and (Test-Path -LiteralPath "source\task.pdf" -PathType Leaf)) {
    $taskPdf = (Resolve-Path -LiteralPath "source\task.pdf").Path
  }

  $repro = Join-Path $root "exports\repro"
  $stamp = Get-Date -Format "yyyy-MM-dd_HHmmss_fff"
  $outDir = Join-Path $root "results\rerun_$stamp"
  New-Item -ItemType Directory -Force $repro | Out-Null
  $lock = [IO.File]::Open((Join-Path $repro ".lock"), "OpenOrCreate", "ReadWrite", "None")
  New-Item -ItemType Directory $outDir | Out-Null
  $log = Join-Path $outDir "run_log.txt"
  function Write-RunLog($message) {
    Write-Host $message
    Add-Content -LiteralPath $log -Value $message -Encoding UTF8
  }
  $completionFile = Join-Path $repro "run_all_done.json"
  $testFile = Join-Path $root "exports\test_results.json"
  foreach ($file in @($completionFile, $testFile)) {
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
  }
  Copy-Item -LiteralPath "results\historical_round4\sensitivity.json" -Destination "$repro\historical_sensitivity.json" -Force
  Write-RunLog (& $python --version)
  Write-RunLog "Edge $((Get-Item -LiteralPath $edge).VersionInfo.ProductVersion)"
  $server = Start-Process $python -ArgumentList @("tools\serve.py", "$port") -WorkingDirectory $root -PassThru -WindowStyle Hidden
  $ready = $false
  for ($i = 0; $i -lt 40; $i++) {
    if ($server.HasExited) { throw "Server exited. Check port $port." }
    try {
      $response = Invoke-WebRequest "http://127.0.0.1:$port/model/baseline.json" -UseBasicParsing -TimeoutSec 2
      if ($response.StatusCode -eq 200) { $ready = $true; break }
    } catch { Start-Sleep -Milliseconds 500 }
  }
  if (-not $ready) { throw "Local server not ready on port $port." }

  function Invoke-CheckPage($path, $doneFile) {
    $profile = Join-Path ([IO.Path]::GetTempPath()) ("rehab_edge_" + [guid]::NewGuid())
    $url = "http://127.0.0.1:$port/$path"
    $browser = Start-Process $edge -ArgumentList @("--headless=new", ('--user-data-dir="' + $profile + '"'),
      "--window-size=1400,1000", "--no-first-run", "--disable-background-networking",
      "--remote-debugging-port=0", $url) -PassThru -WindowStyle Hidden
    try {
      $deadline = (Get-Date).AddMinutes($timeoutMin)
      $gone = 0
      while (-not (Test-Path -LiteralPath $doneFile)) {
        if ((Get-Date) -ge $deadline) { throw "Timed out: $path" }
        # The msedge.exe launcher may hand off to a child process and exit; only fail when no
        # Edge process with this profile remains for about 10 s.
        if ($browser.HasExited) {
          $alive = Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*$profile*" }
          if ($alive) { $gone = 0 } elseif (++$gone -gt 40) { throw "Edge exited before completing $path." }
        }
        Start-Sleep -Milliseconds 250
      }
      # Save endpoints publish completed files atomically.
      return Get-Content -LiteralPath $doneFile -Raw -Encoding UTF8 | ConvertFrom-Json
    } finally {
      if (-not $browser.HasExited) { Stop-Process -Id $browser.Id -Force -ErrorAction SilentlyContinue }
      Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*$profile*" } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
      Start-Sleep -Milliseconds 500
      $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
      $resolved = Resolve-Path -LiteralPath $profile -ErrorAction SilentlyContinue
      if ($resolved -and (Split-Path -Parent $resolved.Path) -eq $tempRoot -and (Split-Path -Leaf $resolved.Path) -like 'rehab_edge_*') {
        Remove-Item -LiteralPath $resolved.Path -Recurse -Force -ErrorAction SilentlyContinue
      }
    }
  }

  $sim = Invoke-CheckPage "scenarios/run_all.html" $completionFile
  if (-not $sim.ok) { throw $sim.error }
  Write-RunLog "Scenario recalculation complete."
  $files = @("scenarios.json","bedside_20.csv","bedside_W1_y460_off030_path.csv","bars_6.csv",
    "sensitivity_rerun.json","morning_280.csv","night_events.csv","lighting_tradeoff.csv",
    "gait_steps_11.csv","run_all.json","run_all_done.json")
  foreach ($name in $files) { Copy-Item -LiteralPath (Join-Path $repro $name) -Destination $outDir }
  $tr = Invoke-CheckPage "tests/tests.html?fresh=1" $testFile
  Copy-Item -LiteralPath $testFile -Destination $outDir
  Write-RunLog ("Automated checks: {0}/{1} passed." -f $tr.pass, $tr.total)
  if ($tr.total -lt 60 -or $tr.pass -ne $tr.total) { throw "Automated checks failed. See test_results.json." }

  & $python -X utf8 analysis\geometry_checks.py (Join-Path $outDir 'geometry_checks.md') | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "geometry_checks.py failed ($LASTEXITCODE)." }
  Write-RunLog "Geometry checks complete."
  if ($taskPdf) {
    & $python -X utf8 analysis\consistency_check.py $taskPdf (Join-Path $outDir 'consistency_report.md') | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "consistency_check.py failed ($LASTEXITCODE)." }
    Write-RunLog "PDF/JSON/DXF consistency checks passed."
  } else {
    Write-RunLog "PDF/JSON/DXF consistency check skipped: supply -taskPdf or source/task.pdf."
  }
  Write-Host "results/rerun_$stamp"
} finally {
  if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
  if ($lock) { $lock.Dispose() }
  Pop-Location
}
