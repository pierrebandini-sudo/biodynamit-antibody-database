@echo off
setlocal
cd /d "%~dp0"
set "SOURCE=%~1"
if not defined SOURCE (
  echo Glissez le ZIP ou le dossier V2.1 TEST ici, puis validez.
  set /p "SOURCE=Chemin : "
)
set "SOURCE=%SOURCE:"=%"
if not defined SOURCE goto :failed
where py >nul 2>nul
if not errorlevel 1 (
  py -3 "%~dp0build_v22.py" "%SOURCE%"
) else (
  python "%~dp0build_v22.py" "%SOURCE%"
)
if errorlevel 1 goto :failed
echo.
echo Dossier V2.2 TEST et ZIP crees dans ce repertoire.
pause
exit /b 0
:failed
echo.
echo Construction non terminee. Voir le message ci-dessus.
pause
exit /b 1
