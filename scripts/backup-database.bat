@echo off
title CAM. Photobooth - Database Backup Tool
echo ===================================================
echo   CAM. PHOTOBOOTH - POSTGRESQL DATABASE BACKUP
echo ===================================================
echo.

cd /d "%~dp0\.."

echo [*] Menjalankan pencadangan data sistem...
py -3.11 scripts\backup.py
if %ERRORLEVEL% EQU 0 (
    echo.
    echo [V] Pencadangan berhasil dibuat di folder storage\backups\
) else (
    echo.
    echo [X] Gagal melakukan pencadangan database. Periksa koneksi PostgreSQL.
)

echo.
pause

