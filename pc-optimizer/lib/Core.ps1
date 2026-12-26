# Scan, fixes, undo and the job runner. Uses only the functions in Windows.ps1 (or Demo.ps1).

$script:Balanced = '381b4222-f694-41f0-9685-ff5bb260df2e'
$script:HighPerf = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'
$script:Saver = 'a1841308-3541-4fab-bc81-f71556f20b4a'
$script:PlanNames = @{ $script:Balanced = 'Balanced'; $script:HighPerf = 'High performance'; $script:Saver = 'Power saver' }

function Say([string]$Text, [string]$Kind = 'info') { [void]$State.Log.Add(@{ Time = (Get-Date).ToString('HH:mm:ss'); Text = $Text; Kind = $Kind }) }
function Wait-Pace { if ($State.Pace) { Start-Sleep -Milliseconds $State.Pace } }

# ---------- Saved originals ----------
function Get-Journal {
    $f = Join-Path $script:DataDir 'originals.json'
    if (-not (Test-Path -LiteralPath $f)) { return }
    $j = [IO.File]::ReadAllText($f) | ConvertFrom-Json
    foreach ($e in $j.Entries) { $e }
}
function Save-Journal($Entries) {
    $f = Join-Path $script:DataDir 'originals.json'
    $json = ConvertTo-Json -InputObject @{ Entries = @($Entries) } -Depth 6
    [IO.File]::WriteAllText("$f.new", $json)
    if (Test-Path -LiteralPath $f) { [IO.File]::Replace("$f.new", $f, "$f.bak") } else { [IO.File]::Move("$f.new", $f) }
}
function Add-Original([hashtable]$Entry) {
    # Written to disk before the change is made, so a crash can never lose an original.
    $Entry.Id = [guid]::NewGuid().ToString('N'); $Entry.Fix = $script:Cur.Id; $Entry.Title = $script:Cur.Title; $Entry.Run = $script:RunId
    $Entry.When = (Get-Date).ToString('yyyy-MM-dd HH:mm')
    Save-Journal (@(Get-Journal) + [pscustomobject]$Entry)
}
function Edit-Reg([string]$Path, [string]$Name, $Value, [string]$Kind) {
    $o = Get-Reg $Path $Name
    $v = $o.Value; if ($v -is [byte[]]) { $v = $v -join ',' }
    Add-Original @{ Type = 'reg'; Path = $Path; Name = $Name; Existed = $o.Exists; Value = $v; Kind = $o.Kind }
    Set-Reg $Path $Name $Value $Kind
}
function Undo-Entries([scriptblock]$Where) {
    $all = @(Get-Journal); $pick = @($all | Where-Object $Where); $left = $all; $bad = 0
    for ($i = $pick.Count - 1; $i -ge 0; $i--) {
        $e = $pick[$i]
        try {
            if ($e.Type -eq 'reg') {
                if ($e.Existed) { Set-Reg $e.Path $e.Name $e.Value $e.Kind } else { Remove-Reg $e.Path $e.Name }
                if ($e.Path -eq 'HKCU\Control Panel\Mouse') { Update-Mouse }
            } elseif ($e.Type -eq 'power') { Set-PowerPlan $e.Value }
            elseif ($e.Type -eq 'screen') { Set-ScreenHz $e.Name ([int]$e.Value) }
            $left = @($left | Where-Object { $_.Id -ne $e.Id })
            Save-Journal $left
        } catch { $bad++; Say "Could not put back '$($e.Title)': $($_.Exception.Message)" 'bad' }
    }
    $bad
}

