@echo off
chcp 65001 >nul
title Pflanzenliste
cd /d "%~dp0"

rem Laeuft die App schon? Dann nur den Browser oeffnen.
curl -s -o nul http://localhost:5174/api/status 2>nul && (start "" http://localhost:5174 & exit /b 0)

where node >nul 2>nul || (echo Node.js fehlt. Bitte von https://nodejs.org die LTS-Version installieren. & pause & exit /b 1)

where git >nul 2>nul && (
  echo Hole Aktualisierungen von GitHub ...
  git pull --ff-only || echo Aktualisierung nicht moeglich, starte die vorhandene Version.
)

rem Pakete nur installieren, wenn sich package-lock.json geaendert hat
fc /b package-lock.json node_modules\.pflanzenliste-lock >nul 2>nul || (
  echo Installiere Pakete ...
  call npm install --no-audit --no-fund --loglevel=error || (echo Fehler bei npm install. & pause & exit /b 1)
  copy /y package-lock.json node_modules\.pflanzenliste-lock >nul
)

echo Baue die App ...
call npm run build --silent || (echo Fehler beim Bauen. & pause & exit /b 1)

start "" /min cmd /c "timeout /t 3 >nul & start http://localhost:5174"
echo.
echo Pflanzenliste laeuft auf http://localhost:5174
echo Dieses Fenster offen lassen. Schliessen beendet die App.
echo.
call npx tsx server/index.ts --static
pause
