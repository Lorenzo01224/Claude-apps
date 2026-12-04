@echo off
rem Crea l'ambiente virtuale e installa le librerie. Serve internet.
cd /d "%~dp0"
py -3.14 -m venv .venv || goto errore
.venv\Scripts\python -m pip install --upgrade pip || goto errore
.venv\Scripts\python -m pip install -e ".[dev]" || goto errore
echo.
echo Installazione completata.
pause
exit /b 0
:errore
echo.
echo ERRORE: copia il testo qui sopra e invialo a Claude.
pause
exit /b 1
