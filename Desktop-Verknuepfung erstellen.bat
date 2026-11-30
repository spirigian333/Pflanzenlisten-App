@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$w = New-Object -ComObject WScript.Shell; $s = $w.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\Pflanzenliste.lnk'); $s.TargetPath = '%~dp0Pflanzenliste starten.bat'; $s.WorkingDirectory = '%~dp0'; $s.WindowStyle = 7; $s.Save()"
echo Verknuepfung "Pflanzenliste" auf dem Desktop erstellt. Doppelklick darauf startet die App.
pause
