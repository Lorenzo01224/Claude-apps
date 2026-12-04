@echo off
rem Crea l'eseguibile in dist\PersonalFinanceManager\
cd /d "%~dp0"
.venv\Scripts\python -m PyInstaller --noconfirm --clean --windowed --onedir ^
  --name PersonalFinanceManager --paths src --specpath build ^
  --add-data "%~dp0src\pfm\db\migrations;pfm\db\migrations" ^
  src\pfm\__main__.py || goto errore
echo.
echo Eseguibile creato in dist\PersonalFinanceManager\
if not "%~1"=="nopause" pause
exit /b 0
:errore
echo.
echo ERRORE: copia il testo qui sopra e invialo a Claude.
if not "%~1"=="nopause" pause
exit /b 1
