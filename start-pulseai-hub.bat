@echo off
title PulseAI Hub Launcher
set "ROOT=%~dp0"
echo Starting PulseAI Hub (API + 24/7 Auto-Sync Worker + Web UI) from "%ROOT%"...
cd /d "%ROOT%"

start "PulseAI API (4000)" cmd /k "cd /d ""%ROOT%"" && pnpm --filter @pulseai/api start"
start "PulseAI 24/7 Worker" cmd /k "cd /d ""%ROOT%"" && pnpm --filter @pulseai/worker start"
start "PulseAI Web (3000)" cmd /k "cd /d ""%ROOT%"" && pnpm --filter @pulseai/web start"

echo Waiting 4 seconds for servers to boot...
timeout /t 4 /nobreak >nul
start "" "http://localhost:3000"
echo PulseAI Hub is running! Keep the 3 minimized windows open for 24/7 auto-updates.
