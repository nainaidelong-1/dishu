param([string]$Executable = (Join-Path $PSScriptRoot '..\mdreader.exe'))
$ErrorActionPreference = 'Stop'
if ([Threading.Thread]::CurrentThread.GetApartmentState() -ne 'STA') {
    throw '请使用 pwsh -STA -File scripts/verify-copy-feedback.ps1 运行剪贴板检查。'
}
$Executable = (Resolve-Path -LiteralPath $Executable).Path
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
$process = Get-Process mdreader -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $Executable } | Select-Object -First 1
if (-not $process) { throw '请先运行 verify-release.ps1，确保发布 EXE 的界面已启动。' }
# Tao/single-instance helper windows may be returned as Process.MainWindowHandle.
# Select the actual reader by a visible application control, just like menu checks.
$processCondition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ProcessIdProperty, $process.Id)
$quickCondition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, '快速打开')
$root = [Windows.Automation.AutomationElement]::RootElement.FindAll([Windows.Automation.TreeScope]::Children, $processCondition) |
    Where-Object { $_.Current.Name -eq 'mdreader' -and $_.FindFirst([Windows.Automation.TreeScope]::Descendants, $quickCondition) } |
    Select-Object -First 1
if (-not $root) { throw '未找到包含快速打开控件的实际 mdreader 窗口。' }

function Find-NamedControl($Parent, [string]$Name, [Windows.Automation.ControlType]$Type = $null) {
    $condition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, $Name)
    if ($Type) {
        $typeCondition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty, $Type)
        $condition = [Windows.Automation.AndCondition]::new($condition, $typeCondition)
    }
    return $Parent.FindFirst([Windows.Automation.TreeScope]::Descendants, $condition)
}
function Wait-NamedControl($Parent, [string]$Name, [int]$TimeoutMs = 10000, [Windows.Automation.ControlType]$Type = $null) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        $element = Find-NamedControl $Parent $Name $Type
        if ($element) { return $element }
        Start-Sleep -Milliseconds 100
    } while ($timer.ElapsedMilliseconds -lt $TimeoutMs)
    throw "未找到控件：$Name"
}
function Invoke-Control($Element) {
    $Element.SetFocus()
    # Let WebView2 observe focus before a clipboard activation is dispatched.
    Start-Sleep -Milliseconds 150
    $pattern = $null
    if ($Element.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) {
        $pattern.Invoke()
    } elseif ($Element.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern, [ref]$pattern)) {
        $pattern.Toggle()
    } elseif ($Element.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$pattern)) {
        $pattern.Expand()
    } else {
        throw "控件不支持点击或切换：$($Element.Current.Name)"
    }
}

$fixtureFolderName = '__mdreader_copy_check__'
$fixtureName = '__mdreader_copy_check__.md'
$fixtureFolder = Join-Path $PSScriptRoot "..\output\playwright\code-copy\$fixtureFolderName"
New-Item -ItemType Directory -Path $fixtureFolder -Force | Out-Null
$fixturePath = Join-Path (Resolve-Path -LiteralPath $fixtureFolder).Path $fixtureName
$expected = "mdreader-copy-check-20260930`n新能源与算力需求时空错配`n    ↓`nbits-watts 异质资源映射`n`n  保留缩进与空行`n"
$markdown = '# 原生复制检查' + "`n`n" + '```text' + "`n" + $expected + '```' + "`n"
[IO.File]::WriteAllText($fixturePath, $markdown.Replace("`n", "`r`n"), [Text.UTF8Encoding]::new($false))
$removeName = "从程序中移除 $fixtureFolderName"
$workspaceWasPresent = $null -ne (Find-NamedControl $root $removeName)
$fixtureTab = $null
$settings = $null
$fixtureClosed = $false

