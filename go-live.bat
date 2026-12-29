@echo off
cd /d "%~dp0"
title Heist go-live
where node >nul 2>&1 || (echo Node.js is not installed. Get it from https://nodejs.org then run this again. & pause & exit /b 1)
echo [1/5] Installing site dependencies...
call npm install --omit=dev
echo [2/5] Installing pm2...
call npm install -g pm2 pm2-windows-startup
echo [3/5] Starting site + Caddy (HTTPS)...
call pm2 delete heist >nul 2>&1
call pm2 delete caddy >nul 2>&1
call pm2 start server.js --name heist
call pm2 start caddy.exe --name caddy --interpreter none -- run --config Caddyfile
call pm2 save
echo [4/5] Auto-start on reboot...
call pm2-startup install
echo [5/5] Opening firewall ports 80 and 443...
netsh advfirewall firewall add rule name="Heist Web" dir=in action=allow protocol=TCP localport=80,443
echo.
echo Done. Give it a minute, then open https://rojotoolss.lol
echo Logs: pm2 logs caddy   /   pm2 logs heist
pause
