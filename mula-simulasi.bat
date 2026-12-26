@echo off
title Silfosing 3D Simulator Server
echo Memulakan pelayan web tempatan Silfosing 3D di http://localhost:8080 ...
start "" http://localhost:8080
powershell -ExecutionPolicy Bypass -File "%~dp0start-server.ps1" -Port 8080
