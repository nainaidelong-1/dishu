param([string]$Executable = (Join-Path $PSScriptRoot '..\mdreader.exe'))
$ErrorActionPreference = 'Stop'
$Executable = (Resolve-Path -LiteralPath $Executable).Path
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
if (Get-Process mdreader -ErrorAction SilentlyContinue) {
    throw '请先正常关闭 mdreader，再执行独立启动检查，以免影响现有文档。'
}
$started = [Diagnostics.Stopwatch]::StartNew()
# Explorer launches outside the command sandbox, as required by WebView2.
Start-Process explorer.exe -ArgumentList ('"' + $Executable + '"') -WindowStyle Hidden
$process = $null
$control = $null
while ($started.Elapsed.TotalSeconds -lt 20) {
    $process = Get-Process mdreader -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
    if ($process) {
        $root = [Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
        $condition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, '快速打开')
        $control = $root.FindFirst([Windows.Automation.TreeScope]::Descendants, $condition)
        if ($control) { break }
    }
    Start-Sleep -Milliseconds 100
}
if (-not $control) { throw '20 秒内没有找到应用的快速打开控件，启动验收失败。' }
$interactiveMs = $started.ElapsedMilliseconds
Start-Sleep -Seconds 10
$process.Refresh()
if ($process.HasExited -or -not $process.Responding) { throw '窗口出现后退出或失去响应。' }
# Repeated launch must forward and keep exactly one application process.
Start-Process explorer.exe -ArgumentList ('"' + $Executable + '"') -WindowStyle Hidden
Start-Sleep -Seconds 3
$instances = @(Get-Process mdreader -ErrorAction SilentlyContinue)
if ($instances.Count -ne 1) { throw "重复启动后发现 $($instances.Count) 个进程。" }
[pscustomobject]@{
    Executable = $Executable
    Sha256 = (Get-FileHash -LiteralPath $Executable -Algorithm SHA256).Hash
    SizeMiB = [Math]::Round((Get-Item -LiteralPath $Executable).Length / 1MB, 2)
    LaunchToAccessibleControlMs = $interactiveMs
    ProcessId = $process.Id
    MainProcessWorkingSetMiB = [Math]::Round($process.WorkingSet64 / 1MB, 2)
    ResponsiveAfter10Seconds = $process.Responding
    InstancesAfterRepeatedLaunch = $instances.Count
} | ConvertTo-Json
