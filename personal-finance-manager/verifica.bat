@echo off
rem Aggiorna le librerie, esegue i test, crea l'eseguibile, controlla che parta
rem e scrive tutto in verifica.log. Non tocca i tuoi dati: usa un database temporaneo.
cd /d "%~dp0"
set "LOG=%~dp0verifica.log"
set "PYTHONUTF8=1"
set "LIBRERIE=non_eseguito"
set "TEST=non_eseguito"
set "BUILD=non_eseguito"
set "AVVIO=non_eseguito"
echo Verifica del %date% %time%> "%LOG%"

if not exist ".venv\Scripts\python.exe" goto manca_ambiente

echo Controllo delle librerie, serve internet...
echo ===== LIBRERIE =====>> "%LOG%"
.venv\Scripts\python -m pip install -e ".[dev]" >> "%LOG%" 2>&1
set "LIBRERIE=%errorlevel%"
if not "%LIBRERIE%"=="0" goto esito

echo Test in corso...
echo ===== TEST =====>> "%LOG%"
.venv\Scripts\python -m pytest -v >> "%LOG%" 2>&1
set "TEST=%errorlevel%"

echo Creazione dell'eseguibile in corso, puo' richiedere qualche minuto...
echo ===== ESEGUIBILE =====>> "%LOG%"
call crea_exe.bat nopause >> "%LOG%" 2>&1
set "BUILD=%errorlevel%"
if not "%BUILD%"=="0" goto esito

echo Controllo dell'avvio...
set "PFM_DATA_DIR=%TEMP%\pfm-verifica-%RANDOM%%RANDOM%"
start "" /wait "%~dp0dist\PersonalFinanceManager\PersonalFinanceManager.exe" --verifica
set "AVVIO=%errorlevel%"

:esito
set "RIGA=ESITO librerie=%LIBRERIE% test=%TEST% eseguibile=%BUILD% avvio=%AVVIO%"
>> "%LOG%" echo %RIGA%
echo.
echo %RIGA%   (0 = riuscito)
echo Dettagli salvati in verifica.log
pause
exit /b 0

:manca_ambiente
echo Manca l'ambiente: esegui prima installa.bat>> "%LOG%"
echo Manca l'ambiente: esegui prima installa.bat
pause
exit /b 1
