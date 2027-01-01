@echo off
setlocal
cd /d "%~dp0"
title SecretVault frontend

if not exist "frontend\node_modules\vite\bin\vite.js" (
  echo Installing the frontend packages first...
  call npm install --prefix frontend
  if errorlevel 1 goto failed
)

echo Building the frontend-only site...
call npm run build
if errorlevel 1 goto failed
echo Opening the SecretVault frontend...
start "" "%~dp0frontend\standalone.html"
goto finished

:failed
echo.
echo The frontend could not be built. Check the error above.

:finished
echo.
echo You can close this window after the browser opens.
pause
