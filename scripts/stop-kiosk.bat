@echo off
title CAM. Photobooth - Shutdown Kiosk
echo ========================================================
echo   CAM. POWERPLAY 3.0 - SHUTDOWN KIOSK
echo ========================================================
echo.

echo [*] Menutup jendela kiosk browser...
taskkill /F /IM chrome.exe /FI "WINDOWTITLE eq CAM.*" >nul 2>&1
taskkill /F /IM msedge.exe /FI "WINDOWTITLE eq CAM.*" >nul 2>&1

echo [*] Apakah Anda juga ingin menghentikan layanan background PM2? (Y/N)
set /p STOP_PM2="Pilihan Anda (Default: N): "
if /i "%STOP_PM2%"=="Y" (
    echo [*] Menghentikan semua proses PM2...
    call npx pm2 stop all
    echo [V] Semua layanan dihentikan.
) else (
    echo [*] Layanan PM2 tetap berjalan di background.
)

echo.
echo [V] Selesai.
timeout /t 3 >nul
exit /b 0

