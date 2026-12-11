@echo off
cd /d "%~dp0"
start http://localhost:8794
node serve.js
