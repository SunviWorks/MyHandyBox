@echo off
rem MyHandyBox - developed by Aseem Sharma
rem Starts MyHandyBox. Double-click this file. If it is already running, its page is opened instead.
rem This file (with stop.bat) is all MyHandyBox needs on Windows; it also runs MyHandyBox again after Restart in the page.
rem "start.bat hidden" (or start-hidden.bat) runs it without a window.
rem MYHANDYBOX_HIDDEN=1 means there is no window: never wait for a key.
rem "start.bat window" (the desktop shortcut) does the same as "hidden" and opens a browser window of its own.
rem With fast-start.txt beside this file, the program is built once into fast-start\ and that copy is run from then on.
if not exist "%~dp0app\Program.cs" (
  echo MyHandyBox is still inside the zip file, so it cannot start.
  echo Right-click the zip file, choose Extract All, and start it from the new folder.
  if not "%MYHANDYBOX_NO_BROWSER%"=="1" pause
  exit /b 1
)
if /i "%~1"=="signin" goto signin
cd /d "%~dp0app"
set "MYHANDYBOX_LAUNCHER=1"
rem The .NET tool that runs MyHandyBox reports nothing about its use to Microsoft and does not look for updates.
set "DOTNET_CLI_TELEMETRY_OPTOUT=1"
set "DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE=1"
if /i "%~1"=="window" set "MYHANDYBOX_WINDOW=1"

call "%~dp0stop.bat" check
if not errorlevel 1 goto running

rem Fast start: DP_FAST is the built program when it can be used. A copy that is current needs no SDK check and no build.
set "DP_FAST="
set "DP_TRY_FAST="
set "DP_BUILT=%~dp0fast-start\Program.exe"
if exist "%~dp0fast-start.txt" if not exist "%~dp0fast-start\cannot-run.txt" set "DP_TRY_FAST=1"
if not defined DP_TRY_FAST goto sdk
if not exist "%DP_BUILT%" goto sdk
call :ask check
if "%DP_CODE%"=="0" set "DP_FAST=%DP_BUILT%"
if defined DP_FAST goto go

:sdk
rem "dotnet --version" run here follows global.json, so it fails exactly when the app could not be built.
where dotnet >nul 2>nul
if errorlevel 1 goto nosdk
call dotnet --version >nul 2>nul
if errorlevel 1 goto nosdk
if defined DP_TRY_FAST call :build

:go
echo Starting MyHandyBox... the first start can take a little while.
if /i "%~1"=="hidden" goto hide
if /i "%~1"=="window" goto hide

rem Just built by the hidden start, which is still running that program file: use it as it is, this once.
set "DP_BUILD=--no-cache"
if "%MYHANDYBOX_JUST_BUILT%"=="1" set "DP_BUILD=--no-build"
set "MYHANDYBOX_JUST_BUILT="

rem One block, so it is read whole: an update may replace this file while MyHandyBox runs.
rem Exit code 42 = restart and keep the open page, 43 = restart and open the new address.
(
  if defined DP_FAST ("%DP_FAST%") else (call dotnet run %DP_BUILD% Program.cs)
  if errorlevel 42 if not errorlevel 43 (set "MYHANDYBOX_RESTARTED=1" & call "%~f0" & exit /b)
  if errorlevel 43 if not errorlevel 44 (set "MYHANDYBOX_RESTARTED=" & call "%~f0" & exit /b)
  if not "%MYHANDYBOX_HIDDEN%"=="1" pause
  exit /b
)

:hide
if defined DP_FAST ("%DP_FAST%" --hidden) else (call dotnet run --no-cache Program.cs -- --hidden)
rem not "if errorlevel 1": a program that crashes ends with a negative number
if not "%errorlevel%"=="0" (
  if not "%MYHANDYBOX_HIDDEN%"=="1" pause
  exit /b 1
)
exit /b 0

