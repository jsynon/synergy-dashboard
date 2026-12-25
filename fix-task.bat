@echo off
powershell -NoProfile -Command "Unregister-ScheduledTask -TaskName 'Synergy Dashboard Watcher' -Confirm:$false -ErrorAction SilentlyContinue; $a = New-ScheduledTaskAction -Execute 'C:\Python315\pythonw.exe' -Argument '-u watch-dashboard.py' -WorkingDirectory 'D:\Downloads\synergy-dashboard'; $t = New-ScheduledTaskTrigger -AtLogOn; Register-ScheduledTask -TaskName 'Synergy Dashboard Watcher' -Action $a -Trigger $t -Force; Start-ScheduledTask -TaskName 'Synergy Dashboard Watcher'"
echo Done.
pause
