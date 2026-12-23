@echo off
rem MyHandyBox - developed by Aseem Sharma
rem Stops a running MyHandyBox. "stop.bat check" only answers whether this copy is running (exit code 0 = yes);
rem the start scripts use that, so the rule for "is it really ours" is written once.
setlocal
set "DP_PIDFILE=%~dp0app\myhandybox.pid"
set "DP_RUNFILE=%~dp0app\myhandybox.run"

set "DP_ID="
if exist "%DP_PIDFILE%" set /p DP_ID=<"%DP_PIDFILE%"

rem A process number can be reused after a crash or restart. It is ours only if (1) it is a program called Program and
rem (2) the program file recorded in myhandybox.run is in use. Without that file (a copy started by an older version),
rem (1) is enough. Only tools that are part of cmd are used: no PowerShell, no VBScript.
set "STATE=11"
if not defined DP_ID goto decided
for /f "delims=0123456789" %%a in ("%DP_ID%") do goto decided
tasklist /FI "PID eq %DP_ID%" /FI "IMAGENAME eq Program.exe" /NH 2>nul | "%SystemRoot%\System32\findstr.exe" /i /c:"Program.exe" >nul
if errorlevel 1 goto decided
if not exist "%DP_RUNFILE%" goto ours

rem myhandybox.run is UTF-8 (a user folder name need not be English)
chcp 65001 >nul
set "DP_PROGRAM="
for /f "usebackq skip=1 delims=" %%p in ("%DP_RUNFILE%") do if not defined DP_PROGRAM set "DP_PROGRAM=%%p"
if not defined DP_PROGRAM goto decided
rem The third line is the folder it was started from: files copied along with a folder must not make that program ours.
set "DP_FOLDER="
for /f "usebackq skip=2 delims=" %%f in ("%DP_RUNFILE%") do if not defined DP_FOLDER set "DP_FOLDER=%%f"
if defined DP_FOLDER if /i not "%DP_FOLDER%\"=="%~dp0" goto decided
if not exist "%DP_PROGRAM%" goto decided
rem Windows does not let a running program file be opened for writing. Nothing is written by this, and the brackets
rem keep the "cannot access the file" line it causes off the screen.
( (call ) >>"%DP_PROGRAM%" ) 2>nul && goto decided

:ours
set "STATE=10"

:decided
if /i "%~1"=="check" (
  if "%STATE%"=="10" exit /b 0
  exit /b 1
)
if not exist "%DP_PIDFILE%" (
  echo MyHandyBox does not appear to be running.
  del "%DP_RUNFILE%" >nul 2>nul
  exit /b 0
)
if not "%STATE%"=="10" goto notours

:stopit
taskkill /PID %DP_ID% /T /F >nul 2>nul
if errorlevel 1 (
  echo Could not stop process %DP_ID%. End it in Task Manager.
  exit /b 1
)
echo MyHandyBox stopped.
goto tidy

:notours
echo MyHandyBox is not running. Nothing was stopped.

:tidy
del "%DP_PIDFILE%" >nul 2>nul
del "%DP_RUNFILE%" >nul 2>nul
exit /b 0
