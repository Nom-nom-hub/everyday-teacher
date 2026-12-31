@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed.
  echo Get Node.js from https://nodejs.org/ and then double-click this file again.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo npm is missing. Install Node.js from https://nodejs.org/ and try again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo First run: installing what the app needs. This can take a few minutes...
  call npm install
  if errorlevel 1 (
    echo The install failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)

echo Starting the server in a new window...
start "Everyday Teacher server" /D "%~dp0" cmd /k npm run dev
echo Waiting for the app to start...
timeout /t 5 /nobreak >nul
start "" "http://127.0.0.1:3000"
echo Everyday Teacher is at http://127.0.0.1:3000
echo Keep the server window open while you use the app.
timeout /t 3 /nobreak >nul
