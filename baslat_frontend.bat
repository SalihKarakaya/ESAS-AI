@echo off
title ESAS_FRONTEND - Arayuz
color 0A

:: Ana dizini belirle
set BASE_PATH=%~dp0
cd /d "%BASE_PATH%"

echo ======================================================
echo     ESAS AI - FRONTEND SISTEMI BASLATILIYOR
echo     ERISIM ADRESI: http://localhost:3000
echo ======================================================
echo.

:: 1. ADIM: Tarayiciyi localhost uzerinden ac
echo [*] Tarayici yonlendiriliyor: http://localhost:3000
start http://localhost:3000

:: 2. ADIM: Frontend klasorune gir ve sistemi calistir
if exist "frontend" (
    cd /d "%BASE_PATH%frontend"
    echo [*] npx next dev komutu calistiriliyor...
    :: Next.js varsayilan olarak localhost'ta baslar
    npx next dev -p 3000
) else (
    echo [!] HATA: "frontend" klasoru bulunamadi!
    pause
    exit
)

if %errorlevel% neq 0 (
    echo.
    echo [!] HATA: Frontend baslatilamadi! Node.js yuklu mu?
    pause
)