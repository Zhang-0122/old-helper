@echo off
title 聆护 - 一键启动
color 0A
echo ==========================================
echo    聆护 一键启动(网页应用)
echo    启动后浏览器自动打开 http://localhost:8000
echo    关掉下面的后厨窗口 = 停止应用
echo ==========================================
cd /d "%~dp0backend"
start "聆护-后厨" cmd /k "python -m uvicorn main:app --port 8000"
timeout /t 4 /nobreak >/dev/null
start "" http://localhost:8000/
pause
