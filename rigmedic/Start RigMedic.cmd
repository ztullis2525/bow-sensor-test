@echo off
title RigMedic
set "PCO_SCRIPT=%~dp0RigMedic.ps1"
if not exist "%~dp0lib\Core.ps1" (
  echo.
  echo   Please unzip the folder first.
  echo   Right-click the downloaded zip file, choose "Extract All",
  echo   then open "Start RigMedic" from the new folder.
  echo.
  pause
  exit /b 1
)
echo Starting RigMedic. Windows will ask for permission - choose Yes.
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$q=[char]34; try { Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -File ' + $q + $env:PCO_SCRIPT + $q) } catch { Write-Host 'Permission was not given, so nothing was started or changed.'; Start-Sleep 5 }"
