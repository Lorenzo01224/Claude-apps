@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js non trovato. Installa la versione LTS da https://nodejs.org e riprova.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Prima installazione dei componenti, serve internet solo questa volta...
  call npm ci
  if errorlevel 1 goto errore
)
if not exist dist\index.html (
  call npm run build
  if errorlevel 1 goto errore
)
echo.
echo Finanze e' disponibile su http://localhost:5173
echo Lascia aperta questa finestra mentre usi l'applicazione.
call npm run preview -- --open
if errorlevel 1 goto errore
exit /b 0
:errore
echo.
echo Qualcosa non ha funzionato. Se la porta 5173 e' occupata, chiudi l'altra finestra di Finanze.
pause
exit /b 1