try {
    # The running instance receives this path before a second WebView is created.
    Start-Process -FilePath $Executable -ArgumentList ('"' + $fixturePath + '"') -WindowStyle Hidden
    $fixtureTab = Wait-NamedControl $root $fixtureName 10000 ([Windows.Automation.ControlType]::TabItem)
    $panel = $fixtureTab
    $walker = [Windows.Automation.TreeWalker]::ControlViewWalker
    while ($panel -and $panel.Current.Name -notin @('主文档面板', '第二文档面板')) {
        $panel = $walker.GetParent($panel)
    }
    if (-not $panel) { throw '找不到检查文档所属的面板。' }
    # WebView2 exposes adjacent React text nodes as separate accessible text.
    $eolLabel = Wait-NamedControl $root '换行：'
    $eolGroup = $walker.GetParent($eolLabel)
    $eolStatus = Wait-NamedControl $eolGroup 'CRLF'
    if ($eolStatus.Current.IsOffscreen) { throw '换行格式状态不可见。' }
    Wait-NamedControl $panel '文件编码' | Out-Null
    Wait-NamedControl $panel '已保存' | Out-Null
    foreach ($viewCheck in @(@{ Key = '{HOME}'; Value = '源码' }, @{ Key = '{DOWN}'; Value = '分屏' }, @{ Key = '{END}'; Value = '预览' })) {
        $viewSelector = Wait-NamedControl $panel '视图模式'
        $viewSelector.SetFocus()
        Start-Sleep -Milliseconds 150
        [Windows.Forms.SendKeys]::SendWait($viewCheck.Key)
        $viewValue = $viewSelector.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
        $viewTimer = [Diagnostics.Stopwatch]::StartNew()
        while ($viewValue.Current.Value -ne $viewCheck.Value -and $viewTimer.ElapsedMilliseconds -lt 3000) { Start-Sleep -Milliseconds 100 }
        if ($viewValue.Current.Value -ne $viewCheck.Value) { throw "视图下拉未切换到 $($viewCheck.Value)。" }
    }
    $preview = Wait-NamedControl $panel '渲染预览'
    $button = Wait-NamedControl $preview '复制代码'
    Invoke-Control $button
    try {
        Wait-NamedControl $preview '已复制' 1800 | Out-Null
    } catch {
        throw "没有收到复制成功反馈；按钮当前状态：$($button.Current.Name)；原因：$($button.Current.HelpText)。"
    }
    $copied = [Windows.Forms.Clipboard]::GetText().Replace("`r`n", "`n")
    if ($copied -cne $expected) { throw '剪贴板文本与检查代码不同。' }
    if (Find-NamedControl $preview '双击区块可编辑 Markdown 源码') { throw '预览仍存在常驻编辑提示。' }

    Invoke-Control (Wait-NamedControl $root '设置')
    $settings = Wait-NamedControl $root '外观与页面'
    while ($settings -and $settings.Current.Name -ne '设置') {
        $settings = $walker.GetParent($settings)
    }
    if (-not $settings) { throw '找不到页面设置对话框。' }
    Wait-NamedControl $settings '自适应' | Out-Null
    Wait-NamedControl $settings '自定义' | Out-Null
    if (Find-NamedControl $settings '铺满') { throw '页面设置仍存在铺满选项。' }
    Invoke-Control (Wait-NamedControl $settings '完成')
    $settings = $null

    $nativeResult = [pscustomobject]@{
        Executable = $Executable
        Sha256 = (Get-FileHash -LiteralPath $Executable -Algorithm SHA256).Hash
        NativeClipboardMatches = $true
        CrLfStatusVisible = $true
        EncodingAndSavedControlsPresent = $true
        ViewDropdownSelectedViaKeyboard = $true
        NativeViewsVerified = @('源码', '分屏', '预览')
        LocalCopiedConfirmation = $true
        PermanentPreviewTipAbsent = $true
        AdaptiveAndCustomWidthPresent = $true
        FullWidthOptionAbsent = $true
    }
} finally {
    if ($settings) {
        $done = Find-NamedControl $settings '完成'
        if ($done) { Invoke-Control $done }
    }
    # Close only the unmodified fixture tab; leave other documents untouched.
    if ($fixtureTab) {
        $nameCondition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::Button)
        $close = $root.FindAll([Windows.Automation.TreeScope]::Descendants, $nameCondition) | Where-Object { $_.Current.Name -ceq "关闭 $fixtureName" } | Select-Object -First 1
        if ($close) { Invoke-Control $close; $fixtureClosed = $true; Start-Sleep -Milliseconds 250 }
    }
    if ($fixtureClosed -and -not $workspaceWasPresent) {
        $remove = Find-NamedControl $root $removeName
        if ($remove) { Invoke-Control $remove }
    }
}

# Cleanup must finish before the result can be recorded as a successful check.
$nativeResult | ConvertTo-Json
