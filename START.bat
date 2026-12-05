@echo off
chcp 65001 >nul
title SafeChat
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js غير مثبت. سيفتح موقع التنزيل، ثبّته ثم شغّل START مرة أخرى.
  start https://nodejs.org
  pause
  exit /b
)

if not exist "node_modules" (
  echo جاري التجهيز لأول مرة... انتظر
  call npm install
)

if not exist "%USERPROFILE%\Desktop\SafeChat.lnk" (
  powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\SafeChat.lnk');$s.TargetPath='%~dp0START.bat';$s.WorkingDirectory='%~dp0';$s.IconLocation='%SystemRoot%\System32\shell32.dll,220';$s.Save()" >nul 2>nul
)

start "" /min cmd /c "timeout /t 3 >nul & (start chrome --app=http://localhost:3000 || start msedge --app=http://localhost:3000 || start http://localhost:3000)"

echo.
echo  ✅ SafeChat يعمل - لا تغلق هذه النافذة
echo.
node server.js
pause
