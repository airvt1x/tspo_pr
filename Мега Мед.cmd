@echo off
setlocal
cd /d "%~dp0"
node --preserve-symlinks --preserve-symlinks-main server.mjs --open
if errorlevel 1 pause
