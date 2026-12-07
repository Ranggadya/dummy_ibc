@echo off
title IBC Center - Starter
echo Starting IBC Center Services...
echo.

REM ===== 1) START DOCKER DB =====
echo [1/4] Starting Docker Postgres...
docker start ibc-postgres

REM ===== 2) START BACKEND API =====
echo [2/4] Starting Backend API...
start "IBC API" cmd /k "cd /d "%~dp0api" && go run ./cmd/server"

REM ===== 3) START FETCH WORKER =====
echo [3/4] Starting Fetch Worker...
start "IBC Fetch" cmd /k "cd /d "%~dp0ibc-center-fetch" && go run ."

REM ===== 4) START FRONTEND =====
echo [4/4] Starting Frontend...
start "IBC Frontend" cmd /k "cd /d "%~dp0web" && npm run dev"

echo.
echo ===================================================
echo  IBC Center Services telah dijalankan!
echo  Website Frontend : http://localhost:5173
echo  Backend API      : http://localhost:8000
echo ===================================================
pause