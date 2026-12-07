@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist frontend\dist\index.html (
  echo Building frontend...
  pushd frontend
  call npm install
  call npm run build
  popd
)
if not exist backend\grandfit.db (
  echo Creating demo data...
  pushd backend
  ..\.venv\Scripts\python.exe seed.py
  popd
)
echo.
echo  GrandFit: http://127.0.0.1:8000
echo  API docs: http://127.0.0.1:8000/docs
echo.
start "" http://127.0.0.1:8000
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
