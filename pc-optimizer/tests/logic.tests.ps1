# Runs against the pretend PC: pwsh -File tests/logic.tests.ps1
$ErrorActionPreference = 'Stop'
$lib = Join-Path (Split-Path $PSScriptRoot) 'lib'
$script:Bad = 0; $script:TmpRoot = [IO.Path]::GetTempPath()
function Check([string]$Name, [bool]$Ok) { if ($Ok) { "ok    $Name" } else { "FAIL  $Name"; $script:Bad++ } }
function Reset {
    $global:State = [hashtable]::Synchronized(@{ Log = [Collections.ArrayList]::Synchronized((New-Object Collections.ArrayList)); Pace = 0; Demo = $null; Answer = '' })
    foreach ($l in 'Windows', 'Core', 'Diagnose', 'Events', 'Advisor', 'Bios', 'Demo') { . (Join-Path $lib "$l.ps1") }
    Remove-Item (Join-Path $script:DataDir '*') -Force -ErrorAction SilentlyContinue
}
function Snapshot {
    $a = foreach ($n in 'Usb', 'Bcd', 'Net', 'Ini') { $t = $State.Demo[$n]; foreach ($k in ($t.Keys | Sort-Object)) { "$k=$($t[$k])" } }
    $b = foreach ($k in ($State.Demo.Reg.Keys | Sort-Object)) { "$k=$($State.Demo.Reg[$k].Value)" }
    (@($a) + @($b)) -join ';'
}
function Status($Id) { @($State.Steps | Where-Object { $_.Id -eq $Id })[0].Status }

. Reset; function Request-Confirm { $true }
$before = Snapshot
Invoke-Job 'scan' ''
Check 'scan finds problems' ((Status 'refresh') -eq 'found')
Check 'scan changes nothing' ((Snapshot) -eq $before -and $State.Demo.Hz -eq 60 -and $State.Undo.Count -eq 0)

Invoke-Job 'deep' ''
Check 'deep dive finishes' ($State.Phase -eq 'done')
Check 'every step is fixed, except those not needed' ((@($State.Steps | Where-Object { $_.Status -notin 'fixed', 'done' } | ForEach-Object { $_.Id }) -join ',') -eq 'timers,cache')
Check 'BitLocker PCs keep their boot settings' ($State.Demo.Bcd.useplatformclock -eq 'Yes')
Check 'OBS switched to the graphics card' ($State.Demo.Ini['SimpleOutput|StreamEncoder'] -eq 'nvenc' -and $State.Demo.Ini['Output|DynamicBitrate'] -eq 'true')
Check 'monitor and power changed' ($State.Demo.Hz -eq 165 -and $State.Demo.Plan -like '8c5e*')
Check 'unknown startup app left alone' (-not (Get-Reg 'HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run' 'MyWorkVPN').Exists)
Invoke-Job 'deep' ''
Check 'second run has nothing left to fix but upkeep' (@($State.Steps | Where-Object { $_.Status -eq 'fixed' -and $_.Id -notin 'trim', 'drivers', 'repair' }).Count -eq 0)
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
Check 'unplugged graphics card spotted' ((@(Get-Checks (With @{ Gpus = @(@{ Name = 'NVIDIA GeForce RTX 4070'; Vendor = 'NVIDIA'; DriverDate = ''; Active = $false }, @{ Name = 'AMD Radeon(TM) Graphics'; Vendor = 'AMD'; DriverDate = ''; Active = $true }) })) | ForEach-Object { $_.Title }) -match 'wrong port').Count

$ok = @{ BlueScreens = 0; BlueCode = ''; PowerLoss = 0; Hardware = 0; GpuResets = 0; DiskErrors = 0; Throttled = 0; CrashApp = ''; CrashCount = 0; Antivirus = @('A'); MemoryIntegrity = $false; Nics = @(@{ Name = 'x'; Wifi = $false; Mbps = 2500 }); Helpers = @(); PcieNow = 16; PcieMax = 16; UpDays = 1; Broken = @(); Obs = $null }
function Found($Set) { $script:FakeDiag = $ok.Clone(); foreach ($k in $Set.Keys) { $script:FakeDiag[$k] = $Set[$k] }; function script:Get-RawDiag { $script:FakeDiag }; (@(Get-Checks (With @{ Ram = @(@{ GB = 16; Speed = 3200; Running = 3200; Part = 'x'; Type = 26 }, @{ GB = 16; Speed = 3200; Running = 3200; Part = 'x'; Type = 26 }); Gpus = @() })) | Where-Object { $_.Level -ne 'good' } | ForEach-Object { $_.Title }) -join ' / ' }
Check 'healthy PC raises nothing' ((Found @{}) -eq '')
Check 'blue screens are not also counted as power cuts' ((Found @{ BlueScreens = 4; BlueCode = '0x0000001a'; PowerLoss = 4 }) -eq 'Your PC had 4 blue screen(s) this month')
Check 'hardware errors' ((Found @{ Hardware = 2 }) -match 'hardware error')
Check 'two antivirus programs' ((Found @{ Antivirus = @('A', 'B') }) -match '2 antivirus')
Check 'Wi-Fi only' ((Found @{ Nics = @(@{ Name = 'w'; Wifi = $true; Mbps = 400 }) }) -eq 'You are on Wi-Fi')
$script:Cur = @{ Id = 'timers'; Title = 't' }; $script:RunId = 'r'; $tf = @(Get-Fixes | Where-Object { $_.Id -eq 'timers' })[0]; $before = Snapshot
& $tf.Apply @{ BitLocker = $false }; $gone = @(Get-BcdTweaks).Count -eq 0; [void](Undo-Entries { $_.Fix -eq 'timers' })
Check 'timer tweak removed, then undone' ($gone -and (Snapshot) -eq $before)

