@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto python
py -3 live.py
goto done
:python
python live.py
:done
if errorlevel 1 (
    echo Check the error above and Python 3.10+. See docs/API_V1.md.
    pause
)
