@echo off
chcp 65001 >nul
title ListenAI - Phone Mode
cd /d "%~dp0..\backend"
echo ============================================
echo   ListenAI Phone Mode
echo   LAN access for your phone
echo ============================================
echo.
if not exist ".venv\Scripts\python.exe" (
    echo [ERROR] venv not found. See SETUP.md for install steps.
    pause
    exit /b 1
)
echo ============================================
echo   Open THIS address on your phone:
".venv\Scripts\python.exe" -c "import socket;s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.connect(('8.8.8.8',80));print('     http://'+s.getsockname()[0]+':8000');s.close()"
echo ============================================
echo   Phone must be on the SAME WiFi.
echo   Keep this window open. Ctrl+C to stop.
echo   Record/transcribe still run on this PC.
echo ============================================
echo.
set HF_ENDPOINT=https://hf-mirror.com
".venv\Scripts\python.exe" -m uvicorn app.main:app --host 0.0.0.0 --port 8000
pause
