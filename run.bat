@echo off
setlocal
title Camera Access Security Lab
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo First-time setup: creating virtual environment and installing Flask...
  echo This takes about 20-40 seconds and only happens once.
  py -3 -m venv .venv 2>nul || python -m venv .venv
  if not exist ".venv\Scripts\python.exe" (
    echo.
    echo [ERROR] Could not create the Python virtual environment.
    echo Install Python 3 from https://www.python.org/downloads/ ^(tick "Add python.exe to PATH"^) and run again.
    pause
    exit /b 1
  )
  ".venv\Scripts\python.exe" -m pip install --upgrade pip >nul 2>&1
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 (
    echo.
    echo [ERROR] Could not install Flask. Check your internet connection and run again.
    pause
    exit /b 1
  )
)

echo Starting Camera Access Security Lab...
echo The browser opens automatically at http://127.0.0.1:5055 once the server is ready.
echo Keep this window open while using the lab. Close it (or press Ctrl+C) to stop.
echo.
".venv\Scripts\python.exe" app.py --open
if errorlevel 1 (
  echo.
  echo [ERROR] The server stopped with an error. Is port 5055 already in use?
  pause
)
endlocal
