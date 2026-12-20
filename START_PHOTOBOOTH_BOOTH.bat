@echo off
title PowerPlay 3.0 — CAM. Photobooth Hardware Bridge (Native Canon EDSDK)
cd /d "C:\MyProject\PowerPlay-Photobooth"

echo ========================================================================
echo   POWERPLAY 3.0 - CAM. PHOTOBOOTH HARDWARE BRIDGE (NATIVE CANON EDSDK)
echo ========================================================================
echo.
echo [1/3] Membebaskan port USB Canon EOS (menutup digiCamControl/EOS Utility jika aktif)...
taskkill /F /IM CameraControl.exe >nul 2>&1
taskkill /F /IM "EOS Utility.exe" >nul 2>&1
taskkill /F /IM "EOS Utility 3.exe" >nul 2>&1
taskkill /F /IM canon_edsdk_daemon.exe >nul 2>&1
timeout /t 1 /nobreak >nul

echo [2/3] Menyalakan Hardware Bridge di http://127.0.0.1:8765 ...
echo       (JANGAN TUTUP jendela ini selama acara Photobooth berlangsung!)
echo.
echo       Setelah aktif:
echo       - Admin Kiosk : https://cam.powerplay.my.id/admin/kiosk
echo       - Photobooth  : https://cam.powerplay.my.id/photobooth
echo.

start "" cmd /c "timeout /t 4 /nobreak >nul && start https://cam.powerplay.my.id/photobooth"

python apps\hardware-bridge\main.py
pause
