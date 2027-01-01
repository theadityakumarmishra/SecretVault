@echo off
setlocal
cd /d "%~dp0"
title SecretVault frontend

if not exist "frontend\node_modules\vite\bin\vite.js" (
  echo Installing frontend packages...
  call npm install --prefix frontend
  if errorlevel 1 goto failed
)

if not exist "frontend\node_modules\firebase\app\package.json" (
  echo Installing Firebase SDK...
  call npm install --prefix frontend firebase
  if errorlevel 1 goto failed
)

echo Starting SecretVault on http://127.0.0.1:5173/
start "SecretVault Vite server" /D "%~dp0" cmd /k npm run dev
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5173/"
goto finished

:failed
echo.
echo Frontend setup failed. Check the error above.
pause
exit /b 1

:finished
echo Browser opened. Keep the Vite server window running while using SecretVault.
