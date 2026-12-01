@echo off
chcp 65001 >nul
title Dashboard Meta Ads y Rentabilidad - Instituto para la Calidad PUCP
echo ============================================================================
echo   INSTITUTO PARA LA CALIDAD PUCP - SISTEMA ANALITICO META ADS Y CONVERSION
echo ============================================================================
echo.
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se encontro Node.js instalado en este equipo.
  echo Descarga e instala Node.js LTS desde https://nodejs.org/ y vuelve a intentarlo.
  pause
  exit /b 1
)

if not exist "backend\data" (
  mkdir "backend\data"
)

if not exist "backend\node_modules" (
  echo [1/3] Instalando dependencias de backend...
  call npm --prefix backend install
  if errorlevel 1 (
    echo [ERROR] Fallo la instalacion de dependencias del backend.
    pause
    exit /b 1
  )
)

if not exist "frontend\node_modules" (
  echo [2/3] Instalando dependencias de frontend...
  call npm --prefix frontend install
  if errorlevel 1 (
    echo [ERROR] Fallo la instalacion de dependencias del frontend.
    pause
    exit /b 1
  )
)

rem Siempre recompila para que los cambios de frontend\src se vean al iniciar
(
  echo [3/3] Compilando interfaz optimizada...
  call npm --prefix frontend run build
  if errorlevel 1 (
    echo [ERROR] Fallo la compilacion del frontend.
    pause
    exit /b 1
  )
)

echo.
echo Iniciando servidor en tiempo real en http://localhost:3080 ...
echo (No cierres esta ventana mientras uses el dashboard)
echo.

start "" /b cmd /c "timeout /t 3 /nobreak >nul & start "" "http://localhost:3080""
node backend/server/index.js

echo.
echo [AVISO] El servidor se detuvo. Revisa el mensaje de arriba si hubo algun error.
pause
