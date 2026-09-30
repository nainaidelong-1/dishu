param([string]$Executable = (Join-Path $PSScriptRoot '..\mdreader.exe'))
$ErrorActionPreference = 'Stop'
if ([Threading.Thread]::CurrentThread.GetApartmentState() -ne 'STA') {
    throw '请使用 pwsh -STA -File scripts/verify-context-menus.ps1 运行。'
}
$Executable = (Resolve-Path -LiteralPath $Executable).Path
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class MdreaderContextNativeFocus {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint x, uint y, uint data, UIntPtr extra);
}
'@
$process = Get-Process mdreader -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $Executable } | Select-Object -First 1
if (-not $process) { throw '请先运行 verify-release.ps1，确保发布 EXE 已启动。' }

function Application-Windows {
    $condition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ProcessIdProperty, $process.Id)
    return @([Windows.Automation.AutomationElement]::RootElement.FindAll([Windows.Automation.TreeScope]::Children, $condition) |
        Where-Object { $_.Current.Name -eq 'mdreader' -and $_.Current.ControlType -eq [Windows.Automation.ControlType]::Window })
}
function Find-Control($Parent, [string]$Name, [Windows.Automation.ControlType]$Type = $null) {
    $condition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, $Name)
    if ($Type) {
        $typeCondition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty, $Type)
        $condition = [Windows.Automation.AndCondition]::new($condition, $typeCondition)
    }
    return $Parent.FindFirst([Windows.Automation.TreeScope]::Descendants, $condition)
}
function Wait-Control($Parent, [string]$Name, [Windows.Automation.ControlType]$Type = $null) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        $element = Find-Control $Parent $Name $Type
        if ($element) { return $element }
        Start-Sleep -Milliseconds 100
    } while ($timer.ElapsedMilliseconds -lt 15000)
    throw "未找到控件：$Name"
}
function Invoke-Control($Element) {
    if (-not $Element.Current.IsEnabled) { throw '验收操作不可用。' }
    $scrollPattern = $null
    if ($Element.Current.IsOffscreen -and $Element.TryGetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern, [ref]$scrollPattern)) {
        $scrollPattern.ScrollIntoView()
        Start-Sleep -Milliseconds 150
    }
    $bounds = $Element.Current.BoundingRectangle
    if ($bounds.Width -le 0 -or $bounds.Height -le 0 -or $Element.Current.IsOffscreen) { throw '验收操作不可见。' }
    if ([MdreaderContextNativeFocus]::GetForegroundWindow() -ne $script:taskMenuWindow) { throw '验收窗口已失去前台焦点，未点击。' }
    [MdreaderContextNativeFocus]::SetCursorPos([int]($bounds.Left + $bounds.Width / 2), [int]($bounds.Top + $bounds.Height / 2)) | Out-Null
    [MdreaderContextNativeFocus]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
    [MdreaderContextNativeFocus]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 250
}
function Invoke-CleanupControl($Element, [string]$ExpectedName) {
    if ($Element.Current.Name -cne $ExpectedName) { throw '验收清理控件名称不匹配。' }
    if (-not $Element.Current.IsEnabled) { throw '验收清理控件不可用。' }
    $pattern = $null
    if (-not $Element.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) {
        throw '验收清理控件不支持后台调用。'
    }
    $pattern.Invoke()
}
function Close-FixtureWindow($Window, [string]$FixtureName, [int]$SourceHandle) {
    if ($Window.Current.NativeWindowHandle -eq $SourceHandle) { throw '不能通过验收清理关闭源窗口。' }
    if (-not (Find-Control $Window $FixtureName ([Windows.Automation.ControlType]::TabItem))) { return }
    $condition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::TabItem)
    $tabs = $Window.FindAll([Windows.Automation.TreeScope]::Descendants, $condition)
    if ($tabs.Count -ne 1) {
        # A user may have opened another document during the check. Close only our fixture tab.
        $close = Find-Control $Window "关闭 $FixtureName"
        if (-not $close) { throw '混合子窗口找不到验收标签关闭按钮。' }
        Invoke-CleanupControl $close "关闭 $FixtureName"
        return
    }
    $pattern = $null
    if (-not $Window.TryGetCurrentPattern([Windows.Automation.WindowPattern]::Pattern, [ref]$pattern)) {
        throw '验收子窗口不支持正常关闭。'
    }
    $pattern.Close()
}
function Open-ContextMenu($Window, $Target, [string]$Name) {
    $script:taskPhase = "打开 $Name"
    $handle = [IntPtr]$Window.Current.NativeWindowHandle
    [MdreaderContextNativeFocus]::SetForegroundWindow($handle) | Out-Null
    $scrollPattern = $null
    if ($Target.TryGetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern, [ref]$scrollPattern)) { $scrollPattern.ScrollIntoView() }
    Start-Sleep -Milliseconds 150
    if ([MdreaderContextNativeFocus]::GetForegroundWindow() -ne $handle) {
        throw '验收窗口没有取得前台焦点，未发送鼠标输入。'
    }
    $bounds = $Target.Current.BoundingRectangle
    if ($bounds.Width -le 0 -or $bounds.Height -le 0 -or $Target.Current.IsOffscreen) { throw '验收目标不可见，未发送鼠标输入。' }
    $script:taskMenuWindow = $handle
    [MdreaderContextNativeFocus]::SetCursorPos([int]($bounds.Left + $bounds.Width / 2), [int]($bounds.Top + $bounds.Height / 2)) | Out-Null
    [MdreaderContextNativeFocus]::mouse_event(8, 0, 0, 0, [UIntPtr]::Zero)
    [MdreaderContextNativeFocus]::mouse_event(16, 0, 0, 0, [UIntPtr]::Zero)
    return Wait-Control $Window $Name
}
function Close-Menu {
    if ($script:taskMenuWindow -and [MdreaderContextNativeFocus]::GetForegroundWindow() -eq $script:taskMenuWindow) {
        [Windows.Forms.SendKeys]::SendWait('{ESC}')
    }
    Start-Sleep -Milliseconds 150
}
function Assert-Clipboard([string]$Expected) {
    Start-Sleep -Milliseconds 250
    if ([Windows.Forms.Clipboard]::GetText() -cne $Expected) { throw '原生菜单复制结果与预期不同。' }
}

