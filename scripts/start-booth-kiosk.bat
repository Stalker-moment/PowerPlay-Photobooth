@echo off
setlocal enabledelayedexpansion

REM ============================================================================
REM PowerPlay 3.0 — 1-Click Booth Laptop Launcher (SuperDisplay USB + Kiosk)
REM Usage:
REM   start-booth-kiosk.bat                          (default http://localhost:3000/photobooth)
REM   start-booth-kiosk.bat https://booth.domain.com/photobooth
REM ============================================================================

set "ROOT_DIR=%~dp0.."
set "BOOTH_URL=%~1"
if "%BOOTH_URL%"=="" set "BOOTH_URL=http://localhost:3000/photobooth"

echo.
echo ================================================================
echo   POWERPLAY 3.0 — PHOTOBOOTH KIOSK LAUNCHER (SUPERDISPLAY USB)
echo ================================================================
echo   Target Booth URL : %BOOTH_URL%
echo   Hardware Bridge  : http://127.0.0.1:8765
echo ================================================================
echo.

REM 1. Check if Hardware Bridge (:8765) is already running; start if offline
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8765/health' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if errorlevel 1 (
    echo [1/3] Menyalakan CAM Hardware Bridge di port 8765...
    start "PowerPlay Hardware Bridge (:8765)" /min cmd /k "cd /d "%ROOT_DIR%\apps\hardware-bridge" && set PHOTOBOOTH_MOCK_HARDWARE=0 && set PHOTOBOOTH_ALLOW_SYNTHETIC=0 && python main.py --port 8765 --host 127.0.0.1"
    echo       Menunggu Hardware Bridge siap...
    timeout /t 4 /nobreak >nul
) else (
    echo [1/3] Hardware Bridge (:8765) sudah aktif.
)

REM 2. Verify Hardware Bridge health
powershell -NoProfile -Command "try { $h = Invoke-RestMethod -Uri 'http://127.0.0.1:8765/health' -TimeoutSec 3; Write-Host ('[2/3] Bridge OK | Camera: ' + $h.camera.model + ' (' + $h.camera.adapter + ') | Default Printer: ' + $h.printers.default) } catch { Write-Host '[2/3] PERINGATAN: Bridge belum merespons di :8765. Cek jendela Hardware Bridge.' }"

REM 3. Find Chrome or Edge and launch dedicated Kiosk profile
set "BROWSER="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if "%BROWSER%"=="" if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if "%BROWSER%"=="" if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if "%BROWSER%"=="" if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"

if "%BROWSER%"=="" (
    echo [3/3] Chrome/Edge tidak ditemukan otomatis. Buka manual: %BOOTH_URL%
    pause
    exit /b 1
)

echo [3/3] Membuka jendela Photobooth Kiosk...
echo       TIPS SUPERDISPLAY ^& CANON EOS 700D:
echo         - SuperDisplay: colok kabel USB + Extend Display (Win+P), geser jendela ke Layar 2, tekan F11
echo         - Canon 700D  : kabel Mini-USB + EOS Webcam Utility, tutup Canon EOS Utility di tray,
echo                         mode switch ke Movie, Auto Power Off = Disable, siapkan Dummy Battery ACK-E8 / LP-E8
echo         - Layar 1 (Laptop) tetap bisa buka /portal untuk operator, kertas printer ^& reprint
echo.

start "" "%BROWSER%" --app="%BOOTH_URL%" --user-data-dir="%TEMP%\powerplay-booth-kiosk-profile" --disable-pinch --overscroll-history-navigation=0 --autoplay-policy=no-user-gesture-required

endlocal
