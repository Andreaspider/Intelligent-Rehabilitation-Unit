@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PYTHONIOENCODING=utf-8
where python >nul 2>nul && (set PY=python) || (set PY=py)
echo Starting local server: http://localhost:8765/web/
echo Keep this window open while using the prototype. Close it to stop.
start "" cmd /c "timeout /t 2 >nul & start http://localhost:8765/web/"
%PY% tools\serve.py
pause
