@echo off
chcp 65001 >nul
title Push ListenAI to GitHub
setlocal

set SOURCE=%~dp0
set TARGET=https://github.com/64healer56/AI-need-idea.git
set WORK=%TEMP%\listenai_gh_push

echo ============================================
echo   Push ListenAI into AI-need-idea / listenai
echo ============================================
echo.
echo  Source: %SOURCE%
echo  Target: %TARGET%
echo.
echo  A GitHub login popup may appear. Please log in.
echo.
pause

echo.
echo [1/5] Preparing work folder...
if exist "%WORK%" rmdir /s /q "%WORK%"
mkdir "%WORK%"

echo [2/5] Cloning your repository...
git clone "%TARGET%" "%WORK%\repo"
if errorlevel 1 (
  echo [ERROR] Clone failed. Check network / proxy / GitHub login.
  goto fail
)

echo [3/5] Copying ListenAI source into listenai\ ...
mkdir "%WORK%\repo\listenai"
xcopy "%SOURCE%*" "%WORK%\repo\listenai\" /E /I /H /Y /EXCLUDE:%SOURCE%exclude-for-github.txt
if errorlevel 1 (
  echo [ERROR] Copy failed.
  goto fail
)

echo [4/5] Committing...
cd /d "%WORK%\repo"
git config user.name "64healer56"
git config user.email "64healer56@users.noreply.github.com"
git add -A
git commit -m "Add ListenAI: system-audio transcription and bilingual subtitle learning tool"
if errorlevel 1 (
  echo [NOTE] Nothing to commit or commit failed.
)

echo [5/5] Pushing...
git push origin main
if errorlevel 1 (
  echo [ERROR] Push failed.
  goto fail
)

echo.
echo ============================================
echo   SUCCESS! Check https://github.com/64healer56/AI-need-idea
echo ============================================
goto done

:fail
echo.
echo [FAILED] See the error above. Common causes:
echo   - No internet / proxy blocking github.com
echo   - Not logged in to GitHub
echo   - Repository permission
echo.

:done
pause
