@echo off
cd /d "%~dp0"
".build\midi-pipe.exe" --check
if errorlevel 1 echo Could not open the selected ports. Check the EuControl assignments and endpoint numbers.
pause
