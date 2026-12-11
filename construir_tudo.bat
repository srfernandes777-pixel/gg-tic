@echo off
rem GG-TIC: gera o programa, o instalador, o .zip portatil e o SHA-256 (veja construir_tudo.ps1).
rem De dois cliques neste arquivo, ou rode no terminal dentro da pasta do projeto.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0construir_tudo.ps1" %*
echo.
pause