# ---------- Facts ----------
function Test-Discrete($G) { ($G.Vendor -eq 'NVIDIA') -or ($G.Name -match '\bRX\s?\d|Radeon (Pro|VII)|Vega (56|64)|Arc.*\b[AB]\d{3}\b') }
function Get-RatedSpeed($Stick) {
    # Many kits report their slow default speed. The part number tells the truth.
    if ($Stick.Part -match '^F[45]-(\d{4})' -or $Stick.Part -match '^CM\w+X[45]M\d\w(\d{4})' -or $Stick.Part -match '^BL\d+K?\d*G(\d{2})C') {
        $n = [int]$Matches[1]; if ($n -lt 100) { $n = $n * 100 }
        return [math]::Max($n, $Stick.Speed)
    }
    if ($Stick.Part -match '^KF([45])(\d{2})') { return [math]::Max([int]$Matches[2] * 100, $Stick.Speed) }
    $Stick.Speed
}
function Get-Facts {
    $f = Get-RawFacts
    $f.Dgpu = @($f.Gpus | Where-Object { Test-Discrete $_ })[0]
    $f.RamGB = [int](($f.Ram | ForEach-Object { $_.GB } | Measure-Object -Sum).Sum)
    $f.RamRunning = 0; $f.RamRated = 0; $f.RamType = ''
    if (@($f.Ram).Count) {
        $f.RamRunning = [int](($f.Ram | ForEach-Object { $_.Running } | Measure-Object -Minimum).Minimum)
        $f.RamRated = [int](($f.Ram | ForEach-Object { Get-RatedSpeed $_ } | Measure-Object -Minimum).Minimum)
        $f.RamType = [string]@{ 24 = 'DDR3'; 26 = 'DDR4'; 34 = 'DDR5'; 35 = 'LPDDR5'; 30 = 'LPDDR4' }[[int]@($f.Ram)[0].Type]
    }
    $f.RamSlow = (-not $f.Laptop) -and $f.RamRunning -gt 0 -and ($f.RamRated - $f.RamRunning) -ge 100
    $f
}
function Get-Specs($F) {
    $row = { param($n, $v) @{ Name = $n; Value = [string]$v } }
    & $row 'Processor' $F.Cpu
    foreach ($g in $F.Gpus) { & $row 'Graphics' $g.Name }
    & $row 'Memory' "$($F.RamGB) GB $($F.RamType) running at $($F.RamRunning) MT/s"
    & $row 'Motherboard' "$($F.BoardMaker) $($F.Board)"
    & $row 'BIOS' "version $($F.Bios), dated $($F.BiosDate)"
    foreach ($d in $F.Disks) { & $row 'Storage' "$($d.Name) ($($d.GB) GB)" }
    foreach ($s in $F.Screens) { & $row 'Monitor' "$($s.Width) x $($s.Height) at $($s.Hz) Hz" }
    & $row 'Windows' "$($F.OS), build $($F.Build)"
}

