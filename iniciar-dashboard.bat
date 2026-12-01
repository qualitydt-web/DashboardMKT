@echo off
chcp 65001 >nul
title Dashboard Meta Ads y Rentabilidad - Instituto para la Calidad PUCP
echo ============================================================================
echo   INSTITUTO PARA LA CALIDAD PUCP - SISTEMA ANALITICO META ADS Y CONVERSION
echo ============================================================================
echo.
cd /d "%~dp0"
if not exist "backend\node_modules" (
  echo [1/3] Instalando dependencias de backend...
  call npm --prefix backend install
)
if not exist "frontend\node_modules" (
  echo [2/3] Instalando dependencias de frontend...
  call npm --prefix frontend install
)
if not exist "frontend\dist\index.html" (
  echo [3/3] Compilando interfaz optimizada...
  call npm --prefix frontend run build
)
echo Iniciando servidor en tiempo real en http://localhost:3080 ...
start "" "http://localhost:3080"
node backend/server/index.js
pause
