# Runs the real app on a real but throwaway Windows machine. It changes settings, so it refuses to run anywhere else.
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Only for the throwaway test machine.' }
$root = Split-Path $PSScriptRoot; $script:Bad = 0
function Check([string]$Name, [bool]$Ok) { if ($Ok) { "ok    $Name" } else { "FAIL  $Name"; $script:Bad++ } }
"PowerShell $($PSVersionTable.PSVersion)"
$State = [hashtable]::Synchronized(@{ Log = [Collections.ArrayList]::Synchronized((New-Object Collections.ArrayList)); Pace = 0; Answer = ''; Undo = @() })
foreach ($l in 'Windows', 'Core', 'Diagnose', 'Events', 'Advisor', 'Bios') { . (Join-Path $root "lib\$l.ps1") }
function Show-Job { foreach ($s in $State.Steps) { "      [$($s.Status)] $($s.Title): $($s.Now) $($s.Note)" }; foreach ($l in @($State.Log.ToArray() | Where-Object { $_.Kind -eq 'bad' })) { "      LOG $($l.Text)" } }
function Snap {
    foreach ($p in 'HKCU\Software\Microsoft\GameBar', 'HKCU\Software\Microsoft\Windows\CurrentVersion\GameDVR', 'HKCU\Control Panel\Mouse', 'HKCU\Software\Microsoft\DirectX\UserGpuPreferences', $script:MemKey, 'HKLM\SYSTEM\CurrentControlSet\Control\GraphicsDrivers') { foreach ($n in @(Get-RegNames $p | Sort-Object)) { "$p|$n=$((Get-Reg $p $n).Value -join ',')" } }
    $pl = Get-PowerPlan; $pl; foreach ($s in $script:Savers) { "$($s[0])=$(Get-PowerValue $pl $s[0] $s[1])" }; @(Get-BcdTweaks | ForEach-Object { "$($_.Name)=$($_.Value)" })
}

$sw = [Diagnostics.Stopwatch]::StartNew()
Invoke-Job 'scan' ''; Show-Job
"      scan took $([int]$sw.Elapsed.TotalSeconds) s"
Check 'scan finishes' ($State.Phase -eq 'done')
Check 'no scan step failed' (@($State.Steps | Where-Object { $_.Status -eq 'failed' }).Count -eq 0)
Check 'nothing logged as a problem' (@($State.Log.ToArray() | Where-Object { $_.Kind -eq 'bad' }).Count -eq 0)
foreach ($s in $State.Specs) { "      $($s.Name): $($s.Value)" }
Check 'processor and memory read' ("$($State.Specs[0].Value)".Length -gt 5 -and $State.Facts.RamGB -gt 0)
"      $($State.Events.Headline)"; foreach ($c in $State.Events.Cards) { "      EVENT $($c.Title) x$($c.Count)" }; foreach ($u in $State.Events.Unknown) { "      UNKNOWN $($u.Title) x$($u.Count)" }
Check 'event log read' ($null -ne $State.Events)
foreach ($d in $State.Storage.Drives) { "      $($d.Name) $($d.FreeGB) of $($d.SizeGB) GB free" }
Check 'drives read' (@($State.Storage.Drives).Count -gt 0)
foreach ($f in $State.Findings) { "      FOUND $($f.Title)" }
$m = Get-MonitorRaw
"      monitor: cpu $($m.Cpu) disk $($m.Disk) net $($m.NetMbps) gpu $($m.Gpu) processes $(@($m.Procs).Count)"
Check 'monitor reads' ($m.RamTotalGB -gt 1 -and @($m.Procs).Count -gt 10)

