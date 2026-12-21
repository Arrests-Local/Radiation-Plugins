@echo off
setlocal
title Radiation Glass
echo Check GitHub for Radiation Glass and update CSS and fonts.
echo Updates theme files only. Use only if you trust this package.
if not exist "%~dp0Tools\Glass.ps1" (
  echo Extract the entire ZIP first and keep the Tools folder with the launcher.
  pause
  exit /b 1
)
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0Tools\Glass.ps1"
set "result=%ERRORLEVEL%"
if not "%result%"=="0" echo Stopped. Read the message above.
echo.
pause
exit /b %result%
