@echo off
rem MyHandyBox - developed by Aseem Sharma
rem Starts MyHandyBox without a window. Double-click this file. To stop: Menu ^> Quit in the page, or stop.bat.
if not exist "%~dp0app\Program.cs" (
  echo MyHandyBox is still inside the zip file, so it cannot start.
  echo Right-click the zip file, choose Extract All, and start it from the new folder.
  if not "%MYHANDYBOX_NO_BROWSER%"=="1" pause
  exit /b 1
)
call "%~dp0start.bat" hidden
