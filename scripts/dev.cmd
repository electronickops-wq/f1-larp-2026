@echo off
REM Локальный запуск дев-стенда.
REM Node.js установлен, но не всегда прописан в PATH процесса, из которого нас запускают,
REM поэтому при необходимости добавляем его сами.
where node >nul 2>nul
if errorlevel 1 set "PATH=C:\Program Files\nodejs;%PATH%"

REM Vite слушает 5173, бэкенд — 3000. PORT снаружи может быть занят обёрткой.
set "SERVER_PORT=3000"

cd /d "%~dp0.."
npm run dev