rem At sign-in the file in the Startup folder and the scheduled task both run "start.bat signin". One start goes ahead at a
rem time: the other waits, then finds MyHandyBox running (or tries itself, when the first start failed). No browser tab.
:signin
set "MYHANDYBOX_RESTARTED=1"
set "DP_WAITS=0"
set "DP_TRIES=200"
if defined MYHANDYBOX_SIGNIN_TRIES set "DP_TRIES=%MYHANDYBOX_SIGNIN_TRIES%"
:signin_wait
set "DP_HELD="
rem the lock file is held open while the block runs; Windows lets go of it however the start ends
8>&2 2>nul (
  9>"%TEMP%\myhandybox-signin.lock" (
    set "DP_HELD=1"
    2>&8 call "%~f0" hidden
  )
)
if defined DP_HELD exit /b
set /a DP_WAITS+=1
rem a lock that can never be had must not mean that MyHandyBox does not start
if %DP_WAITS% geq %DP_TRIES% goto signin_anyway
ping -n 4 127.0.0.1 >nul
goto signin_wait

:signin_anyway
call "%~f0" hidden
exit /b

:running
set "DP_URL="
if exist myhandybox.run set /p DP_URL=<myhandybox.run
echo MyHandyBox is already running.
if /i not "%DP_URL:~0,7%"=="http://" (
  echo Use the MyHandyBox page that is already open, or run stop.bat first.
  if not "%MYHANDYBOX_HIDDEN%"=="1" pause
  exit /b 0
)
echo %DP_URL%
if "%MYHANDYBOX_NO_BROWSER%"=="1" exit /b 0
if "%MYHANDYBOX_RESTARTED%"=="1" exit /b 0
if not "%MYHANDYBOX_WINDOW%"=="1" goto tab
rem The second line of myhandybox.run is the running program's file: it knows how to open a new window.
set "DP_EXE="
for /f "usebackq skip=1 delims=" %%e in ("myhandybox.run") do if not defined DP_EXE set "DP_EXE=%%e"
if not defined DP_EXE goto tab
if not exist "%DP_EXE%" goto tab
"%DP_EXE%" --window "%DP_URL%"
exit /b 0

:tab
start "" "%DP_URL%"
exit /b 0

:nosdk
echo MyHandyBox needs the .NET 10 SDK, and this computer does not have it.
echo SDKs found:
where dotnet >nul 2>nul
if errorlevel 1 (echo   none) else (call dotnet --list-sdks)
rem A page with the direct download for this computer and what to do next (app\help).
set "DP_HELP=%~dp0app\help\dotnet-windows.html"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "DP_HELP=%~dp0app\help\dotnet-windows-arm.html"
echo How to install it: "%DP_HELP%"
if "%MYHANDYBOX_NO_BROWSER%"=="1" exit /b 1
if "%MYHANDYBOX_HIDDEN%"=="1" exit /b 1
rem nor at log in: nobody asked for a page then (the window says it)
if "%MYHANDYBOX_RESTARTED%"=="1" exit /b 1
start "" "%DP_HELP%"
echo After installing, double-click start-hidden.bat again.
pause
exit /b 1

rem ---- fast start: build the copy (into an emptied fast-start\), and remember it when this computer cannot run it
:build
echo Preparing MyHandyBox so that it starts faster. This happens once after an install or an update.
if exist "%~dp0fast-start" rmdir /s /q "%~dp0fast-start"
call dotnet build Program.cs --no-incremental -o "%~dp0fast-start" -v:q -nologo
if errorlevel 1 exit /b
call :ask stamp
if "%DP_CODE%"=="0" (set "DP_FAST=%DP_BUILT%") else (>"%~dp0fast-start\cannot-run.txt" echo The built program could not run on this computer. Delete this folder to try again.)
exit /b

rem ---- ask the built program. 0 = fine, 10 = built from other source, anything else = it did not run
:ask
"%DP_BUILT%" --fast-start %1 >nul 2>nul
set "DP_CODE=%errorlevel%"
if "%DP_CODE%"=="0" exit /b
if "%DP_CODE%"=="10" exit /b
rem Perhaps .NET is somewhere unusual, where only the "dotnet" command finds it: say where it is and ask again.
for /f "tokens=2 delims=[]" %%p in ('dotnet --list-runtimes 2^>nul ^| findstr /b /c:"Microsoft.NETCore.App 10."') do set "DOTNET_ROOT=%%~fp\..\.."
"%DP_BUILT%" --fast-start %1 >nul 2>nul
set "DP_CODE=%errorlevel%"
exit /b
