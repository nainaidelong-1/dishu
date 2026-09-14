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

.PARAMETER Source
    工具链下载源，可选 tuna（清华，默认）/ ustc（中科大）/ official（官方源）。
    默认走国内镜像：实测官方源在本地约 1.2 MB/s，而清华镜像首字节响应快得多。
    若在境外或镜像不可用，用 -Source official。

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
    [switch]$Install,
    [ValidateSet('tuna', 'ustc', 'official')]
    [string]$Source = 'tuna'
)

if (-not $Install) { $CheckOnly = $true }

$ErrorActionPreference = 'Continue'
$script:Problems = @()
$script:RustJustInstalled = $false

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

function Add-CargoBinToUserPath([string]$BinDir) {
    # rustup-init 正常安装时会写用户 PATH；走手动引导流程时必须自己补，否则 cargo 不可用。
    # 用注册表而不是 setx：setx 会在 PATH 超长时截断到 1024 字符，非常危险。
    try {
        $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
        if (-not $key) { return "无法打开用户环境变量注册表项，请手工把 $BinDir 加入 PATH" }
        $old = $key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
        $exists = $old -split ';' | Where-Object { $_.Trim().TrimEnd('\') -ieq $BinDir.TrimEnd('\') }
        if ($exists) {
            $key.Close()
            return '用户 PATH 中已存在，未改动'
        }
        $new = $old.TrimEnd(';') + ';' + $BinDir
        $key.SetValue('Path', $new, [Microsoft.Win32.RegistryValueKind]::ExpandString)
        $key.Close()
        return "已追加到用户 PATH：$BinDir （新开的终端生效）"
    }
    catch {
        return "写入用户 PATH 失败，请手工添加 $BinDir ：" + $_.Exception.Message
    }
}

function Invoke-RustupManualBootstrap {
    param([Parameter(Mandatory = $true)][string]$InitExe)

    # 已知缺陷：部分 Windows 环境下 rustup-init 的自安装步骤会失败——它先建出 0 字节的
    # rust-analyzer.exe，随后硬链接到该路径时报 os error 183（文件已存在），整个安装中断。
    # 实测该机器的硬链接能力完全正常，故改为：手工放置 rustup.exe + 自行建立全部代理链接，
    # 然后直接用 rustup 装工具链，绕开有缺陷的那一步。
    $cargoHome = Join-Path $env:USERPROFILE '.cargo'
    $binDir = Join-Path $cargoHome 'bin'

    if (Test-Path $cargoHome) {
        $bak = $cargoHome + '.bak-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
        try {
            Move-Item $cargoHome $bak -Force
            Write-Host ("  旧 .cargo 已挪到 {0}（未删除，可还原）" -f $bak) -ForegroundColor DarkGray
        }
        catch {
            Write-Host ("  挪走旧 .cargo 失败：{0}" -f $_.Exception.Message) -ForegroundColor Yellow
        }
    }
    New-Item -ItemType Directory -Path $binDir -Force | Out-Null

    $rustup = Join-Path $binDir 'rustup.exe'
    Copy-Item $InitExe $rustup -Force
    Write-Host ("  已放置 rustup.exe（{0} 字节）" -f (Get-Item $rustup).Length) -ForegroundColor DarkGray

    $proxies = @('cargo', 'cargo-clippy', 'cargo-fmt', 'clippy-driver', 'rls',
        'rust-analyzer', 'rust-gdb', 'rust-gdbgui', 'rust-lldb', 'rustc', 'rustdoc', 'rustfmt')
    $linked = 0
    foreach ($p in $proxies) {
        $dst = Join-Path $binDir "$p.exe"
        if (Test-Path $dst) { Remove-Item $dst -Force -ErrorAction SilentlyContinue }
        try {
            New-Item -ItemType HardLink -Path $dst -Target $rustup -ErrorAction Stop | Out-Null
            $linked++
        }
        catch {
            Write-Host ("  建立 {0} 代理链接失败：{1}" -f $p, $_.Exception.Message) -ForegroundColor DarkGray
        }
    }
    Write-Host ("  已建立 {0}/{1} 个代理链接" -f $linked, $proxies.Count) -ForegroundColor DarkGray

    Write-Host '  安装 stable 工具链（下载量较大，请耐心等待）...' -ForegroundColor Cyan
    & $rustup toolchain install stable --profile default
    if ($LASTEXITCODE -ne 0) {
        Write-Host ("  rustup toolchain install 退出码 {0}" -f $LASTEXITCODE) -ForegroundColor Yellow
        return $false
    }
    & $rustup default stable | Out-Null

    $msg = Add-CargoBinToUserPath $binDir
    Write-Host ("  {0}" -f $msg) -ForegroundColor DarkGray
    return $true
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
    $rustFix = '运行本脚本并加 -Install，或手动执行：winget install Rustlang.Rustup'
    Report 'Rust 工具链' $false '未找到 cargo / rustc，无法执行 tauri dev 或打包' $rustFix
}

if (-not $rustOk -and -not $CheckOnly) {
    # 下载源映射：rustup-init 的下载地址 与 rustup 拉取工具链用的环境变量
    $srcMap = @{
        'tuna'     = @{ Init = 'https://mirrors.tuna.tsinghua.edu.cn/rustup/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe'
                        Dist = 'https://mirrors.tuna.tsinghua.edu.cn/rustup'
                        Root = 'https://mirrors.tuna.tsinghua.edu.cn/rustup/rustup' }
        'ustc'     = @{ Init = 'https://mirrors.ustc.edu.cn/rust-static/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe'
                        Dist = 'https://mirrors.ustc.edu.cn/rust-static'
                        Root = 'https://mirrors.ustc.edu.cn/rust-static/rustup' }
        'official' = @{ Init = 'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe'
                        Dist = 'https://static.rust-lang.org'
                        Root = 'https://static.rust-lang.org/rustup' }
    }
    $src = $srcMap[$Source]

    Write-Host ''
    Write-Host ("  下载源：{0}" -f $Source) -ForegroundColor Cyan
    Write-Host ("  rustup-init: {0}" -f $src.Init) -ForegroundColor DarkGray
    Write-Host '  正在下载 rustup-init.exe ...' -ForegroundColor Cyan

    $tmp = Join-Path $env:TEMP 'rustup-init.exe'
    $downloaded = $false
    try {
        $ProgressPreference = 'SilentlyContinue'
        Invoke-WebRequest -Uri $src.Init -OutFile $tmp -UseBasicParsing
        $downloaded = $true
    }
    catch {
        Write-Host ("  从 {0} 下载失败：{1}" -f $Source, $_.Exception.Message) -ForegroundColor Yellow
    }

    # 镜像失败则自动回退官方源，避免因镜像不可用而中断
    if (-not $downloaded -and $Source -ne 'official') {
        Write-Host '  回退到官方源重试 ...' -ForegroundColor Yellow
        try {
            Invoke-WebRequest -Uri $srcMap['official'].Init -OutFile $tmp -UseBasicParsing
            $downloaded = $true
            $src = $srcMap['official']
            $Source = 'official'
            Write-Host '  已从官方源取得 rustup-init.exe' -ForegroundColor Green
        }
        catch {
            Write-Host ("  官方源也失败：{0}" -f $_.Exception.Message) -ForegroundColor Red
        }
    }

    if (-not $downloaded) {
        Write-Host '  无法获取 rustup-init.exe。可改用：winget install Rustlang.Rustup' -ForegroundColor Red
    }
    else {
        # 让 rustup 从同一镜像拉取工具链本身
        if ($Source -ne 'official') {
            $env:RUSTUP_DIST_SERVER = $src.Dist
            $env:RUSTUP_UPDATE_ROOT = $src.Root
            Write-Host ("  已设置 RUSTUP_DIST_SERVER = {0}" -f $env:RUSTUP_DIST_SERVER) -ForegroundColor DarkGray
        }

        Write-Host '  开始安装（用户级，无需管理员权限；会把 %USERPROFILE%\.cargo\bin 加入用户 PATH）...' -ForegroundColor Cyan
        # 不加 --no-modify-path：让 cargo 装完即可用，否则还要手工配 PATH
        & $tmp -y --default-toolchain stable --profile default
        $code = $LASTEXITCODE

        # 自安装失败则切手动引导流程（绕开 rustup-init 的硬链接缺陷）
        if ($code -ne 0) {
            Write-Host ''
            Write-Host '  rustup-init 自安装失败，切换到手动引导流程 ...' -ForegroundColor Yellow
            if (Invoke-RustupManualBootstrap -InitExe $tmp) {
                $code = 0
            }
        }
        else {
            # 正常路径也确保 PATH 就位（幂等，防止 rustup-init 未写入）
            $msg = Add-CargoBinToUserPath (Join-Path $env:USERPROFILE '.cargo\bin')
            Write-Host ("  {0}" -f $msg) -ForegroundColor DarkGray
        }

        if ($code -eq 0) {
            Write-Host ''
            Write-Host '  rustup 安装完成。' -ForegroundColor Green
            Write-Host '  注意：PATH 变更只对新开的终端生效，当前会话需重开或手工刷新。' -ForegroundColor Yellow
            $cargoBin = Join-Path $env:USERPROFILE '.cargo\bin'
            Write-Host ("  可直接验证：& '{0}\cargo.exe' --version" -f $cargoBin) -ForegroundColor DarkGray
            # 本次已解除该阻塞项，从待处理列表移除，避免汇总沿用安装前的旧结论
            if ($rustFix) {
                $script:Problems = @($script:Problems | Where-Object { $_ -ne $rustFix })
            }
            $script:RustJustInstalled = $true
        }
        else {
            Write-Host ("  rustup-init 退出码 {0}，安装可能未完成。" -f $code) -ForegroundColor Yellow
        }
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
if ($script:RustJustInstalled) {
    Write-Host '  Rust 工具链本次已安装。' -ForegroundColor Green
    Write-Host '  请【新开一个终端】后重新运行本脚本确认：PATH 变更只对新终端生效。' -ForegroundColor Yellow
}
if ($script:Problems.Count -eq 0) {
    Write-Host '  全部就绪。' -ForegroundColor Green
    Write-Host '  下一步：npm install && npm run tauri dev（详见 README）' -ForegroundColor DarkGray
    exit 0
}

Write-Host ("  仍有 {0} 项待处理：" -f $script:Problems.Count) -ForegroundColor Yellow
foreach ($p in $script:Problems) {
    Write-Host ("   - {0}" -f $p) -ForegroundColor Yellow
}
Write-Host ''
Write-Host '  处理完成后重新运行本脚本确认，并把实测输出记录到 README（验收清单第一项）。' -ForegroundColor DarkGray
exit 1
