@echo off
cd /d "%~dp0"
start "" /min pyw watch-dashboard.py >> watch-dashboard.log 2>&1
