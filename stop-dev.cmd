@echo off
REM Stops the app and the local PostgreSQL server. Your data stays in %USERPROFILE%\pg-local\data
setlocal
set PG_HOME=%USERPROFILE%\pg-local
set PG_BIN=%PG_HOME%\node_modules\@embedded-postgres\windows-x64\native\bin

echo Stopping the app (node processes started from this project) ...
for /f "tokens=2 delims=," %%P in ('tasklist /fi "imagename eq node.exe" /fo csv /nh') do (
  wmic process where "ProcessId=%%~P" get CommandLine 2>nul | findstr /i "spider-chart" >nul && taskkill /PID %%~P /T /F >nul 2>&1
)

echo Stopping PostgreSQL ...
"%PG_BIN%\pg_ctl.exe" -D "%PG_HOME%\data" -m fast stop
echo Done.
timeout /t 3 >nul
endlocal