$root = (Application-Windows | Where-Object { Find-Control $_ '快速打开' } | Select-Object -First 1)
if (-not $root) { throw '找不到 mdreader 正式窗口。' }
$fixtureFolderName = '__mdreader_context_check__'
$fixtureName = '__mdreader_context_check__.md'
$fixtureFolder = Join-Path $PSScriptRoot "..\output\playwright\context-menus\$fixtureFolderName"
New-Item -ItemType Directory -Path $fixtureFolder -Force | Out-Null
$fixtureFolder = (Resolve-Path -LiteralPath $fixtureFolder).Path
$fixturePath = Join-Path $fixtureFolder $fixtureName
[IO.File]::WriteAllText($fixturePath, "# 原生菜单检查`n`n只对这个验收文档进行操作。`n", [Text.UTF8Encoding]::new($false))
$removeName = "从程序中移除 $fixtureFolderName"
$workspaceWasPresent = $null -ne (Find-Control $root $removeName)
$child = $null
$fixtureOpened = $false
$taskPhase = '载入验收文档'

try {
    Start-Process -FilePath $Executable -ArgumentList ('"' + $fixturePath + '"') -WindowStyle Hidden
    $tab = Wait-Control $root $fixtureName ([Windows.Automation.ControlType]::TabItem)
    $fixtureOpened = $true
    $title = Wait-Control $root 'mdreader' ([Windows.Automation.ControlType]::Text)
    $menu = Open-ContextMenu $root $title '导航快捷菜单'
    Wait-Control $menu '添加文件夹' | Out-Null
    Wait-Control $menu '快速打开文件' | Out-Null
    Wait-Control $menu '外观与页面设置' | Out-Null
    Close-Menu
    $menu = Open-ContextMenu $root $tab '标签快捷菜单'
    Wait-Control $menu '移到新窗口' | Out-Null
    Invoke-Control (Wait-Control $menu '复制文件路径')
    Assert-Clipboard $fixturePath
    Wait-Control $root '文件路径已复制' | Out-Null

    $fileButton = Wait-Control $root $fixtureName ([Windows.Automation.ControlType]::Button)
    $menu = Open-ContextMenu $root $fileButton '文件快捷菜单'
    Wait-Control $menu '移到回收站…' | Out-Null
    Invoke-Control (Wait-Control $menu '复制相对路径')
    Assert-Clipboard $fixtureName

    $folderButton = Wait-Control $root "收起 $fixtureFolderName"
    $menu = Open-ContextMenu $root $folderButton '文件夹快捷菜单'
    Wait-Control $menu '从程序中移除此文件夹' | Out-Null
    if (Find-Control $menu '移到回收站…') { throw '工作区根菜单不应提供回收操作。' }
    Invoke-Control (Wait-Control $menu '复制文件夹路径')
    Assert-Clipboard $fixtureFolder

    $tab = Wait-Control $root $fixtureName ([Windows.Automation.ControlType]::TabItem)
    $panel = $tab
    $walker = [Windows.Automation.TreeWalker]::ControlViewWalker
    while ($panel -and $panel.Current.Name -notin @('主文档面板', '第二文档面板')) { $panel = $walker.GetParent($panel) }
    if (-not $panel) { throw '找不到验收文档面板。' }
    $viewSelector = Wait-Control $panel '视图模式'
    $viewSelector.SetFocus()
    Start-Sleep -Milliseconds 150
    [Windows.Forms.SendKeys]::SendWait('{END}')
    $viewValue = $viewSelector.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
    $viewTimer = [Diagnostics.Stopwatch]::StartNew()
    while ($viewValue.Current.Value -ne '预览' -and $viewTimer.ElapsedMilliseconds -lt 3000) { Start-Sleep -Milliseconds 100 }
    if ($viewValue.Current.Value -ne '预览') { throw '视图下拉未切换到预览。' }
    $menu = Open-ContextMenu $root (Wait-Control $panel '渲染预览') '预览快捷菜单'
    Wait-Control $menu '编辑此区块' | Out-Null
    Invoke-Control (Wait-Control $menu '切换到源码')
    $viewTimer.Restart()
    while ($viewValue.Current.Value -ne '源码' -and $viewTimer.ElapsedMilliseconds -lt 3000) { Start-Sleep -Milliseconds 100 }
    if ($viewValue.Current.Value -ne '源码') { throw '右键切换源码后视图下拉未同步。' }

    $beforeHandles = @(Application-Windows | ForEach-Object { $_.Current.NativeWindowHandle })
    $menu = Open-ContextMenu $root $tab '标签快捷菜单'
    Invoke-Control (Wait-Control $menu '移到新窗口')
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        foreach ($candidate in (Application-Windows | Where-Object { $_.Current.NativeWindowHandle -notin $beforeHandles })) {
            if (Find-Control $candidate $fixtureName ([Windows.Automation.ControlType]::TabItem)) { $child = $candidate; break }
        }
        if ($child) { break }
        Start-Sleep -Milliseconds 150
    } while ($timer.ElapsedMilliseconds -lt 20000)
    if (-not $child) { throw '菜单未创建分离窗口。' }
    $childTab = Wait-Control $child $fixtureName ([Windows.Automation.ControlType]::TabItem)
    $timer.Restart()
    while ((Find-Control $root $fixtureName ([Windows.Automation.ControlType]::TabItem)) -and $timer.ElapsedMilliseconds -lt 15000) { Start-Sleep -Milliseconds 100 }
    if (Find-Control $root $fixtureName ([Windows.Automation.ControlType]::TabItem)) { throw '传输成功后源窗口仍保留重复标签。' }
    $menu = Open-ContextMenu $child $childTab '标签快捷菜单'
    Invoke-Control (Wait-Control $menu '复制文件路径')
    Assert-Clipboard $fixturePath

    $nativeResult = [pscustomobject]@{
        Executable = $Executable
        Sha256 = (Get-FileHash -LiteralPath $Executable -Algorithm SHA256).Hash
        NativeMouseContextMenus = $true
        NavigationMenuPresent = $true
        TabAndTreePathsMatch = $true
        RootRemovalIsNotRecycling = $true
        PreviewViewSwitchWorks = $true
        NativeWindowDetachmentWorks = $true
        SourceDuplicateTabAbsent = $true
        FixturesOnly = $true
    }
} catch {
    throw "原生菜单验证失败（$taskPhase）：$($_.Exception.Message)"
} finally {
    Close-Menu
    # Only the saved fixture is closed. Other windows and documents remain intact.
    if ($child) { Close-FixtureWindow $child $fixtureName $root.Current.NativeWindowHandle; Start-Sleep -Milliseconds 250 }
    if ($fixtureOpened) {
        $close = Find-Control $root "关闭 $fixtureName"
        if ($close) { Invoke-CleanupControl $close "关闭 $fixtureName"; Start-Sleep -Milliseconds 250 }
        if (-not $workspaceWasPresent -and -not (Find-Control $root $fixtureName ([Windows.Automation.ControlType]::TabItem))) {
            $remove = Find-Control $root $removeName
            if ($remove) { Invoke-CleanupControl $remove $removeName }
        }
    }
}

# Only report success after the fixture windows/tabs/loading state have been closed.
$nativeResult | ConvertTo-Json
