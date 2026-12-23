@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto python
py -3 demo.py
goto done
:python
python demo.py
:done
if errorlevel 1 (
    echo Python 3.10 or newer is required. See docs/API_V1.md.
    pause
)