# Create real problems, fix them, then undo. Windows Server has no restore points, so that one part is stood in for.
Set-Reg 'HKCU\Software\Microsoft\GameBar' 'AutoGameModeEnabled' 0 'DWord'
Set-Reg 'HKCU\Software\Microsoft\Windows\CurrentVersion\GameDVR' 'HistoricalCaptureEnabled' 1 'DWord'
Set-Reg 'HKCU\Control Panel\Mouse' 'MouseSpeed' '1' 'String'
Set-Reg $script:MemKey 'LargeSystemCache' 1 'DWord'
Set-Reg $script:MemKey 'PagingFiles' @() 'MultiString'
Set-Reg 'HKCU\Software\Microsoft\Windows\CurrentVersion\Run' 'Discord' 'x' 'String'
Set-Bcd 'disabledynamictick' 'yes'
$before = (Snap) -join "`n"
function New-RestorePoint { }
$realFixes = ${function:Get-Fixes}
function Get-Fixes { & $realFixes | Where-Object { $_.Id -notin 'drivers', 'repair' } }
function Request-Confirm { $true }
Invoke-Job 'deep' ''; Show-Job
Check 'deep dive finishes' ($State.Phase -eq 'done')
foreach ($id in 'gamemode', 'capture', 'startup', 'mouse', 'cache', 'pagefile', 'timers') { Check "fixed: $id" (@($State.Steps | Where-Object { $_.Id -eq $id })[0].Status -eq 'fixed') }
Check 'no fix failed' (@($State.Steps | Where-Object { $_.Status -eq 'failed' -and $_.Id -ne 'devices' }).Count -eq 0)
Invoke-Job 'undo' ''; Show-Job
$after = (Snap) -join "`n"
Check 'undo puts back every setting' ($after -eq $before -and $State.Undo.Count -eq 0)
if ($after -ne $before) { Compare-Object ($before -split "`n") ($after -split "`n") | ForEach-Object { "      $($_.SideIndicator) $($_.InputObject)" } }

# The app itself, opened the way a person opens it.
$app = Start-Process powershell.exe -PassThru -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $root 'RigMedic.ps1')`""
$url = ''
for ($i = 0; $i -lt 40 -and -not $url; $i++) { Start-Sleep 1; foreach ($p in @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'")) { if ("$($p.CommandLine)" -match '--app=(http://localhost:\d+)/#([0-9a-f]{64})') { $url = $Matches[1]; $tok = $Matches[2]; break } } }
Check 'app window opens' ([bool]$url)
if ($url) {
    $h = @{ 'X-Token' = $tok }
    Check 'page loads' ((Invoke-WebRequest "$url/" -UseBasicParsing).Content -match 'RigMedic')
    for ($i = 0; $i -lt 90; $i++) { $s = Invoke-RestMethod "$url/api/state" -Headers $h; if (-not $s.Busy -and $s.Monitor) { break }; Start-Sleep 1 }
    Check 'app reads the PC' (@($s.Specs).Count -gt 4 -and $null -ne $s.Events -and $null -ne $s.Storage)
    "      $($s.Monitor.Message)"; Check 'live monitor works' (@($s.Monitor.Gauges).Count -ge 5 -and @($s.Monitor.Apps).Count -gt 0)
    [void](Invoke-RestMethod "$url/api/start" -Method Post -Headers $h -Body '{"mode":"scan","fix":""}')
    for ($i = 0; $i -lt 90; $i++) { Start-Sleep 1; $s = Invoke-RestMethod "$url/api/state" -Headers $h; if (-not $s.Busy) { break } }
    Check 'check button works' ($s.Phase -eq 'done' -and @($s.Steps).Count -gt 10)
    [void](Invoke-RestMethod "$url/api/weekly" -Method Post -Headers $h -Body '{"on":true}'); $on = Test-Weekly
    [void](Invoke-RestMethod "$url/api/weekly" -Method Post -Headers $h -Body '{"on":false}'); Check 'weekly check turns on and off' ($on -and -not (Test-Weekly))
    [void](Invoke-RestMethod "$url/api/quit" -Method Post -Headers $h -Body '{}')
    Check 'app closes' ($app.WaitForExit(15000))
}
if ($script:Bad) { "$($script:Bad) failed"; exit 1 } else { 'All passed' }
