# One-click Windows launcher for SmogShield AI (FastAPI + Frontend SPA)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

if (-not (Test-Path ".venv")) {
    Write-Host "Creating Python virtual environment (.venv)..." -ForegroundColor Cyan
    py -m venv .venv
}

$PythonExe = Join-Path $Root ".venv\Scripts\python.exe"
Write-Host "Installing backend dependencies..." -ForegroundColor Cyan
& $PythonExe -m pip install -r backend\requirements.txt --quiet

Write-Host "Running automated tests..." -ForegroundColor Cyan
& $PythonExe -m pytest backend\tests\test_api.py

Write-Host "Starting SmogShield AI at http://127.0.0.1:8000 ..." -ForegroundColor Green
Start-Process "http://127.0.0.1:8000"
& $PythonExe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
