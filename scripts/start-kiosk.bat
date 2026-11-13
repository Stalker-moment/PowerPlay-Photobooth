@echo off
title CAM. Photobooth - Production Kiosk Launcher
echo ========================================================
echo   CAM. POWERPLAY 3.0 - DEDICATED PHOTOBOOTH KIOSK
echo ========================================================
echo.

cd /d "%~dp0\.."

:: 1. Check & start PM2 processes if needed
echo [*] Memeriksa status background microservices (PM2)...
call npx pm2 ping >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [*] Menjalankan layanan PM2 (API, Web, AI Worker, Hardware Bridge)...
    call npx pm2 start ecosystem.config.cjs
) else (
    echo [V] Layanan PM2 aktif. Memastikan proses online...
    call npx pm2 resurrect >nul 2>&1
)

:: 2. Wait for web server to be reachable
echo [*] Menunggu web server bilik foto di port 3000...
set RETRIES=0
:WAIT_SERVER
powershell -Command "try { $res = Invoke-WebRequest -Uri 'http://localhost:3000/photobooth' -UseBasicParsing -TimeoutSec 2; if ($res.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    set /a RETRIES+=1
    if %RETRIES% GEQ 15 (
        echo [!] Server belum siap setelah 30 detik, melanjutkan membuka browser...
        goto LAUNCH_BROWSER
    )
    timeout /t 2 /nobreak >nul
    goto WAIT_SERVER
)
echo [V] Bilik foto photobooth siap!

:LAUNCH_BROWSER
:: 3. Detect Chrome or Edge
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

echo [*] Membuka bilik foto layar penuh (Lockdown Kiosk Mode)...
echo     Path: "%BROWSER_EXE%"
start "" "%BROWSER_EXE%" --kiosk --app=http://localhost:3000/photobooth --disable-pinch --overscroll-history-navigation=0 --no-first-run --disable-features=TranslateUI --kiosk-printing --user-data-dir="%TEMP%\cam-kiosk-session"

echo.
echo [V] Kiosk Photobooth telah berjalan di layar sentuh.
echo     Gunakan Alt+F4 atau Ctrl+Shift+A untuk membuka panel operator.
exit /b 0

