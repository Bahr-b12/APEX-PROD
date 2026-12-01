@echo off
setlocal
pushd "%~dp0" || exit /b 1

where npm.cmd >nul 2>&1
if errorlevel 1 (
    echo Install Node.js 22.12 or newer, then run Start.cmd again.
    goto failed
)

if not exist "node_modules\.bin\vite.cmd" (
    echo Installing Apex Drive dependencies...
    call npm.cmd ci
    if errorlevel 1 goto failed
)

echo Starting Apex Drive. Press Ctrl+C in this window to stop it.
call npm.cmd run dev -- --open
if errorlevel 1 goto failed
popd
exit /b 0

:failed
popd
pause
exit /b 1
