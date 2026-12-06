@echo off
chcp 65001 >nul
title ListenAI Backend
cd /d "%~dp0..\backend"
echo ============================================
echo   ListenAI Backend Starting...
echo ============================================
if not exist ".venv\Scripts\python.exe" (
    echo [ERROR] venv not found. See SETUP.md for install steps.
    pause
    exit /b 1
)
set HF_ENDPOINT=https://hf-mirror.com
".venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
pause
