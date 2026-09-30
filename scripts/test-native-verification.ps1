$ErrorActionPreference = 'Stop'
# Load only UIA types. No application/window, clipboard, focus, or mouse operations.
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$script:checksPassed = 0
$script:parsedScripts = @{}

function Assert-True([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}
function Assert-Throws([scriptblock]$Operation, [string]$Message) {
    $threw = $false
    try { & $Operation } catch { $threw = $true }
    Assert-True $threw $Message
}
function Check([string]$Name, [scriptblock]$Operation) {
    try { & $Operation; $script:checksPassed++ }
    catch { throw "后台脚本测试失败 [$Name]：$($_.Exception.Message)" }
}

foreach ($name in @('verify-release.ps1', 'verify-copy-feedback.ps1', 'verify-context-menus.ps1')) {
    $tokens = $null
    $parseErrors = $null
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot $name), [ref]$tokens, [ref]$parseErrors)
    Check "parse $name" { Assert-True ($parseErrors.Count -eq 0) 'PowerShell 语法错误。' }
    $script:parsedScripts[$name] = $ast
}
$menuAst = $script:parsedScripts['verify-context-menus.ps1']
$helpers = $menuAst.FindAll({ param($node)
    $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -in @('Invoke-CleanupControl', 'Close-FixtureWindow')
}, $true)
Assert-True ($helpers.Count -eq 2) '缺少清理函数。'
foreach ($helper in $helpers) { . ([scriptblock]::Create($helper.Extent.Text)) }

function New-FakeControl([string]$Name, [bool]$Enabled = $true, [bool]$SupportsInvoke = $true) {
    $pattern = [pscustomobject]@{ Calls = 0 }
    $pattern | Add-Member ScriptMethod Invoke { $this.Calls++ }
    $element = [pscustomobject]@{
        Current = [pscustomobject]@{ Name = $Name; IsEnabled = $Enabled; IsOffscreen = $true }
        SupportsInvoke = $SupportsInvoke
        InvokeTarget = $pattern
    }
    $element | Add-Member ScriptMethod TryGetCurrentPattern {
        param($patternId, [ref]$target)
        $target.Value = $this.InvokeTarget
        return $this.SupportsInvoke
    }
    return $element
}
function New-FakeWindow([int]$Handle = 2, [int]$TabCount = 1, [bool]$HasFixture = $true, [bool]$SupportsClose = $true) {
    $pattern = [pscustomobject]@{ Calls = 0 }
    $pattern | Add-Member ScriptMethod Close { $this.Calls++ }
    $window = [pscustomobject]@{
        Current = [pscustomobject]@{ NativeWindowHandle = $Handle }
        TabCount = $TabCount
        FixtureTab = $(if ($HasFixture) { [pscustomobject]@{ Name = 'fixture.md' } } else { $null })
        CloseControl = New-FakeControl '关闭 fixture.md'
        SupportsClose = $SupportsClose
        WindowTarget = $pattern
    }
    $window | Add-Member ScriptMethod FindAll { param($scope, $condition) return [pscustomobject]@{ Count = $this.TabCount } }
    $window | Add-Member ScriptMethod TryGetCurrentPattern {
        param($patternId, [ref]$target)
        $target.Value = $this.WindowTarget
        return $this.SupportsClose
    }
    return $window
}
# The extracted helpers use this mock instead of searching the real desktop.
function Find-Control($Parent, [string]$Name, $Type = $null) {
    if ($Name -ceq 'fixture.md') { return $Parent.FixtureTab }
    if ($Name -ceq '关闭 fixture.md') { return $Parent.CloseControl }
    return $null
}

