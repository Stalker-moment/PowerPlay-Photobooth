@echo off
title CAM. Photobooth - Production Kiosk Launcher
echo ========================================================
echo   CAM. POWERPLAY 3.0 - DEDICATED PHOTOBOOTH KIOSK
echo ========================================================
echo.

cd /d "%~dp0\.."

:: 1. Start or reload all production PM2 microservices cleanly
echo [*] Memastikan seluruh layanan PM2 berjalan (API, Web, AI Worker, Hardware Bridge)...
call npx pm2 startOrReload ecosystem.config.cjs --update-env
if %ERRORLEVEL% NEQ 0 (
    echo [!] Gagal menjalankan PM2. Pastikan sudah menjalankan build produksi dan pm2 terpasang.
    pause
    exit /b 1
)
call npx pm2 save >nul 2>&1

:: 2. Wait for Backend API health check on port 4000
echo [*] Menunggu Backend API terpadu di port 4000...
set API_RETRIES=0
:WAIT_API
powershell -Command "try { $res = Invoke-WebRequest -Uri 'http://127.0.0.1:4000/api/health' -UseBasicParsing -TimeoutSec 2; if ($res.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    set /a API_RETRIES+=1
    if %API_RETRIES% GEQ 15 (
        echo [!] Backend API belum merespons setelah 30 detik. Lanjutkan pemeriksaan web...
        goto WAIT_SERVER_INIT
    )
    timeout /t 2 /nobreak >nul
    goto WAIT_API
)
echo [V] Backend API siap!

:WAIT_SERVER_INIT
:: 3. Wait for Photobooth Web UI on port 3000
echo [*] Menunggu web server bilik foto di port 3000...
set RETRIES=0
:WAIT_SERVER
powershell -Command "try { $res = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/photobooth' -UseBasicParsing -TimeoutSec 2; if ($res.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    set /a RETRIES+=1
    if %RETRIES% GEQ 15 (
        echo [!] Server bilik foto belum siap setelah 30 detik, tetap membuka browser...
        goto LAUNCH_BROWSER
    )
    timeout /t 2 /nobreak >nul
    goto WAIT_SERVER
)
echo [V] Bilik foto photobooth siap!

:LAUNCH_BROWSER
:: 4. Detect Chrome or Edge
set BROWSER_EXE=
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
    set "BROWSER_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
) else if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
    set "BROWSER_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
) else if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" (
    set "BROWSER_EXE=%LocalAppData%\Google\Chrome\Application\chrome.exe"
) else if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
    set "BROWSER_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
) else if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
    set "BROWSER_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
)

if "%BROWSER_EXE%"=="" (
    echo [!] Chrome atau Edge tidak ditemukan di path default. Membuka URL di browser default...
    start http://localhost:3000/photobooth
    exit /b 0
)

echo [*] Membuka bilik foto layar penuh (Lockdown Kiosk Mode + Silent Browser Print)...
echo     Path: "%BROWSER_EXE%"
start "" "%BROWSER_EXE%" --kiosk --app=http://localhost:3000/photobooth --disable-pinch --overscroll-history-navigation=0 --no-first-run --disable-features=TranslateUI --kiosk-printing --user-data-dir="%TEMP%\cam-kiosk-session"

echo.
echo [V] Kiosk Photobooth telah berjalan di layar sentuh.
echo     Gunakan Alt+F4 untuk keluar atau Ctrl+Shift+A untuk panel operator.
exit /b 0
