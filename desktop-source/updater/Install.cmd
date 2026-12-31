@echo off
setlocal
set "APP=%LOCALAPPDATA%\Programs\Scoutdesk6\resources\app"
tasklist /FI "IMAGENAME eq Scoutdesk.exe" | findstr /I "Scoutdesk.exe" >nul
if not errorlevel 1 (
 echo Right-click the Scoutdesk tray icon and choose Quit Scoutdesk first.
 pause
 exit /b 1
)
if not exist "%APP%\node.exe" (
 echo Scoutdesk 6.2 not found in the default location.
 pause
 exit /b 1
)
"%APP%\node.exe" "%~dp0update.cjs" "%APP%" install
if errorlevel 1 (
 echo Patch failed. Check the error above.
) else (
 echo Open Scoutdesk from your desktop shortcut.
)
pause
