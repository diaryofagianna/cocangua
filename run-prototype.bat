@echo off
setlocal
cd /d "%~dp0"
echo ========================================
echo   CO CA NGUA - 3D PLAYABLE PROTOTYPE
echo ========================================
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js chua duoc cai dat. Hay cai Node.js 22.12+ roi chay lai.
  pause
  exit /b 1
)
echo Node version:
node --version
echo.
echo Dang cai cac package can thiet...
npm install
if errorlevel 1 (
  echo Cai package that bai. Hay kiem tra ket noi Internet va thu lai.
  pause
  exit /b 1
)
echo.
echo Dang khoi dong prototype...
npm run dev
pause
