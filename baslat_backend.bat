@echo off
title ESAS_BACKEND - AI Motoru
color 0B

:: Ana dizini belirle
set BASE_PATH=%~dp0
cd /d "%BASE_PATH%"

echo ======================================================
echo     ESAS AI - BACKEND SISTEMI BASLATILIYOR
echo     API ERISIM ADRESI: http://127.0.0.1:8000
echo ======================================================
echo.
echo [*] Sanal ortam kullanilarak uvicorn baslatiliyor...
echo [*] Modellerin yuklenmesi 1 dakika kadar surebilir.
echo.

:: Backend klasorune gir ve ana dizindeki venv'i kullanarak calistir
if exist "backend" (
    cd /d "%BASE_PATH%backend"
    :: Sadece yerel makineden erisim icin host 127.0.0.1 yapildi
    ..\venv\Scripts\python.exe -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
) else (
    echo [!] HATA: "backend" klasoru bulunamadi!
    pause
    exit
)

if %errorlevel% neq 0 (
    echo.
    echo [!] HATA: Backend baslatilamadi! 
    echo [!] Lutfen venv klasorunun ve backend/main.py dosyasinin yerini kontrol edin.
    pause
)