Check 'offscreen cleanup requires no scroll or foreground' {
    $element = New-FakeControl '关闭 fixture.md'
    Invoke-CleanupControl $element '关闭 fixture.md'
    Assert-True ($element.InvokeTarget.Calls -eq 1) '不可见按钮未通过 InvokePattern 清理。'
}
Check 'disabled cleanup rejected' {
    $element = New-FakeControl '关闭 fixture.md' $false
    Assert-Throws { Invoke-CleanupControl $element '关闭 fixture.md' } '不应调用禁用按钮。'
    Assert-True ($element.InvokeTarget.Calls -eq 0) '禁用按钮被调用。'
}
Check 'missing InvokePattern rejected without input fallback' {
    $element = New-FakeControl '关闭 fixture.md' $true $false
    Assert-Throws { Invoke-CleanupControl $element '关闭 fixture.md' } '不应对不支持 Invoke 的按钮发输入。'
    Assert-True ($element.InvokeTarget.Calls -eq 0) '不支持的按钮被调用。'
}
Check 'exact cleanup name enforced' {
    $element = New-FakeControl '关闭 user-fixture.md'
    Assert-Throws { Invoke-CleanupControl $element '关闭 fixture.md' } '不应关闭相似名称的用户文件。'
    Assert-True ($element.InvokeTarget.Calls -eq 0) '错误名称被调用。'
}
Check 'source window protected' {
    $window = New-FakeWindow 1
    Assert-Throws { Close-FixtureWindow $window 'fixture.md' 1 } '不应关闭源窗口。'
    Assert-True ($window.WindowTarget.Calls -eq 0) '源窗口被关闭。'
}
Check 'unconfirmed child protected' {
    $window = New-FakeWindow 2 1 $false
    Close-FixtureWindow $window 'fixture.md' 1
    Assert-True ($window.WindowTarget.Calls -eq 0 -and $window.CloseControl.InvokeTarget.Calls -eq 0) '非测试窗口被修改。'
}
Check 'fixture-only child closes normally' {
    $window = New-FakeWindow
    Close-FixtureWindow $window 'fixture.md' 1
    Assert-True ($window.WindowTarget.Calls -eq 1 -and $window.CloseControl.InvokeTarget.Calls -eq 0) '测试子窗口未正常关闭。'
}
Check 'mixed child preserves user tabs and window' {
    $window = New-FakeWindow 2 2
    Close-FixtureWindow $window 'fixture.md' 1
    Assert-True ($window.WindowTarget.Calls -eq 0 -and $window.CloseControl.InvokeTarget.Calls -eq 1) '混合窗口没有仅关闭测试标签。'
}
Check 'missing fixture close button cannot report cleanup success' {
    $window = New-FakeWindow 2 2
    $window.CloseControl = $null
    Assert-Throws { Close-FixtureWindow $window 'fixture.md' 1 } '缺少测试标签关闭按钮时应失败。'
    Assert-True ($window.WindowTarget.Calls -eq 0) '缺少按钮时关闭了用户窗口。'
}
Check 'missing WindowPattern rejected' {
    $window = New-FakeWindow 2 1 $true $false
    Assert-Throws { Close-FixtureWindow $window 'fixture.md' 1 } '缺少窗口模式时应失败。'
    Assert-True ($window.WindowTarget.Calls -eq 0) '不支持的窗口被关闭。'
}
foreach ($verificationScriptName in @('verify-copy-feedback.ps1', 'verify-context-menus.ps1')) {
    Check "success output follows cleanup: $verificationScriptName" {
        $ast = $script:parsedScripts[$verificationScriptName]
        $tries = $ast.FindAll({ param($node) $node -is [Management.Automation.Language.TryStatementAst] -and $null -ne $node.Finally }, $true)
        $json = $ast.FindAll({ param($node) $node -is [Management.Automation.Language.CommandAst] -and $node.GetCommandName() -eq 'ConvertTo-Json' }, $true)
        Assert-True ($json.Count -eq 1 -and $tries.Count -eq 1 -and $json[0].Extent.StartOffset -gt $tries[0].Finally.Extent.EndOffset) '清理未完成就输出成功。'
    }
}
Check 'new child assignment requires fixture confirmation' {
    $assignment = $menuAst.FindAll({ param($node)
        $node -is [Management.Automation.Language.AssignmentStatementAst] -and $node.Left.Extent.Text -eq '$child' -and $node.Right.Extent.Text -eq '$candidate'
    }, $true)
    Assert-True ($assignment.Count -eq 1) '缺少唯一候选窗口接管点。'
    $parent = $assignment[0].Parent
    while ($parent -and $parent -isnot [Management.Automation.Language.IfStatementAst]) { $parent = $parent.Parent }
    Assert-True ($null -ne $parent -and $parent.Clauses[0].Item1.Extent.Text -match 'Find-Control \$candidate \$fixtureName.*TabItem') '未确认测试标签就接管新窗口。'
}
Check 'cleanup helpers cannot send desktop input' {
    foreach ($helper in $helpers) {
        Assert-True ($helper.Extent.Text -notmatch 'SetForegroundWindow|SetFocus|SetCursorPos|SendKeys|mouse_event|ScrollIntoView|Start-Process|Invoke-Control\s') '清理仍依赖前台输入。'
    }
}

[pscustomobject]@{ ChecksPassed = $script:checksPassed; DesktopInputSent = $false; ApplicationLaunched = $false; Scope = 'PowerShell syntax and extracted cleanup helpers with mocked UIA elements' } | ConvertTo-Json