# ---------- Things only a person can fix ----------
function Get-Findings($F) {
    $mk = { param($lvl, $t, $txt, $go = '') @{ Level = $lvl; Title = $t; Text = $txt; Link = $go } }
    foreach ($d in $F.Disks) { if ($d.Health -and $d.Health -notin 'Healthy', 'Unknown') { & $mk 'bad' "Your drive '$($d.Name)' may be failing" 'Copy your important files somewhere else today, then have the drive looked at.' } }
    if ($F.SizeGB -and ($F.FreeGB / $F.SizeGB) -lt 0.12) { & $mk 'warn' 'Your main drive is almost full' "Only $($F.FreeGB) GB is free. Windows slows down when it runs out of room. Uninstall games or apps you no longer use." 'ms-settings:storagesense' }
    if ($F.RamSlow) { & $mk 'warn' 'Your memory is running slower than it should' "It is running at $($F.RamRunning) but is built for $($F.RamRated). One BIOS switch usually fixes this. See the BIOS & overclocking tab." 'bios' }
    if (-not $F.Laptop -and @($F.Ram).Count -eq 1) { & $mk 'warn' 'You have a single memory stick' 'Two matching sticks let the processor read memory about twice as fast, which helps many games.' }
    if ($F.RamGB -and $F.RamGB -lt 15) { & $mk 'warn' "You have $($F.RamGB) GB of memory" 'Many current games want 16 GB or more. This is likely your best-value upgrade.' }
    if (-not $F.Laptop -and $F.Dgpu -and -not $F.Dgpu.Active -and @($F.Gpus | Where-Object { $_.Active }).Count) { & $mk 'bad' 'Your monitor may be plugged into the wrong port' "It does not seem to be using your $($F.Dgpu.Name). At the back of the PC, move the monitor cable from the motherboard to the graphics card, which is lower down." }
    foreach ($d in $F.Disks) { if ($d.System -and $d.Type -eq 'HDD') { & $mk 'warn' 'Windows is on an old-style hard drive' 'Moving Windows to an SSD is the biggest speed-up this PC can get.' } }
    if ($F.Dgpu -and $F.Dgpu.DriverDate -and ((Get-Date) - [datetime]::ParseExact($F.Dgpu.DriverDate, 'yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture)).TotalDays -gt 180) {
        $u = @{ NVIDIA = 'https://www.nvidia.com/drivers'; AMD = 'https://www.amd.com/support'; Intel = 'https://www.intel.com/content/www/us/en/download-center/home.html' }[$F.Dgpu.Vendor]
        & $mk 'warn' 'Your graphics driver is old' "It is from $($F.Dgpu.DriverDate). Get the new one from $($F.Dgpu.Vendor) itself, the only safe place." $u
    }
    if ($F.Build -and $F.Build -lt 22000) { & $mk 'warn' 'Windows 10 is past its end of support' 'Regular free security updates ended in October 2025. Check Windows Update to see whether this PC can move to Windows 11.' 'ms-settings:windowsupdate' }
}

# ---------- Fixes ----------
$script:StartupKnown = 'discord|spotify|steam|epicgameslauncher|eadm|eadesktop|ubisoft|battle\.net|goggalaxy|riotclient|teams|skype|slack|zoom|itunes|adobe.*(update|gc|acc|creative)|creative cloud|operabrowser|opera (gx )?browser|ccleaner|cortana|msedgeautolaunch|googlechromeautolaunch|bravesoftware|wallpaperengine|overwolf'
function Get-StartupApps {
    $b = 'SOFTWARE\Microsoft\Windows\CurrentVersion'
    $ap = "$b\Explorer\StartupApproved"
    $sets = @("HKCU\Software\Microsoft\Windows\CurrentVersion\Run", "HKCU\$ap\Run"), @("HKLM\$b\Run", "HKLM\$ap\Run"), @('HKLM\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run', "HKLM\$ap\Run32")
    foreach ($s in $sets) {
        foreach ($n in @(Get-RegNames $s[0])) {
            if ($n -notmatch $script:StartupKnown) { continue }
            $v = (Get-Reg $s[1] $n).Value
            if ($v -and (@($v)[0] -band 1)) { continue }
            @{ Name = $n; Approved = $s[1] }
        }
    }
}
function New-Check([string]$State, [string]$Now, [string]$Want) { @{ State = $State; Now = $Now; Want = $Want } }

function Get-Fixes {
    @{ Id = 'refresh'; Title = 'Run your monitor at full speed'; Level = 'quick'; Undo = $true
        Why = 'Monitors often ship set to 60 pictures a second even when they can do far more. Higher looks smoother.'
        Test = { param($f) $s = @(Get-Screens | Where-Object { $_.MaxHz -gt $_.Hz + 1 }); if ($s.Count) { New-Check 'fix' "$($s[0].Hz) Hz" "$($s[0].MaxHz) Hz" } else { New-Check 'ok' 'Already at its fastest' '' } }
        Apply = { param($f)
            foreach ($s in @(Get-Screens | Where-Object { $_.MaxHz -gt $_.Hz + 1 })) {
                Add-Original @{ Type = 'screen'; Name = $s.Name; Value = $s.Hz }
                Set-ScreenHz $s.Name $s.MaxHz
                if (-not (Request-Confirm "Your screen now runs at $($s.MaxHz) Hz. Does it look right?")) { throw 'SKIP:The screen change was not confirmed, so your old setting was put back.' }
            } } }
    @{ Id = 'power'; Title = 'Use the right power plan'; Level = 'quick'; Undo = $true
        Why = 'The wrong power plan holds the processor back. The best one depends on your PC, so this picks it for you.'
        Test = { param($f) $p = Get-PowerPlan; $w = Get-WantedPlan $f $p
            if ($w -eq $p) { New-Check 'ok' 'Already suits this PC' '' } else { $n = $script:PlanNames[$p]; if (-not $n) { $n = 'Custom' }; New-Check 'fix' $n $script:PlanNames[$w] } }
        Apply = { param($f) $p = Get-PowerPlan; Add-Original @{ Type = 'power'; Name = 'plan'; Value = $p }; Set-PowerPlan (Get-WantedPlan $f $p) } }
    @{ Id = 'gamemode'; Title = 'Turn on Game Mode'; Level = 'quick'; Undo = $true; User = $true
        Why = 'Tells Windows to put your game first and hold off on updates while you play.'
        Test = { param($f) $v = Get-Reg 'HKCU\Software\Microsoft\GameBar' 'AutoGameModeEnabled'; if ($v.Exists -and $v.Value -eq 0) { New-Check 'fix' 'Off' 'On' } else { New-Check 'ok' 'Already on' '' } }
        Apply = { param($f) Edit-Reg 'HKCU\Software\Microsoft\GameBar' 'AutoGameModeEnabled' 1 'DWord' } }
    @{ Id = 'capture'; Title = 'Stop recording games in the background'; Level = 'quick'; Undo = $true; User = $true
        Why = 'Windows was constantly recording your play just in case. You can still record clips when you want to.'
        Test = { param($f) if ((Get-Reg 'HKCU\Software\Microsoft\Windows\CurrentVersion\GameDVR' 'HistoricalCaptureEnabled').Value -eq 1) { New-Check 'fix' 'Recording' 'Off' } else { New-Check 'ok' 'Already off' '' } }
        Apply = { param($f) Edit-Reg 'HKCU\Software\Microsoft\Windows\CurrentVersion\GameDVR' 'HistoricalCaptureEnabled' 0 'DWord' } }
    @{ Id = 'startup'; Title = 'Stop apps opening by themselves'; Level = 'quick'; Undo = $true; User = $true
        Why = 'These start with Windows and use memory all day. They still work when you open them. Anything unfamiliar is left alone.'
        Test = { param($f) $a = @(Get-StartupApps); if ($a.Count) { New-Check 'fix' (($a | ForEach-Object { $_.Name }) -join ', ') 'Open only when you want' } else { New-Check 'ok' 'Nothing unneeded found' '' } }
        Apply = { param($f) foreach ($a in @(Get-StartupApps)) { Edit-Reg $a.Approved $a.Name ([byte[]](3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)) 'Binary' } } }
    @{ Id = 'temp'; Title = 'Clear out old leftover files'; Level = 'quick'; Undo = $false
        Why = 'Removes temporary files that nothing has touched for a week. Your documents, photos and games are not touched.'
        Test = { param($f) $m = Get-TempSizeMB; if ($m -ge 200) { New-Check 'fix' "$m MB of leftovers" 'Cleared' } else { New-Check 'ok' 'Already tidy' '' } }
        Apply = { param($f) Say "Cleared $(Clear-Temp) MB." }; NoVerify = $true }
    @{ Id = 'hags'; Title = 'Let the graphics card manage its own work'; Level = 'deep'; Undo = $true; Restart = $true
        Why = 'Takes a small job off the processor. Newer features such as DLSS Frame Generation need it.'
        Test = { param($f) $v = Get-Reg 'HKLM\SYSTEM\CurrentControlSet\Control\GraphicsDrivers' 'HwSchMode'
            if (-not $v.Exists) { New-Check 'na' 'Windows does not offer this here' '' } elseif ($v.Value -eq 2) { New-Check 'ok' 'Already on' '' } else { New-Check 'fix' 'Off' 'On' } }
        Apply = { param($f) Edit-Reg 'HKLM\SYSTEM\CurrentControlSet\Control\GraphicsDrivers' 'HwSchMode' 2 'DWord' } }
    @{ Id = 'windowed'; Title = 'Make windowed games respond faster'; Level = 'deep'; Undo = $true; User = $true
        Why = 'Gives older games running in a window or borderless mode the same quick response as full screen.'
        Test = { param($f) if ($f.Build -lt 22000) { return New-Check 'na' 'Needs Windows 11' '' }
            $v = [string](Get-Reg 'HKCU\Software\Microsoft\DirectX\UserGpuPreferences' 'DirectXUserGlobalSettings').Value
            if ($v -match 'SwapEffectUpgradeEnable=1') { New-Check 'ok' 'Already on' '' } else { New-Check 'fix' 'Off' 'On' } }
        Apply = { param($f) $p = 'HKCU\Software\Microsoft\DirectX\UserGpuPreferences'
            $v = [string](Get-Reg $p 'DirectXUserGlobalSettings').Value -replace 'SwapEffectUpgradeEnable=\d;?', ''
            if ($v -and -not $v.EndsWith(';')) { $v += ';' }
            Edit-Reg $p 'DirectXUserGlobalSettings' ($v + 'SwapEffectUpgradeEnable=1;') 'String' } }
    @{ Id = 'mouse'; Title = 'Make mouse aim consistent'; Level = 'deep'; Undo = $true; User = $true
        Why = 'Turns off pointer acceleration, so the same hand movement always moves the same distance. It may feel different for a day. Undo it if you do not like it.'
        Test = { param($f) if ([string](Get-Reg 'HKCU\Control Panel\Mouse' 'MouseSpeed').Value -eq '0') { New-Check 'ok' 'Already consistent' '' } else { New-Check 'fix' 'Acceleration on' 'Off' } }
        Apply = { param($f) foreach ($n in 'MouseSpeed', 'MouseThreshold1', 'MouseThreshold2') { Edit-Reg 'HKCU\Control Panel\Mouse' $n '0' 'String' }; Update-Mouse } }
    @{ Id = 'trim'; Title = 'Tune up your SSD'; Level = 'deep'; Undo = $false; NoVerify = $true
        Why = 'Tells the drive which space is free again, which helps it stay fast. No files are changed.'
        Test = { param($f) if (@($f.Disks | Where-Object { $_.System -and $_.Type -eq 'SSD' }).Count) { New-Check 'fix' 'Due for a tune-up' 'Done' } else { New-Check 'na' 'Only for SSDs' '' } }
        Apply = { param($f) Invoke-Trim } }
    @{ Id = 'drivers'; Title = 'Update drivers through Windows'; Level = 'deep'; Undo = $false; NoVerify = $true; Restart = $true
        Why = 'Drivers help Windows talk to your parts. This installs only what Microsoft offers for your PC. Graphics drivers and BIOS updates are left to you.'
        Test = { param($f) New-Check 'fix' 'Asking Windows Update' 'Up to date' }
        Apply = { param($f) Say 'Asking Windows Update. This can take several minutes.'
            $d = @(Install-Drivers { param($t) Say $t })
            if ($d.Count -eq 0) { throw 'OK:Windows Update had no new drivers to install.' }
            Say "Installed $($d.Count) driver update(s)." } }
}
function Get-WantedPlan($F, [string]$Now) {
    if ($Now -eq $script:Saver) { $w = $script:Balanced } else { $w = $Now }
    # X3D chips rely on the Balanced plan to park the right cores. Laptops need it for heat and battery.
    if ($script:Mode -eq 'deep' -and -not $F.Laptop -and $F.Cpu -notmatch 'X3D' -and $Now -in $script:Balanced, $script:Saver -and (Test-PowerPlan $script:HighPerf)) { $w = $script:HighPerf }
    $w
}

function Request-Confirm([string]$Text) {
    $State.Answer = ''
    $id = [guid]::NewGuid().ToString('N')
    $end = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $end -and -not $State.Answer) {
        $State.Prompt = @{ Id = $id; Text = $Text; Seconds = [math]::Ceiling(($end - (Get-Date)).TotalSeconds) }
        Start-Sleep -Milliseconds 200
    }
    $State.Prompt = $null
    $State.Answer -eq "$id|yes"
}

# ---------- Jobs ----------
function Invoke-Job([string]$Mode, [string]$FixId) {
    $script:Mode = $Mode; $script:RunId = [guid]::NewGuid().ToString('N')
    $State.Phase = 'working'; $State.Steps = @(); $State.Error = ''; $State.NeedRestart = $false; $State.Step = 'Starting'; $State.JobMode = $Mode
    $State.Log.Clear()
    try {
        if ($Mode -eq 'undo') { Invoke-UndoJob $FixId } else { Invoke-TuneJob $Mode }
        $State.Phase = 'done'
    } catch {
        $State.Error = [string]$_.Exception.Message; Say $State.Error 'bad'; $State.Phase = 'failed'
    } finally {
        $State.Prompt = $null; $State.Step = ''
        try { Update-UndoList } catch { Say "Could not read the undo list: $($_.Exception.Message)" 'bad' }
    }
}
function Update-UndoList {
    $seen = @{}
    $State.Undo = @(foreach ($e in @(Get-Journal)) { if (-not $seen[$e.Fix]) { $seen[$e.Fix] = 1; @{ Fix = [string]$e.Fix; Title = [string]$e.Title; When = [string]$e.When } } })
}
function Invoke-UndoJob([string]$FixId) {
    $State.Step = 'Putting your settings back'
    if ($FixId) { Say 'Putting that setting back.'; $bad = Undo-Entries { $_.Fix -eq $FixId } }
    else { Say 'Putting every setting back to how it was.'; $bad = Undo-Entries { $true } }
    if ($bad) { throw "$bad setting(s) could not be put back. They are still in the undo list, so you can try again." }
    $State.NeedRestart = $true
    Say 'Done. Your original settings are back.' 'good'
}
function Read-Pc {
    $State.Step = 'Looking at your PC'
    Say 'Looking at the parts inside your PC.'
    $f = Get-Facts
    $State.Specs = @(Get-Specs $f); $State.Findings = @(Get-Findings $f); $State.Guide = Get-BiosGuide $f; $State.BitLocker = [bool]$f.BitLocker; $State.BitLockerKnown = [bool]$f.BitLockerKnown
    Say "Found: $($f.Cpu)$(if ($f.Dgpu) { ', ' + $f.Dgpu.Name }), $($f.RamGB) GB memory."
    $f
}
function Invoke-TuneJob([string]$Mode) {
    $f = Read-Pc
    if ($Mode -ne 'scan') {
        $State.Step = 'Protecting your PC'
        Say 'Making a restore point, so Windows can go back to exactly how it is now.'
        try { Initialize-DataDir; New-RestorePoint } catch { throw "Nothing was changed. Your PC could not be protected first: $($_.Exception.Message)" }
        Say 'Your PC is protected.' 'good'
    }
    $fixes = @(Get-Fixes | Where-Object { $Mode -ne 'quick' -or $_.Level -eq 'quick' })
    if ($Mode -eq 'scan') { $script:Mode = 'deep'; $fixes = @($fixes | Where-Object { $_.Id -notin 'drivers', 'trim' }) }
    $steps = @($fixes | ForEach-Object { [hashtable]::Synchronized(@{ Id = $_.Id; Title = $_.Title; Why = $_.Why; Status = 'waiting'; Now = ''; Want = ''; Note = ''; CanUndo = $_.Undo }) })
    $State.Steps = $steps
    for ($i = 0; $i -lt $fixes.Count; $i++) {
        $x = $fixes[$i]; $s = $steps[$i]; $script:Cur = $x
        $State.Step = $x.Title; $s.Status = 'working'
        Wait-Pace
        try {
            if ($x.User -and -not $f.SameUser) { $s.Status = 'na'; $s.Note = 'Skipped, because a different account gave permission and this setting belongs to yours.'; continue }
            $c = & $x.Test $f
            $s.Now = $c.Now; $s.Want = $c.Want
            if ($c.State -ne 'fix') { $s.Status = $c.State; continue }
            if ($Mode -eq 'scan') { $s.Status = 'found'; continue }
            Say "$($x.Title). $($x.Why)"
            & $x.Apply $f
            if (-not $x.NoVerify) { $v = & $x.Test $f; if ($v.State -eq 'fix') { throw 'Windows did not keep the change.' } }
            $s.Status = 'fixed'; if ($x.Restart) { $State.NeedRestart = $true }
            Say $(if ($x.NoVerify) { 'Done.' } else { 'Done and checked.' }) 'good'
        } catch {
            $m = [string]$_.Exception.Message
            if ($m.StartsWith('OK:')) { $s.Status = 'ok'; $s.Now = $m.Substring(3); $s.Want = ''; Say $m.Substring(3); continue }
            $id = $x.Id; $run = $script:RunId
            $bad = Undo-Entries { $_.Fix -eq $id -and $_.Run -eq $run }
            $s.Status = 'failed'
            if ($m.StartsWith('SKIP:')) { $s.Status = 'skipped'; $m = $m.Substring(5) }
            elseif ($bad) { $m += ' It could not be put back yet. Use the Undo tab.' }
            elseif ($x.Undo) { $m += ' Your old setting was put back.' }
            $s.Note = $m; Say $m 'bad'
        }
    }
    if ($Mode -ne 'scan') { $f = Get-Facts; $State.Specs = @(Get-Specs $f); $State.Findings = @(Get-Findings $f) }
    Say 'Finished.' 'good'
}

# ---------- Live monitor ----------
function Get-Rating($Value, $Warn, $Bad) { if ($Value -ge $Bad) { 'bad' } elseif ($Value -ge $Warn) { 'warn' } else { 'good' } }
function Invoke-Monitor {
    $last = @{}; $lastAt = $null; $names = @{}; $cores = [Environment]::ProcessorCount
    while (-not $State.Quit) {
        try {
            $r = Get-MonitorRaw; $now = Get-Date
            $sum = @{}; $raw = @{}
            foreach ($p in $r.Procs) {
                if (-not $sum[$p.Name]) { $sum[$p.Name] = @{ Ms = 0; MB = 0 }; $raw[$p.Name] = $p }
                $sum[$p.Name].Ms += $p.CpuMs; $sum[$p.Name].MB += $p.MB
            }
            $apps = @(foreach ($n in $sum.Keys) {
                $cpu = 0
                if ($lastAt -and $last.ContainsKey($n)) { $cpu = [math]::Max(0, ($sum[$n].Ms - $last[$n]) / ($now - $lastAt).TotalMilliseconds / $cores * 100) }
                [pscustomobject]@{ Key = $n; Cpu = [math]::Round($cpu, 1); MB = [math]::Round($sum[$n].MB); Score = $cpu * 40 + $sum[$n].MB / 50 }
            })
            $top = @($apps | Sort-Object Score -Descending | Select-Object -First 8 | ForEach-Object {
                if (-not $names[$_.Key]) { $names[$_.Key] = [string](Get-AppTitle $raw[$_.Key]) }
                $t = 'Light'; $lv = 'good'
                if ($_.Cpu -ge 25) { $t = 'Working the processor hard'; $lv = 'warn' } elseif ($_.MB -ge 3000) { $t = 'Using a lot of memory'; $lv = 'warn' } elseif ($_.Cpu -ge 5 -or $_.MB -ge 1000) { $t = 'Moderate' }
                @{ Name = $names[$_.Key]; Cpu = $_.Cpu; MB = $_.MB; Text = $t; Level = $lv }
            })
            $last = @{}; foreach ($n in $sum.Keys) { $last[$n] = $sum[$n].Ms }; $lastAt = $now
            $used = $r.RamTotalGB - $r.RamFreeGB; $rp = [math]::Round($used / $r.RamTotalGB * 100)
            $g = @(
                @{ Name = 'Processor'; Value = "$($r.Cpu)%"; Pct = $r.Cpu; Level = (Get-Rating $r.Cpu 80 96) }
                @{ Name = 'Memory'; Value = "$([math]::Round($used, 1)) of $([math]::Round($r.RamTotalGB)) GB"; Pct = $rp; Level = (Get-Rating $rp 80 92) }
            )
            # A graphics card at 100% in a game is doing its job, so load alone is never a warning.
            if ($r.Gpu -ge 0) { $g += @{ Name = 'Graphics card'; Value = "$($r.Gpu)%"; Pct = $r.Gpu; Level = 'good' } }
            if ($r.GpuTemp -ge 0) { $g += @{ Name = 'Graphics temperature'; Value = "$($r.GpuTemp) C"; Pct = [math]::Min(100, $r.GpuTemp); Level = (Get-Rating $r.GpuTemp 83 90) } }
            $g += @{ Name = 'Drive activity'; Value = "$($r.Disk)%"; Pct = $r.Disk; Level = (Get-Rating $r.Disk 90 101) }
            $dp = [math]::Round(100 - $r.FreeGB / $r.SizeGB * 100)
            $g += @{ Name = 'Storage'; Value = "$($r.FreeGB) GB free"; Pct = $dp; Level = (Get-Rating $dp 88 95) }
            $g += @{ Name = 'Internet use'; Value = "$($r.NetMbps) Mbps"; Pct = -1; Level = 'good' }
            $worst = @($g | Where-Object { $_.Level -ne 'good' } | ForEach-Object { $_.Name.ToLower() })
            $msg = 'Everything looks normal.'
            if ($worst.Count) { $msg = "Worth a look: $($worst -join ', ')."; if ($top.Count) { $msg += " The busiest app is $($top[0].Name)." } }
            $State.Monitor = @{ Gauges = $g; Apps = $top; Message = $msg; Ok = ($worst.Count -eq 0) }
        } catch { $State.Monitor = @{ Gauges = @(); Apps = @(); Message = "The monitor could not read this PC: $($_.Exception.Message)"; Ok = $false } }
        for ($i = 0; $i -lt 10 -and -not $State.Quit; $i++) { Start-Sleep -Milliseconds 200 }
    }
}
