<#
.SYNOPSIS
    检查（并尽量安装）Tauri 2 在本机所需的工具链。

.DESCRIPTION
    对应需求文档 docs/requirements.md 第 4.1.1 节「前置依赖」。
    检查项：Node.js / WebView2 运行时 / Rust 工具链 / MSVC C++ 生成工具 / git。

    默认行为：只检查并打印结果，不做任何安装（-CheckOnly）。
    加 -Install 才会在 Rust 缺失时下载并静默安装 rustup（用户级，不需要管理员权限）。
    MSVC 生成工具需要管理员权限，本脚本不会自动提权安装，只给出确切命令。

.PARAMETER CheckOnly
    只检查，不安装。这是默认行为。

.PARAMETER Install
    在 Rust 工具链缺失时下载并安装 rustup。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\setup-tauri-toolchain.ps1
    只检查环境。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\setup-tauri-toolchain.ps1 -Install
    检查环境，并在需要时安装 Rust 工具链。
#>

[CmdletBinding()]
param(
    [switch]$CheckOnly,
    [switch]$Install
)

if (-not $Install) { $CheckOnly = $true }

$ErrorActionPreference = 'Continue'
$script:Problems = @()

function Write-Section([string]$Text) {
    Write-Host ''
    Write-Host "== $Text ==" -ForegroundColor Cyan
}

function Report([string]$Name, [bool]$Ok, [string]$Detail, [string]$Fix) {
    if ($Ok) {
        Write-Host ("  [OK]   {0,-22} {1}" -f $Name, $Detail) -ForegroundColor Green
    }
    else {
        Write-Host ("  [MISS] {0,-22} {1}" -f $Name, $Detail) -ForegroundColor Yellow
        if ($Fix) {
            Write-Host ("         -> {0}" -f $Fix) -ForegroundColor DarkGray
            $script:Problems += $Fix
        }
    }
}

function Get-CmdPath([string]$Name) {
    $c = Get-Command $Name -ErrorAction SilentlyContinue
    if ($c) { return $c.Source }
    return $null
}

Write-Host ''
Write-Host 'Tauri 2 工具链自检' -ForegroundColor White
Write-Host '（需求文档 docs/requirements.md 第 4.1.1 节）' -ForegroundColor DarkGray
if ($CheckOnly) {
    Write-Host '模式：仅检查（未加 -Install，不会安装任何东西）' -ForegroundColor DarkGray
}
else {
    Write-Host '模式：检查 + 安装缺失的 Rust 工具链' -ForegroundColor DarkGray
}

# ---------- 1. Node.js ----------
Write-Section '1. Node.js'
$nodePath = Get-CmdPath 'node'
if ($nodePath) {
    $nodeVer = (& node -v) 2>$null
    Report 'Node.js' $true ("{0}  在 {1}" -f $nodeVer, $nodePath) $null
}
else {
    Report 'Node.js' $false '未找到 node' '安装 Node.js LTS：https://nodejs.org/'
}
$managedNode = Join-Path $env:USERPROFILE '.workbuddy\binaries\node'
if (Test-Path $managedNode) {
    Write-Host ("        注意：本机另存在受管 Node 目录 {0}" -f $managedNode) -ForegroundColor DarkGray
    Write-Host '        构建时请固定使用其中一套，并记录到 README（见 4.1.1、风险 9）' -ForegroundColor DarkGray
}
$npmPath = Get-CmdPath 'npm'
$npmDetail = '未找到'
if ($npmPath) { $npmDetail = $npmPath }
Report 'npm' ([bool]$npmPath) $npmDetail '随 Node.js 一并安装'

