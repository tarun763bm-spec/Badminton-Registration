@echo off
cd /d "%~dp0"
echo Starting the local badminton registration server.
echo Open http://localhost:3000 in your browser.
echo Admin: http://localhost:3000/admin
echo Username: admin
echo The generated password is in .data\admin-password.txt
node server.js
pause
