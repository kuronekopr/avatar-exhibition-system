@echo off
echo ========================================================
echo   Starting 3D Avatar Exhibition System (Windows Dev)
echo ========================================================

start "Gateway Server" cmd /k "cd gateway && npm run dev"
timeout /t 2 >nul
start "Operator Console" cmd /k "cd operator-console && npm run dev"

echo.
echo Gateway running on ws://localhost:8080
echo Operator Console opening on http://localhost:3000
echo.
pause
