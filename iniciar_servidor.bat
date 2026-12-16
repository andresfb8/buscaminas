@echo off
cd /d "%~dp0"
netstat -ano | findstr /R /C:":8080 .*LISTENING" >nul
if errorlevel 1 (
  schtasks /run /tn "Buscaminas Server" >nul 2>nul
  timeout /t 2 /nobreak >nul
)
netstat -ano | findstr /R /C:":8080 .*LISTENING" >nul
if errorlevel 1 (
  set "PYW=C:\Users\Usuario\AppData\Local\Python\pythoncore-3.14-64\pythonw.exe"
  if exist "%PYW%" (
    start "" "%PYW%" "server.py" 8080
  ) else (
    start "" /min python "server.py" 8080
  )
  timeout /t 1 /nobreak >nul
)
echo.
echo   Buscaminas esta listo (puerto 8080).
echo   En ESTE PC abre:   http://localhost:8080
echo   En el MOVIL abre:  http://IP-DE-ESTE-PC:8080   (mira la IP con ipconfig)
echo.
timeout /t 5 >nul
