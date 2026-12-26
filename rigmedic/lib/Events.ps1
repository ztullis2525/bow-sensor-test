# Turns the Windows event log into plain English.
# Sure: 'strong' means the record names the part. 'clue' means it only narrows things down.

$script:StopCodes = @{
    '0x0000001a' = 'Memory|Windows found scrambled memory.'; '0x00000050' = 'Memory|Something asked for memory that was not there. Often faulty memory, sometimes a driver.'
    '0x0000003b' = 'Driver|A driver or system file misbehaved.'; '0x0000001e' = 'Driver|A driver misbehaved.'; '0x0000007e' = 'Driver|A driver misbehaved.'
    '0x0000000a' = 'Driver|A driver used memory it should not have.'; '0x000000d1' = 'Driver|A driver used memory it should not have. Often a network driver.'; '0x00000139' = 'Driver|Windows caught damaged data, usually from a driver.'
    '0x00000133' = 'Driver|A driver took too long. Often storage or network drivers.'; '0x0000009f' = 'Driver|A driver got stuck going to sleep or waking.'
    '0x00000116' = 'Graphics card|The graphics card stopped answering.'; '0x00000117' = 'Graphics card|The graphics card stopped answering.'; '0x00000119' = 'Graphics card|The graphics card reported a fatal error.'
    '0x00000124' = 'Processor or motherboard|The hardware itself reported a fatal fault. Unstable overclocks are a common cause.'; '0x00000101' = 'Processor or motherboard|A processor core stopped answering. Unstable overclocks are a common cause.'
    '0x0000007a' = 'Drive|Windows could not read its own data from the drive.'; '0x00000077' = 'Drive|Windows could not read its own data from the drive.'; '0x00000154' = 'Drive|A storage problem hit Windows memory.'; '0x000000ef' = 'Windows files|A vital part of Windows stopped. Damaged files or a failing drive are common causes.'
}
$script:FixText = @{
    'Graphics card' = 'Remove any graphics overclock or undervolt.', 'Install a fresh graphics driver from the maker, using its clean install option.', 'Check that the power cables on the card are pushed fully in.', 'If it carries on after all that, the card itself may be faulty. Test it in another PC or ask about warranty.'
    'Memory' = 'Turn off XMP or EXPO in the BIOS and see whether it stops.', 'Search Start for "Windows Memory Diagnostic" and run it.', 'If it finds errors, try one memory stick at a time to find the bad one.'
    'Processor or motherboard' = 'Put the BIOS back to its defaults, which removes any overclock.', 'Check that the processor is not overheating.', 'Update the BIOS. See the BIOS tab.'
    'Drive' = 'Back up your important files today.', 'With the PC off, reseat the drive and its cable.', 'Run the drive maker''s health tool. Replace the drive if errors continue.'
    'Driver' = 'Run Deep Dive, which looks for driver updates.', 'If it began after a new driver or device, remove that one first.'
    'Windows files' = 'Run Deep Dive, which repairs Windows files.', 'Then check the drive''s health.'
    'Power or freeze' = 'If you held the power button yourself, that explains it.', 'If it happens during games, suspect the power supply or heat.', 'Check that the big motherboard and processor power cables are tight.'
    'Network' = 'Swap the network cable and try another router port.', 'Install the newest network driver from your PC or motherboard maker.', 'Run Deep Dive, which turns off the port''s power saving.'
    'Add-in card or slot' = 'Update the BIOS and this device''s driver.', 'With the PC unplugged, reseat the card if it is removable.', 'These were corrected, so nothing was lost. Act if you also see crashes or stutter.'
    'Not enough memory' = 'Close browsers and other big apps before playing.', 'Let Windows manage the page file. Deep Dive turns it back on if it is off.', 'If it keeps happening, add memory.'
}
function Get-EventMeaning($E) {
    $k = "$($E.Provider)|$($E.Id)"
    $m = { param($part, $sure, $text) @{ Part = $part; Sure = $sure; Text = $text } }
    switch -Regex ($k) {
        '^(nvlddmkm|amdkmdag|amdwddmg|igfx\w*|igdkmd\w*)\|' { return & $m 'Graphics card' 'clue' 'The graphics driver reported errors.' }
        '^Display\|4101$' { return & $m 'Graphics card' 'strong' 'The graphics driver froze and Windows restarted it.' }
        'WHEA-Logger\|17$' { return & $m 'Add-in card or slot' $(if ($E.Detail) { 'strong' } else { 'clue' }) 'A device on the motherboard had data errors, and the PC corrected them.' }
        'WHEA-Logger\|47$' { return & $m 'Memory' 'clue' 'A memory error happened, and the PC corrected it.' }
        'WHEA-Logger\|(18|19|20|1|46)$' { return & $m 'Processor or motherboard' 'strong' 'The hardware reported a fault.' }
        'SystemErrorReporting\|1001$' {
            $c = $script:StopCodes[$E.Detail]; if ($c) { $a = $c -split '\|'; return & $m $a[0] 'clue' "Blue screen $($E.Detail). $($a[1])" }
            return & $m 'Driver' 'clue' "Blue screen $($E.Detail). This code has many possible causes." }
        'Kernel-Power\|41$' { if ($E.Detail) { return & $m '' '' '' }; return & $m 'Power or freeze' 'clue' 'The PC lost power or froze, and restarted without shutting down.' }
        '^disk\|7$' { return & $m 'Drive' 'strong' 'The drive has a damaged spot it could not read.' }
        '^disk\|(11|51|153|154)$' { return & $m 'Drive' 'clue' 'The drive was slow to answer or had to try again. USB sticks can cause this too.' }
        '^(storahci|stornvme|iaStor\w*|nvstor\w*|secnvme)\|(129|11)$' { return & $m 'Drive' 'clue' 'A drive stopped answering and was reset. This feels like a freeze lasting several seconds.' }
        '^(Ntfs|Microsoft-Windows-Ntfs)\|(55|137|140)$' { return & $m 'Drive' 'clue' 'Windows found damaged file records on a drive.' }
        'Kernel-Processor-Power\|37$' { return & $m 'Processor or motherboard' 'clue' 'The motherboard held the processor below full speed. On laptops this is often normal.' }
        'Resource-Exhaustion-Detector\|2004$' { return & $m 'Not enough memory' 'strong' 'Windows ran very low on memory.' }
        '^(e\w*express|e\dfexpress|rt\d+x64|rtcx\w*|Netwtw\w*|Netwaw\w*|mtkw\w*|Killer\w*|BCM\w*|b57nd\w*)\|' { return & $m 'Network' 'clue' 'The network adapter lost its connection or reported a problem.' }
        '^Application (Error|Hang)\|' {
            $a = $E.Detail -split '\|'; $verb = if ($E.Id -eq 1002) { 'stopped responding' } else { 'crashed' }
            if ("$($a[1])" -match '^(nvwgf2um|nvoglv|nvd3d|nvlddmkm|amdxx|atidxx|amdvlk|igd|igx)') { return & $m 'Graphics card' 'clue' "$($a[0]) $verb inside the graphics driver." }
            return & $m "App: $($a[0])" 'strong' "$($a[0]) $verb." }
        '^Service Control Manager\|(7000|7009|7011|7031|7034)$' { return & $m 'Background service' 'strong' "The background service '$($E.Detail)' stopped or did not start." }
        '(DistributedCOM\|100(05|10|16)|DNS Client Events\|1014|Time-Service\||TPM-WMI\||Kernel-EventTracing\||Kernel-PnP\|219|User Profiles Service\|1534|Security-SPP\||WindowsUpdateClient\||Kernel-Boot\||BTHUSB\||Hyper-V|VBS|WLAN-AutoConfig\||DeviceSetupManager\||Winlogon\||EventLog\|6008)' { return & $m 'noise' '' '' }
    }
    & $m 'unknown' '' ''
}
function Get-EventReport($F) {
    $all = @(Get-RawEvents); $drivers = @(Get-DriverDates); $by = @{}; $noise = 0; $unknown = @()
    foreach ($e in $all) {
        $m = Get-EventMeaning $e
        if (-not $m.Part) { continue }
        if ($m.Part -eq 'noise') { $noise += $e.Count; continue }
        if ($m.Part -eq 'unknown') { $unknown += $e; continue }
        $key = $m.Part; if ($m.Part -in 'Add-in card or slot', 'Drive', 'Background service' -and $e.Detail) { $key = "$($m.Part)|$($e.Detail)" }
        if (-not $by[$key]) { $by[$key] = @{ Part = $m.Part; Name = $(if ($key.Contains('|')) { $e.Detail } else { '' }); Count = 0; Days = 0; Last = $e.Last; Sure = 'clue'; Texts = @() } }
        $g = $by[$key]; $g.Count += $e.Count; $g.Days = [math]::Max($g.Days, $e.Days); if ($e.Last -gt $g.Last) { $g.Last = $e.Last }
        if ($m.Sure -eq 'strong') { $g.Sure = 'strong' }
        $g.Texts += "$($m.Text) ($($e.Count) time$(if ($e.Count -ne 1) { 's' }))"
    }
    $cards = foreach ($g in $by.Values) {
        $serious = $g.Part -in 'Graphics card', 'Memory', 'Processor or motherboard', 'Drive', 'Power or freeze', 'Not enough memory'
        $lvl = if ($serious -and ($g.Count -ge 3 -or ($g.Sure -eq 'strong' -and $g.Part -eq 'Drive'))) { 'bad' } elseif ($serious -or $g.Count -ge 5) { 'warn' } else { 'info' }
        $name = $g.Name
        if ($g.Part -eq 'Graphics card' -and $F.Dgpu) { $name = $F.Dgpu.Name }
        $what = switch ($g.Part) { 'Add-in card or slot' { if ($name) { $name } else { 'A device on the motherboard' } } 'Power or freeze' { 'Sudden shutdowns' } 'Not enough memory' { 'Your PC ran out of memory' } 'Drive' { if ($name) { "Drive: $name" } else { 'A drive' } } 'Background service' { "Background service: $name" } default { if ($name) { "$($g.Part): $name" } else { $g.Part } } }
        $say = switch ($lvl) { 'bad' { 'Needs attention' } 'warn' { 'Keep an eye on it' } default { 'Minor' } }
        if ($g.Count -eq 1 -and $lvl -ne 'bad') { $say = 'Happened once' }
        $class = @{ 'Graphics card' = 'DISPLAY'; 'Network' = 'NET' }[$g.Part]
        $drv = @($drivers | Where-Object { ($class -and $_.Class -eq $class) -or ($g.Name -and $_.Name -eq $g.Name) } | Sort-Object { $_.Date })[0]
        $dt = ''
        if ($drv) { $age = [math]::Floor(((Get-Date) - [datetime]::ParseExact($drv.Date, 'yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture)).TotalDays / 365.25)
            if ($age -ge 1) { $dt = "The driver for $($drv.Name) is dated $($drv.Date), about $age year$(if ($age -ne 1) { 's' }) old. Updating it is a good first step." } }
        $fix = $script:FixText[$g.Part]
        if ($g.Part -like 'App: *') { $fix = 'If it is a game, use Verify files in its launcher.', 'Update or reinstall it.', 'If many different apps crash, suspect memory rather than the apps.' }
        elseif ($g.Part -eq 'Background service') { $fix = , 'Usually harmless. If you know the app it belongs to, update or reinstall that app.' }
        $sure = if ($g.Sure -eq 'strong') { 'The log names this directly.' } else { 'This is a strong hint, not proof.' }
        if ($g.Sure -ne 'strong' -and $g.Count -lt 3) { $sure = 'This is only a hint so far.' }
        @{ Level = $lvl; Say = $say; Title = $what; Count = $g.Count; Days = $g.Days; Last = $g.Last.ToString('yyyy-MM-dd HH:mm'); Texts = @($g.Texts | Select-Object -First 5); Driver = $dt; Steps = @($fix); Sure = $sure }
    }
    $rank = @{ bad = 0; warn = 1; info = 2 }
    $cards = @($cards | Sort-Object { $rank[$_.Level] }, { - $_.Count })
    $n = @($cards | Where-Object { $_.Level -eq 'bad' }).Count
    $head = if ($n) { "$n thing$(if ($n -ne 1) { 's' }) need$(if ($n -eq 1) { 's' }) attention. Start with $($cards[0].Title)." } elseif ($cards.Count) { 'Nothing urgent. A few small things showed up.' } else { 'No problems found in the last 30 days.' }
    @{ Headline = $head; Level = $(if ($n) { 'bad' } elseif ($cards.Count) { 'warn' } else { 'good' }); Cards = $cards; Noise = $noise
        Unknown = @($unknown | Sort-Object { - $_.Count } | Select-Object -First 8 | ForEach-Object { @{ Title = "$($_.Provider), event $($_.Id)"; Count = $_.Count; Text = [string]$_.Text; Link = 'https://www.google.com/search?q=' + [uri]::EscapeDataString("$($_.Provider) event ID $($_.Id) Windows") } }) }
}
