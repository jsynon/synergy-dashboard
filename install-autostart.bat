@echo off
schtasks /create /tn "Synergy Dashboard Watcher" /tr "\"%~dp0watch-dashboard-background.bat\"" /sc onlogon /f
echo Installed. It will start at next logon. Run watch-dashboard-background.bat now to start it immediately.
pause