# ---------- 2. WebView2 运行时 ----------
Write-Section '2. WebView2 运行时（Tauri 的运行时依赖）'
$wv2 = $null
$wv2Key = 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
if (Test-Path $wv2Key) {
    $wv2 = (Get-ItemProperty -Path $wv2Key -ErrorAction SilentlyContinue).pv
}
if (-not $wv2) {
    $wv2Dir = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\EdgeWebView\Application'
    if (Test-Path $wv2Dir) {
        $wv2 = (Get-ChildItem $wv2Dir -Directory -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending | Select-Object -First 1).Name
    }
}
$wv2Detail = '未检测到'
if ($wv2) { $wv2Detail = "版本 $wv2" }
Report 'WebView2 运行时' ([bool]$wv2) $wv2Detail `
    '安装 WebView2 Evergreen Runtime：https://developer.microsoft.com/microsoft-edge/webview2/'

# ---------- 3. Rust 工具链 ----------
Write-Section '3. Rust 工具链（编译原生层的必需项）'
$cargoPath = Get-CmdPath 'cargo'
if (-not $cargoPath) {
    $guess = Join-Path $env:USERPROFILE '.cargo\bin\cargo.exe'
    if (Test-Path $guess) { $cargoPath = $guess }
}
$rustcPath = Get-CmdPath 'rustc'
if (-not $rustcPath) {
    $guess = Join-Path $env:USERPROFILE '.cargo\bin\rustc.exe'
    if (Test-Path $guess) { $rustcPath = $guess }
}

$rustOk = [bool]$cargoPath
if ($rustOk) {
    $cargoVer = (& $cargoPath --version) 2>$null
    Report 'cargo' $true ("{0}  在 {1}" -f $cargoVer, $cargoPath) $null
    $rustcDetail = '未找到'
    if ($rustcPath) { $rustcDetail = (& $rustcPath --version) 2>$null }
    Report 'rustc' ([bool]$rustcPath) $rustcDetail `
        '重新运行 rustup-init，或把 %USERPROFILE%\.cargo\bin 加入 PATH'
}
else {
    Report 'Rust 工具链' $false '未找到 cargo / rustc，无法执行 tauri dev 或打包' `
        '运行本脚本并加 -Install，或手动执行：winget install Rustlang.Rustup'
}

if (-not $rustOk -and -not $CheckOnly) {
    Write-Host ''
    Write-Host '  正在下载 rustup-init.exe ...' -ForegroundColor Cyan
    $tmp = Join-Path $env:TEMP 'rustup-init.exe'
    try {
        $ProgressPreference = 'SilentlyContinue'
        Invoke-WebRequest -Uri 'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe' `
            -OutFile $tmp -UseBasicParsing
        Write-Host '  下载完成，开始安装（用户级，无需管理员权限）...' -ForegroundColor Cyan
        & $tmp -y --default-toolchain stable --profile default --no-modify-path
        $code = $LASTEXITCODE
        if ($code -eq 0) {
            Write-Host '  rustup 安装完成。请重开终端，或将 %USERPROFILE%\.cargo\bin 加入 PATH。' -ForegroundColor Green
            Write-Host '  然后重新运行本脚本确认。' -ForegroundColor Green
        }
        else {
            Write-Host ("  rustup-init 退出码 {0}，安装可能未完成。" -f $code) -ForegroundColor Yellow
        }
    }
    catch {
        Write-Host ("  下载或安装失败：{0}" -f $_.Exception.Message) -ForegroundColor Red
        Write-Host '  可改用 winget install Rustlang.Rustup' -ForegroundColor DarkGray
    }
}

# ---------- 4. MSVC C++ 生成工具 ----------
Write-Section '4. MSVC C++ 生成工具（编译 Rust 的链接器依赖）'
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$vcOk = $false
$vcDetail = '未检测到 VS C++ 生成工具'
if (Test-Path $vswhere) {
    $vcPath = (& $vswhere -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 `
            -property installationPath -latest) 2>$null
    if ($vcPath) {
        $vcOk = $true
        $vcDetail = "已安装，位置 $vcPath"
    }
}
if (-not $vcOk) {
    $vcDetail = '未检测到（首次编译 Rust 目标时会失败）'
}
Report 'MSVC 生成工具' $vcOk $vcDetail `
    '需管理员权限，请用【管理员】终端执行：winget install Microsoft.VisualStudio.2022.BuildTools --override "--quiet --wait --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"'

# ---------- 5. git ----------
Write-Section '5. git'
$gitPath = Get-CmdPath 'git'
if ($gitPath) {
    $gitVer = (& git --version) 2>$null
    Report 'git' $true ("{0}  在 {1}" -f $gitVer, $gitPath) $null
}
else {
    Report 'git' $false '未找到 git' '安装 Git for Windows：https://git-scm.com/download/win'
}

# ---------- 汇总 ----------
Write-Section '汇总'
if ($script:Problems.Count -eq 0) {
    Write-Host '  全部就绪，可以进入脚手架搭建（见需求文档第 13 节开放问题 #3）。' -ForegroundColor Green
    exit 0
}

Write-Host ("  仍有 {0} 项待处理：" -f $script:Problems.Count) -ForegroundColor Yellow
foreach ($p in $script:Problems) {
    Write-Host ("   - {0}" -f $p) -ForegroundColor Yellow
}
Write-Host ''
Write-Host '  处理完成后重新运行本脚本确认，并把实测输出记录到 README（验收清单第一项）。' -ForegroundColor DarkGray
exit 1
