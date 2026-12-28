@echo off
setlocal
cd /d "%~dp0"
title Forma Live Canvas

echo ==========================================
echo   Forma Live Canvas - keep this window open
echo ==========================================
echo.

rem If the dev server is already running, just open the browser.
netstat -ano | findstr /C:"127.0.0.1:5173" | findstr /C:"LISTENING" >nul
if not errorlevel 1 (
  echo Service already running on port 5173.
  echo Opening browser...
  start "" http://127.0.0.1:5173
  timeout /t 5 /nobreak >nul
  exit /b 0
)

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js 22.12 or newer.
  if not defined CI pause
  exit /b 1
)

where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm.cmd not found. Please install npm with Node.js.
  if not defined CI pause
  exit /b 1
)

rem Install dependencies on first run (node_modules missing).
if not exist "node_modules" (
  echo First run: installing dependencies with npm ci...
  call npm.cmd ci
  if errorlevel 1 (
    echo [ERROR] npm ci failed. Check your network and retry.
    if not defined CI pause
    exit /b 1
  )
)

echo Starting Forma dev server...
echo Vite will open the browser when ready.
echo Press Ctrl+C in this window to stop the service.
echo.

call npm.cmd run dev -- --open
set "serviceExit=%errorlevel%"

echo.
echo Service stopped.
if not defined CI pause
exit /b %serviceExit%
