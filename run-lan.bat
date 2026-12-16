@echo off
setlocal
title Camera Access Security Lab - PHONE TEST (LAN mode)
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo Run run.bat once first to set up the environment.
  pause
  exit /b 1
)

set CASL_HOST=0.0.0.0
echo ============================================================
echo  PHONE TEST MODE - lab is shared on your local Wi-Fi network
echo  Only use this on a trusted private network.
echo  Keep this window open while testing. Press Ctrl+C to stop.
echo ============================================================
echo.
".venv\Scripts\python.exe" app.py --open
if errorlevel 1 (
  echo.
  echo [ERROR] The server stopped with an error. Is port 5055 already in use?
  pause
)
endlocal
