# Runs against the pretend PC: pwsh -File tests/logic.tests.ps1
$ErrorActionPreference = 'Stop'
$lib = Join-Path (Split-Path $PSScriptRoot) 'lib'
$script:Bad = 0
function Check([string]$Name, [bool]$Ok) { if ($Ok) { "ok    $Name" } else { "FAIL  $Name"; $script:Bad++ } }
function Reset {
    $global:State = [hashtable]::Synchronized(@{ Log = [Collections.ArrayList]::Synchronized((New-Object Collections.ArrayList)); Pace = 0; Demo = $null; Answer = '' })
    foreach ($l in 'Windows', 'Core', 'Bios', 'Demo') { . (Join-Path $lib "$l.ps1") }
    Remove-Item (Join-Path $script:DataDir '*') -Force -ErrorAction SilentlyContinue
}
function Snapshot { ($State.Demo.Reg.Keys | Sort-Object | ForEach-Object { "$_=$($State.Demo.Reg[$_].Value)" }) -join ';' }
function Status($Id) { @($State.Steps | Where-Object { $_.Id -eq $Id })[0].Status }

. Reset; function Request-Confirm { $true }
$before = Snapshot
Invoke-Job 'scan' ''
Check 'scan finds problems' ((Status 'refresh') -eq 'found')
Check 'scan changes nothing' ((Snapshot) -eq $before -and $State.Demo.Hz -eq 60 -and $State.Undo.Count -eq 0)

Invoke-Job 'deep' ''
Check 'deep dive finishes' ($State.Phase -eq 'done')
Check 'every step is fixed' (@($State.Steps | Where-Object { $_.Status -ne 'fixed' }).Count -eq 0)
Check 'monitor and power changed' ($State.Demo.Hz -eq 165 -and $State.Demo.Plan -like '8c5e*')
Check 'unknown startup app left alone' (-not (Get-Reg 'HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run' 'MyWorkVPN').Exists)
Invoke-Job 'deep' ''
Check 'second run has nothing left to fix but upkeep' (@($State.Steps | Where-Object { $_.Status -eq 'fixed' -and $_.Id -notin 'trim', 'drivers' }).Count -eq 0)
Invoke-Job 'undo' 'mouse'
Check 'single undo' ((Get-Reg 'HKCU\Control Panel\Mouse' 'MouseThreshold2').Value -eq '10' -and $State.Demo.Hz -eq 165)
Invoke-Job 'undo' ''
Check 'undo everything restores exactly' ((Snapshot) -eq $before -and $State.Demo.Hz -eq 60 -and $State.Demo.Plan -like '381b*' -and $State.Undo.Count -eq 0)

. Reset; function Request-Confirm { $true }
$State.Demo.FailRestore = $true; $before = Snapshot
Invoke-Job 'deep' ''
Check 'no protection means no changes' ($State.Phase -eq 'failed' -and (Snapshot) -eq $before -and $State.Demo.Hz -eq 60 -and $State.Demo.Temp -eq 2140)

. Reset; function Request-Confirm { $false }
Invoke-Job 'quick' ''
Check 'unconfirmed screen change goes back' ((Status 'refresh') -eq 'skipped' -and $State.Demo.Hz -eq 60)
Check 'quick leaves deep fixes out' (-not (Status 'mouse'))

. Reset; function Request-Confirm { $true }
$State.Demo.IgnoreSet = 'HwSchMode'
Invoke-Job 'deep' ''
Check 'a change Windows ignores is reported, others go on' ((Status 'hags') -eq 'failed' -and (Status 'mouse') -eq 'fixed')

$real = ${function:Get-RawFacts}
function With($Set) { $f = & $real; foreach ($k in $Set.Keys) { $f[$k] = $Set[$k] }; $script:Fake = $f; function script:Get-RawFacts { $script:Fake }; Get-Facts }
function Guide($Set) { Get-BiosGuide (With $Set) }
function Titles($G) { (@($G.Cards) + @($G.Overclock) | ForEach-Object { "$($_.Tag): $($_.Title)" }) -join ' / ' }
$g = Guide @{}
Check 'ASUS AM5: BIOS first, EXPO, Curve Optimizer' ((Titles $g) -match 'Update your BIOS before.*Turn on EXPO.*Turn on Resizable BAR.*Curve Optimizer' -and $g.Chipset -eq 'B650')
$intel = @{ BoardMaker = 'Micro-Star International Co., Ltd.'; Maker = 'Micro-Star International Co., Ltd.'; Board = 'MAG Z790 TOMAHAWK WIFI (MS-7D91)'; Cpu = '13th Gen Intel(R) Core(TM) i7-13700K'; Microcode = 0x129 }
Check 'Intel 13th gen: safety update, no overclock' ((Titles (Guide $intel)) -match 'safety BIOS update: needed.*Not advised')
$intel.Microcode = 0x12B; Check 'Intel 13th gen already patched' ((Titles (Guide $intel)) -match 'has the safety fix')
$intel.Cpu = 'Intel(R) Core(TM) i7-12700K'; Check 'Intel 12th gen K on Z board can overclock' ((Titles (Guide $intel)) -match 'Raise the processor speed')
$intel.Board = 'PRO B760M-A'; Check 'K chip on B board cannot' ((Titles (Guide $intel)) -match 'Not supported')
Check '5800X3D is left alone' ((Titles (Guide @{ Cpu = 'AMD Ryzen 7 5800X3D 8-Core Processor'; Board = 'B550-A PRO' })) -match 'Skip: Processor')
Check 'laptop is left alone' ((Titles (Guide @{ Laptop = $true; Maker = 'LENOVO'; Model = 'Legion 5' })) -notmatch 'Curve|Tune your|Turn on')
Check 'Dell key' ((Guide @{ Maker = 'Dell Inc.'; Model = 'XPS 8950' }).Key -eq 'F2')
$script:Mode = 'deep'
Check 'X3D stays on Balanced' ((Get-WantedPlan (With @{ Cpu = 'AMD Ryzen 9 7950X3D 16-Core Processor' }) $script:Balanced) -eq $script:Balanced)
Check 'laptop power saver goes to Balanced' ((Get-WantedPlan (With @{ Laptop = $true }) $script:Saver) -eq $script:Balanced)
foreach ($p in @('F4-3600C16-8GVKC', 3600), @('CMK16GX4M2B3200C16', 3200), @('CMH32GX5M2B6000C30', 6000), @('KF436C16RB1K2/16', 3600), @('BL2K8G32C16U4B', 3200), @('M378A1K43', 2133)) { Check "memory part $($p[0])" ((Get-RatedSpeed @{ Part = $p[0]; Speed = 2133 }) -eq $p[1]) }
Check 'unplugged graphics card spotted' ((@(Get-Findings (With @{ Gpus = @(@{ Name = 'NVIDIA GeForce RTX 4070'; Vendor = 'NVIDIA'; DriverDate = ''; Active = $false }, @{ Name = 'AMD Radeon(TM) Graphics'; Vendor = 'AMD'; DriverDate = ''; Active = $true }) })) | ForEach-Object { $_.Title }) -match 'wrong port').Count
if ($script:Bad) { "$($script:Bad) failed"; exit 1 } else { 'All passed' }
