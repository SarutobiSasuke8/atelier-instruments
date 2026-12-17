@echo off
cd /d "%~dp0"
echo Atelier Voice - close this window to stop the local server.
"runtime\Scripts\python.exe" atelier.py
if errorlevel 1 pause
