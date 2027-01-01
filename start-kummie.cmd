@echo off
rem Starts KUMMIE on this computer: shop, admin panel and API. Keep this window open.
title KUMMIE
cd /d "%~dp0"
call pnpm install --frozen-lockfile || goto failed
call pnpm --filter api db:migrate || goto failed
echo.
echo   Site:   http://localhost:3000/bg   (/en, /ro)
echo   Admin:  http://localhost:5180
echo   To stop: close this window.
echo.
call pnpm exec turbo run dev --filter=web --filter=admin --filter=api
goto end
:failed
echo.
echo   KUMMIE did not start. Send a photo of this window to Claude.
:end
pause
