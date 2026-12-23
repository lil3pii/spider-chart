@echo off
REM Starts the local PostgreSQL 17 cluster (native, no Docker) and the Next.js dev server.
REM Double-click this file to run the app at http://localhost:3000
setlocal
set PG_HOME=%USERPROFILE%\pg-local
set PG_BIN=%PG_HOME%\node_modules\@embedded-postgres\windows-x64\native\bin

cd /d "%~dp0"

REM Next.js runs one dev server per project folder. If the app is already up (for example in another
REM window), a second `next dev` would refuse to start and this window would close at once.
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-WebRequest -Uri 'http://localhost:3000/api/health' -UseBasicParsing -TimeoutSec 3; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if not errorlevel 1 (
  echo The app is already running at http://localhost:3000
  start "" http://localhost:3000
  echo To stop it, close that window or run stop-dev.cmd.
  pause
  exit /b 0
)

echo [1/3] Checking PostgreSQL on port 5432 ...
"%PG_BIN%\pg_ctl.exe" -D "%PG_HOME%\data" status >nul 2>&1
if errorlevel 1 (
  echo     starting PostgreSQL ...
  "%PG_BIN%\pg_ctl.exe" -D "%PG_HOME%\data" -l "%PG_HOME%\pg.log" -o "-p 5432 -c listen_addresses=127.0.0.1" -w start
) else (
  echo     already running.
)

echo [2/3] Switching to the project folder ...
cd /d "%~dp0"

echo [3/3] Starting the app on http://localhost:3000  (close this window to stop)
call npm run dev
echo.
echo The app has stopped. Read the messages above if this was not intended.
pause
endlocal
