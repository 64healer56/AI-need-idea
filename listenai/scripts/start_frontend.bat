@echo off
chcp 65001 >nul
title ListenAI Frontend
cd /d "%~dp0..\frontend"
echo ============================================
echo   ListenAI Frontend Starting...
echo ============================================
if not exist "node_modules" (
    echo [INFO] Installing dependencies, please wait...
    npm install
)
npm run dev
pause