$fx = With @{}; $r = Get-EventReport $fx; $c = @{}; foreach ($x in $r.Cards) { $c[$x.Title] = $x }
$gt = 'Graphics card: NVIDIA GeForce RTX 4070'
Check 'events: graphics records grouped and ranked first' ($r.Cards[0].Level -eq 'bad' -and $c[$gt].Count -eq 24 -and $c[$gt].Driver -match '2023-07-14')
Check 'events: corrected errors name the device and its old driver' ($c['Intel(R) Ethernet Controller I225-V'].Driver -match '2021-08-02' -and $c['Intel(R) Ethernet Controller I225-V'].Level -ne 'bad')
Check 'events: noise counted, unknown kept' ($r.Noise -eq 88 -and @($r.Unknown).Count -eq 1)
function Means($P, $I, $D) { (Get-EventMeaning @{ Provider = $P; Id = $I; Detail = $D }).Part }
Check 'events: blue screen codes' ((Means 'Microsoft-Windows-WER-SystemErrorReporting' 1001 '0x00000124') -eq 'Processor or motherboard' -and (Means 'Microsoft-Windows-WER-SystemErrorReporting' 1001 '0x0000001a') -eq 'Memory')
Check 'events: reboot after a blue screen is not a second problem' ((Means 'Microsoft-Windows-Kernel-Power' 41 'bugcheck') -eq '')
Check 'events: bad drive' ((Means 'disk' 7 'X') -eq 'Drive' -and (Means 'stornvme' 129 '') -eq 'Drive')
$st = Get-StorageReport $fx; $gm = @{}; foreach ($x in $st.Games) { $gm[$x.Name] = $x.Action }
Check 'games: placement advice' ($gm['Cyberpunk 2077'] -eq 'Move to an SSD' -and $gm['Red Dead Redemption 2'] -eq 'Could be uninstalled' -and $gm['Counter-Strike 2'] -eq 'Fine where it is' -and $gm['Terraria'] -eq 'Fine where it is')
Check 'drive at 12% free is a warning' (@($st.Drives)[0].Level -eq 'warn')
$pl = $null; for ($i = 0; $i -lt 200; $i++) { $pl = Add-PlaySample $pl 'G' @{ RamTotalGB = 32; RamFreeGB = 16; Gpu = 98; Cpu = 40; GpuTemp = 70 } 2 }
Check 'upgrades: free first, then measured graphics limit' ((@(Get-Upgrades $fx $st $pl) | ForEach-Object { $_.Title }) -join '/' -match '^Turn on your memory.*Graphics card')
Check 'upgrades: no guess before measuring' ((@(Get-Upgrades $fx $st $null) | ForEach-Object { $_.Cost }) -contains 'Find out first')
Check 'background app advice' ((Get-AppInfo 'chrome') -match 'Browser' -and (Get-AppInfo 'MsMpEng') -match 'Leave it on' -and -not (Get-AppInfo 'whatever'))

. (Join-Path $lib 'Windows.ps1')
$ini = Join-Path $script:TmpRoot 'pco-test.ini'
[IO.File]::WriteAllText($ini, "[Output]`r`nMode=Simple`r`n`r`n[SimpleOutput]`r`nVBitrate=6000`r`n", (New-Object Text.UTF8Encoding($true))); $orig = [Convert]::ToBase64String([IO.File]::ReadAllBytes($ini))
Set-Ini $ini 'Output' 'DynamicBitrate' 'true'; $v = Get-Ini $ini 'Output' 'DynamicBitrate'; Set-Ini $ini 'Output' 'DynamicBitrate' $null
Check 'real OBS file edit and exact undo' ($v -eq 'true' -and [Convert]::ToBase64String([IO.File]::ReadAllBytes($ini)) -eq $orig)
Remove-Item $ini
function Invoke-Quiet { $script:Text }
$script:Text = "  Minimum: 0x00000000", "  Maximum: 0x00000002", "    AC: 0x00000001", "    DC: 0x00000002"; Check 'power setting read' ((Get-PowerValue 'a' 'b' 'c') -eq 1)
$script:Text = 'identifier              {current}', 'useplatformclock        Yes', 'disabledynamictick      No'; Check 'timer tweaks read' ((@(Get-BcdTweaks) | ForEach-Object { $_.Name }) -eq 'useplatformclock')
if ($script:Bad) { "$($script:Bad) failed"; exit 1 } else { 'All passed' }
