@echo off
setlocal
cd /d "%~dp0" || exit /b 1
title Daily Insurance Report
echo Building the synthetic insurance report...
py -3 -c "import sys; sys.exit(sys.version_info[:2] < (3, 10))" >nul 2>&1
if not errorlevel 1 (
    py -3 "%~dp0build.py"
) else (
    python "%~dp0build.py"
)
if errorlevel 1 (
    echo Build failed. Check the error above and make sure Python 3.10 or later is installed.
    pause
    exit /b 1
)
echo Opening index.html...
start "" "%~dp0index.html"
exit /b 0
