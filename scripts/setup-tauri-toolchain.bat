@echo off
chcp 65001 >nul
setlocal

rem ---------------------------------------------------------------------
rem  Tauri 2 toolchain self-check / installer launcher
rem  See docs/requirements.md section 4.1.1
rem
rem  Usage:
rem    Double-click this file   -> check only, installs nothing
rem    Pass -Install            -> check and install missing Rust toolchain
rem
rem  MSVC C++ build tools need administrator rights. If they are missing,
rem  right-click this file -> "Run as administrator" and follow the winget
rem  command printed by the script.
rem
rem  NOTE: this .bat is intentionally ASCII-only. Windows PowerShell 5.1
rem  mis-decodes UTF-8 files without a BOM, so all non-ASCII output is
rem  produced by the .ps1 (which IS saved with a BOM).
rem ---------------------------------------------------------------------

set "SCRIPT_DIR=%~dp0"
set "PS1=%SCRIPT_DIR%setup-tauri-toolchain.ps1"

if not exist "%PS1%" (
    echo [ERROR] Cannot find %PS1%
    pause
    exit /b 1
)

rem Prefer PowerShell 7 (pwsh) when available, fall back to Windows PowerShell.
set "PSEXE="
where pwsh >nul 2>&1
if not errorlevel 1 set "PSEXE=pwsh"
if not defined PSEXE (
    where powershell >nul 2>&1
    if not errorlevel 1 set "PSEXE=powershell"
)
if not defined PSEXE (
    echo [ERROR] Neither pwsh nor powershell was found on PATH.
    pause
    exit /b 1
)

echo.
echo Running toolchain self-check via %PSEXE% ...
echo.

"%PSEXE%" -NoProfile -ExecutionPolicy Bypass -File "%PS1%" %*
set "RC=%ERRORLEVEL%"

echo.
if "%RC%"=="0" (
    echo Result: all prerequisites are ready.
) else (
    echo Result: there are still pending items ^(exit code %RC%^), see output above.
)
echo.
pause
exit /b %RC%
