@echo off
cd /d "%~dp0"
.venv\Scripts\python -m pfm
if errorlevel 1 pause
