# Looks for trouble and explains it. Every check reports back, so people can also see what is fine.
function Get-Checks($F) {
    $d = $F.Diag
    $chk = { param([bool]$Problem, $ok, $lvl, $t, $txt, $go = '')
        if ($Problem) { @{ Level = $lvl; Title = $t; Text = $txt; Link = $go } } else { @{ Level = 'good'; Title = $ok; Text = ''; Link = '' } } }
    $web = 'https://www.google.com/search?q='

    # Drives and room
    $ill = @($F.Disks | Where-Object { $_.Health -and $_.Health -notin 'Healthy', 'Unknown' })
    & $chk ($ill.Count -gt 0) 'Drive health' 'bad' "Your drive '$(($ill | ForEach-Object { $_.Name }) -join ', ')' may be failing" 'Copy your important files somewhere else today, then have the drive looked at.'
    & $chk ($d.DiskErrors -ge 3) 'Drive errors' 'bad' "Windows logged $($d.DiskErrors) drive errors this month" 'This can cause freezes. Back up your files, then check or replace the drive cable. If errors continue, the drive may be failing.'
    & $chk ($F.SizeGB -and ($F.FreeGB / [math]::Max(1, $F.SizeGB)) -lt 0.12) 'Free space' 'warn' 'Your main drive is almost full' "Only $($F.FreeGB) GB is free. Windows slows down when it runs out of room. Uninstall games or apps you no longer use." 'ms-settings:storagesense'
    & $chk (@($F.Disks | Where-Object { $_.System -and $_.Type -eq 'HDD' }).Count -gt 0) 'Drive type' 'warn' 'Windows is on an old-style hard drive' 'Moving Windows to an SSD is the biggest speed-up this PC can get.'

    # Crashes
    & $chk ($d.BlueScreens -gt 0) 'Blue screens' 'bad' "Your PC had $($d.BlueScreens) blue screen(s) this month" "The latest code was $($d.BlueCode). If you use XMP, EXPO or an overclock, turn it off first and see whether they stop." "$web$([uri]::EscapeDataString("Windows bug check $($d.BlueCode) site:learn.microsoft.com"))"
    & $chk (($d.PowerLoss - $d.BlueScreens) -ge 3) 'Sudden shutdowns' 'bad' "Your PC cut out $($d.PowerLoss - $d.BlueScreens) times this month" 'It switched off or was held off without shutting down. If you did not do that, suspect overheating, a loose power cable or a weak power supply.'
    & $chk ($d.Hardware -gt 0) 'Hardware errors' 'bad' "Windows logged $($d.Hardware) hardware error(s) this month" 'The processor, memory or a card reported a fault. Undo any overclock or undervolt first, including XMP or EXPO. If errors continue, update the BIOS.'
    & $chk ($d.GpuResets -ge 2) 'Graphics driver crashes' 'warn' "Your graphics driver crashed and restarted $($d.GpuResets) times" 'This shows up as a black flash or a frozen game. Remove any graphics overclock and install a fresh driver. If it goes on, check the power cables on the card.'
    & $chk ($d.CrashCount -ge 3) 'App crashes' 'warn' "$($d.CrashApp) crashed $($d.CrashCount) times this month" 'If it is a game, use Verify files in its launcher. If it is another app, reinstall it.'
    & $chk (@($d.Broken).Count -gt 0) 'Device drivers' 'warn' "Not working properly: $((@($d.Broken) | ForEach-Object { $_.Name }) -join ', ')" 'Deep Dive restarts these and looks for drivers. If one stays on this list, get its driver from your PC or motherboard maker.'

    # Heat and speed limits
    & $chk (-not $F.Laptop -and $d.Throttled -ge 3) 'Processor slowdowns' 'warn' 'Your motherboard keeps slowing the processor down' "This was logged on $($d.Throttled) days this month. Clean out dust, check the processor cooler and update the BIOS."
    & $chk ($F.Nvidia -and $F.Nvidia.Temp -ge 83) 'Graphics temperature' 'warn' 'Your graphics card is hot right now' "It is at $($F.Nvidia.Temp) C. Clean its fans and make sure the case has airflow."
    & $chk (-not $F.Laptop -and $d.PcieMax -ge 16 -and $d.PcieNow -gt 0 -and $d.PcieNow -lt 8) 'Graphics card slot' 'warn' 'Your graphics card has a slow connection' "It is using $($d.PcieNow) of $($d.PcieMax) lanes. With the PC unplugged, reseat it in the top long slot."

    # Memory
    & $chk ([bool]$F.RamSlow) 'Memory speed' 'warn' 'Your memory is running slower than it should' "It is running at $($F.RamRunning) but is built for $($F.RamRated). One BIOS switch usually fixes this." 'bios'
    & $chk (-not $F.Laptop -and @($F.Ram).Count -eq 1) 'Memory sticks' 'warn' 'You have a single memory stick' 'Two matching sticks let the processor read memory about twice as fast, which helps many games.'
    & $chk ($F.RamGB -gt 0 -and $F.RamGB -lt 15) 'Memory size' 'warn' "You have $($F.RamGB) GB of memory" 'Many current games want 16 GB or more. This is likely your best-value upgrade.'

    # Graphics
    & $chk (-not $F.Laptop -and $F.Dgpu -and -not $F.Dgpu.Active -and @($F.Gpus | Where-Object { $_.Active }).Count -gt 0) 'Monitor cable' 'bad' 'Your monitor may be plugged into the wrong port' 'It does not seem to be using your graphics card. At the back of the PC, move the monitor cable from the motherboard to the graphics card, which is lower down.'
    $old = $F.Dgpu -and $F.Dgpu.DriverDate -and ((Get-Date) - [datetime]::ParseExact($F.Dgpu.DriverDate, 'yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture)).TotalDays -gt 180
    $u = ''; $gv = ''; $gd = ''; if ($F.Dgpu) { $gv = $F.Dgpu.Vendor; $gd = $F.Dgpu.DriverDate; $u = @{ NVIDIA = 'https://www.nvidia.com/drivers'; AMD = 'https://www.amd.com/support'; Intel = 'https://www.intel.com/content/www/us/en/download-center/home.html' }[$gv] }
    & $chk ([bool]$old) 'Graphics driver age' 'warn' 'Your graphics driver is old' "It is from $gd. Get the new one straight from $gv." $u

    # Internet
    $slow = @($d.Nics | Where-Object { -not $_.Wifi -and $_.Mbps -gt 0 -and $_.Mbps -le 100 })
    & $chk ($slow.Count -gt 0) 'Network cable speed' 'warn' 'Your network cable is running at a slow speed' 'It connected at 100 Mbps, and most PCs can do 1000. This is often a damaged or old cable, or an old router port. Try a Cat 5e or better cable.'
    $wifi = @($d.Nics).Count -gt 0 -and @($d.Nics | Where-Object { -not $_.Wifi }).Count -eq 0
    & $chk $wifi 'Wired internet' 'info' 'You are on Wi-Fi' 'A network cable gives steadier online games and streams. If you cannot use one, use the 5 GHz or 6 GHz network.'

    # Software
    & $chk (@($d.Antivirus).Count -gt 1) 'Antivirus' 'warn' "You have $(@($d.Antivirus).Count) antivirus programs running" "$(@($d.Antivirus) -join ' and ') can slow each other down. Uninstall one. Windows' own is enough for most people." 'ms-settings:appsfeatures'
    & $chk (@($d.Helpers).Count -ge 2) 'Overlay and lighting apps' 'info' 'Several overlay or lighting apps are running' "$(@($d.Helpers) -join ', '). They are fine for many people, but are a common cause of stutter. If games stutter, close them one at a time."
    & $chk ($d.UpDays -ge 7) 'Last restart' 'warn' "Your PC has not fully restarted in $($d.UpDays) days" 'Choose Restart, not Shut down. Shutting down usually keeps part of Windows running.'
    & $chk ($F.Build -and $F.Build -lt 22000) 'Windows version' 'warn' 'Windows 10 is past its end of support' 'Regular free security updates ended in October 2025. Check Windows Update to see whether this PC can move to Windows 11.' 'ms-settings:windowsupdate'
    & $chk ([bool]$d.MemoryIntegrity) 'Memory Integrity' 'info' 'Memory Integrity is on (a choice, not a fault)' 'Microsoft says turning this off can speed up some games. It also protects you from serious attacks, and some games require it, so this app leaves it on.' 'https://support.microsoft.com/topic/a255f612-2949-4373-a566-ff6f3f474613'

    # Streaming
    if ($d.Obs) {
        & $chk ($d.Obs.Render -ge 1) 'OBS drawing' 'warn' "OBS could not draw $($d.Obs.Render)% of frames" 'Your graphics card was too busy. Cap your game''s frame rate, or lower its settings. Running OBS as administrator also gives it priority.' 'https://obsproject.com/kb/category/2'
        & $chk ($d.Obs.Encode -ge 1) 'OBS encoding' 'warn' "OBS skipped $($d.Obs.Encode)% of frames while encoding" 'This is from your recent streams. Use your graphics card''s encoder, or stream at 720p or 30 FPS.' 'https://obsproject.com/kb/category/2'
        & $chk ($d.Obs.Drop -ge 1) 'OBS connection' 'warn' "OBS lost $($d.Obs.Drop)% of frames to your internet" 'This is from your recent streams. Use a cable, pick another streaming server, or lower the bitrate.' 'https://obsproject.com/kb/stream-connection-troubleshooting'
    }
}

# ---------- Extra fixes for Deep Dive ----------
$script:Savers = @(@('2a737441-1930-4402-8d77-b2bebba308a3', '48e6b7a6-50f5-4782-a5d4-53bb8f07e226'), @('501a4d13-42af-4429-9fd1-a8218c268e20', 'ee12f906-d277-404b-b653-55a6ade5f5e4'))
$script:MemKey = 'HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management'
function Edit-Ini([string]$File, [string]$Section, [string]$Key, [string]$Value) {
    Add-Original @{ Type = 'ini'; Path = $File; Section = $Section; Name = $Key; Value = (Get-Ini $File $Section $Key) }
    Set-Ini $File $Section $Key $Value
}
function Get-ObsWork($F) {
    $o = $F.Diag.Obs
    if ($o.Encode -ge 1 -and $F.Dgpu -and $F.Dgpu.Name -match 'RTX|GTX (9|10|16)\d' -and "$(Get-Ini $o.Profile 'Output' 'Mode')" -in '', 'Simple' -and "$(Get-Ini $o.Profile 'SimpleOutput' 'StreamEncoder')" -in '', 'x264') { @{ Section = 'SimpleOutput'; Key = 'StreamEncoder'; Value = 'nvenc'; Text = 'graphics card encoder' } }
    if ($o.Drop -ge 1 -and (Get-Ini $o.Profile 'Output' 'DynamicBitrate') -ne 'true') { @{ Section = 'Output'; Key = 'DynamicBitrate'; Value = 'true'; Text = 'automatic bitrate' } }
}
function Get-DeepFixes {
    @{ Id = 'savers'; Title = 'Stop power saving on USB and the graphics slot'; Level = 'deep'; Undo = $true
        Why = 'Saving a tiny bit of power here can cause mouse, headset or graphics hiccups on some desktops.'
        Test = { param($f) if ($f.Laptop) { return New-Check 'na' 'Left on to protect laptop battery life' '' }
            $p = Get-PowerPlan; if (@($script:Savers | Where-Object { (Get-PowerValue $p $_[0] $_[1]) -gt 0 }).Count) { New-Check 'fix' 'Power saving on' 'Off' } else { New-Check 'ok' 'Already off' '' } }
        Apply = { param($f) $p = Get-PowerPlan
            foreach ($s in $script:Savers) { $v = Get-PowerValue $p $s[0] $s[1]; if ($v -gt 0) { Add-Original @{ Type = 'pcfg'; Path = $p; Section = $s[0]; Name = $s[1]; Value = $v }; Set-PowerValue $p $s[0] $s[1] 0 } } } }
    @{ Id = 'net'; Title = 'Stop the network port from dozing off'; Level = 'deep'; Undo = $true; Restart = $true
        Why = 'Energy Efficient Ethernet can cause slow links or dropouts with some equipment. Intel suggests turning it off when that happens.'
        Test = { param($f) if ($f.Laptop) { return New-Check 'na' 'Left on to protect laptop battery life' '' }; if (@(Get-NetSavers).Count) { New-Check 'fix' 'Power saving on' 'Off' } else { New-Check 'ok' 'Already off, or not using a cable' '' } }
        Apply = { param($f) foreach ($n in @(Get-NetSavers)) { Add-Original @{ Type = 'net'; Path = $n.Adapter; Name = $n.Key; Value = $n.Value }; Set-NetSaver $n.Adapter $n.Key '0' } } }
    @{ Id = 'timers'; Title = 'Remove risky timer tweaks'; Level = 'deep'; Undo = $true; Restart = $true
        Why = 'Some guides and booster apps force special Windows timers. Microsoft meant them for debugging, and they can cause stutter. This returns to normal.'
        Test = { param($f) $t = @(Get-BcdTweaks); if (-not $t.Count) { return New-Check 'ok' 'None found' '' }
            if ($f.BitLocker) { return New-Check 'na' 'Found some, but left alone because your drive is encrypted with BitLocker' '' }
            New-Check 'fix' (($t | ForEach-Object { $_.Name }) -join ', ') 'Windows default' }
        Apply = { param($f) foreach ($t in @(Get-BcdTweaks)) { Add-Original @{ Type = 'bcd'; Path = 'boot'; Name = $t.Name; Value = $t.Value }; Set-Bcd $t.Name '' } } }
    @{ Id = 'pagefile'; Title = 'Give Windows its overflow memory back'; Level = 'deep'; Undo = $true; Restart = $true
        Why = 'Someone turned off the page file. Without it, big games can crash even when some memory is free.'
        Test = { param($f) $v = Get-Reg $script:MemKey 'PagingFiles'; if ($v.Exists -and -not (@($v.Value) -join '').Trim()) { New-Check 'fix' 'Off' 'Managed by Windows' } else { New-Check 'ok' 'Already on' '' } }
        Apply = { param($f) Edit-Reg $script:MemKey 'PagingFiles' @('?:\pagefile.sys') 'MultiString' } }
    @{ Id = 'cache'; Title = 'Undo the server memory tweak'; Level = 'deep'; Undo = $true; Restart = $true
        Why = 'Old tweak guides turn on a setting made for file servers. It takes memory away from games.'
        Test = { param($f) if ((Get-Reg $script:MemKey 'LargeSystemCache').Value -eq 1) { New-Check 'fix' 'Server mode' 'Normal' } else { New-Check 'ok' 'Not present' '' } }
        Apply = { param($f) Edit-Reg $script:MemKey 'LargeSystemCache' 0 'DWord' } }
    @{ Id = 'obs'; Title = 'Tune OBS for smoother streams'; Level = 'deep'; Undo = $true; User = $true
        Why = 'Uses what OBS recorded about your last streams to fix the actual cause of lost frames.'
        Test = { param($f) if (-not $f.Diag.Obs) { return New-Check 'na' 'OBS Studio is not set up here' '' }
            $w = @(Get-ObsWork $f); if (-not $w.Count) { return New-Check 'ok' 'Nothing to change' '' }
            New-Check 'fix' 'Losing frames' "Use $(($w | ForEach-Object { $_.Text }) -join ' and ')" }
        Apply = { param($f) if ((Get-Obs).Running) { throw 'SKIP:OBS is open. Close it and run Deep Dive again.' }; foreach ($w in @(Get-ObsWork $f)) { Edit-Ini $f.Diag.Obs.Profile $w.Section $w.Key $w.Value } } }
    @{ Id = 'devices'; Title = 'Restart devices that are not working'; Level = 'deep'; Undo = $false; NoVerify = $true
        Why = 'Windows reports a problem with these. Restarting them often brings them back.'
        Test = { param($f) $b = @(Get-BrokenDevices); if ($b.Count) { New-Check 'fix' (($b | ForEach-Object { $_.Name }) -join ', ') 'Working' } else { New-Check 'ok' 'Every device is working' '' } }
        Apply = { param($f) foreach ($b in @(Get-BrokenDevices)) { Restart-Device $b.Id }; Start-Sleep -Milliseconds ($State.Pace * 5)
            $left = @(Get-BrokenDevices); if ($left.Count) { throw "Still not working: $(($left | ForEach-Object { $_.Name }) -join ', '). The driver step may help." } } }
    @{ Id = 'repair'; Title = 'Check and repair Windows itself'; Level = 'deep'; Undo = $false; NoVerify = $true; Slow = $true
        Why = 'Damaged Windows files cause crashes and odd slowdowns. This uses Microsoft''s own repair tools.'
        Test = { param($f) New-Check 'fix' 'Checking Windows files' 'Checked' }
        Apply = { param($f) Say 'This is the slowest step. It can take 10 to 30 minutes, and it is normal for it to look stuck.'; Repair-WindowsFiles { param($t) Say $t } } }
}
