# BIOS and overclocking guide, built from the detected motherboard, processor, memory and graphics card.
# Menu names move between BIOS versions, so every path is given as "look for", with a manual link.

function Get-BoardInfo($F) {
    $m = "$($F.BoardMaker) $($F.Maker)"
    $xmp = 'XMP'; if ($F.Cpu -match 'Ryzen') { $xmp = if ($F.RamType -eq 'DDR5') { 'EXPO' } elseif ($m -match 'ASUS') { 'DOCP' } else { 'XMP or A-XMP' } }
    if ($F.Laptop -or "$($F.Maker)" -match 'Dell|Alienware|HP|Hewlett|Lenovo|Acer') {
        $k = 'F2 or Delete'
        if ($F.Maker -match 'HP|Hewlett') { $k = 'F10 (or Esc, then F10)' } elseif ($F.Maker -match 'Lenovo') { $k = 'F1 or F2' } elseif ($F.Maker -match 'Dell|Alienware') { $k = 'F2' }
        return @{ Brand = [string]$F.Maker; Site = ''; Key = $k; Locked = $true; Xmp = $xmp; Mem = 'Look for Memory, Performance or Overclocking. Many ready-built PCs do not offer it.'; Bar = 'Look for Advanced, then Resizable BAR.'; Pbo = 'Usually not offered.'; Mult = 'Usually not offered.'; Fan = 'Look for Thermal or Fan Control.'; Save = 'Usually F10. The screen shows the key.' }
    }
    if ($m -match 'ASUS') { return @{ Brand = 'ASUS'; Site = 'asus.com'; Key = 'Delete or F2'; Xmp = $xmp; First = 'Press F7 for Advanced Mode.'
        Mem = "Ai Tweaker (Extreme Tweaker on ROG boards) > Ai Overclock Tuner > choose $xmp I"; Bar = 'The ReSize BAR button at the top, or Advanced > PCI Subsystem Settings > turn on Above 4G Decoding, then Re-Size BAR Support'
        Pbo = 'Ai Tweaker or Extreme Tweaker > Precision Boost Overdrive'; Mult = 'Ai Tweaker > CPU Core Ratio'; Fan = 'Press F6 for Q-Fan Control'; Save = 'F10' } }
    if ($m -match 'Micro-Star|\bMSI\b') { return @{ Brand = 'MSI'; Site = 'msi.com'; Key = 'Delete'; Xmp = $xmp; First = 'Press F7 for Advanced Mode if you cannot see an option.'
        Mem = "The $xmp button at the top of the first screen > Profile 1"; Bar = 'Settings > Advanced > PCIe Sub-system Settings > Re-Size BAR Support'
        Pbo = 'OC > Advanced CPU Configuration > AMD Overclocking > Precision Boost Overdrive'; Mult = 'OC > CPU Ratio'; Fan = 'Hardware Monitor'; Save = 'F10' } }
    if ($m -match 'Gigabyte|AORUS') { return @{ Brand = 'Gigabyte'; Site = 'gigabyte.com'; Key = 'Delete'; Xmp = $xmp; First = 'Press F2 for Advanced Mode.'
        Mem = 'Tweaker > Extreme Memory Profile (X.M.P.) or XMP/EXPO Profile > Profile 1'; Bar = 'Settings > IO Ports > turn on Above 4G Decoding, then Re-Size BAR Support'
        Pbo = 'Tweaker > Advanced CPU Settings > Precision Boost Overdrive'; Mult = 'Tweaker > CPU Clock Ratio'; Fan = 'Press F6 for Smart Fan'; Save = 'F10' } }
    if ($m -match 'ASRock') { return @{ Brand = 'ASRock'; Site = 'asrock.com'; Key = 'F2 or Delete'; Xmp = $xmp; First = 'Press F6 for Advanced Mode.'
        Mem = 'OC Tweaker > Load XMP Setting, or DRAM Profile Configuration > Profile 1'; Bar = 'Advanced > PCI Configuration > turn on Above 4G Decoding, then Re-Size BAR Support'
        Pbo = 'OC Tweaker or Advanced > AMD Overclocking > Precision Boost Overdrive'; Mult = 'OC Tweaker > CPU Configuration > CPU Ratio'; Fan = 'H/W Monitor'; Save = 'F10' } }
    @{ Brand = [string]$F.BoardMaker; Site = ''; Key = 'Delete or F2'; Xmp = $xmp; Mem = "Look for $xmp or Memory Profile, often under OC, Tweaker or Advanced"; Bar = 'Look for Above 4G Decoding and Re-Size BAR under Advanced or PCI settings'; Pbo = 'Look for Precision Boost Overdrive'; Mult = 'Look for CPU Ratio'; Fan = 'Look for Fan Control or Hardware Monitor'; Save = 'Usually F10' }
}

function Get-CpuInfo($F) {
    $c = @{ Kind = 'other'; Gen = 0; K = $false; X3D = ($F.Cpu -match 'X3D'); Model = 0; Fragile = $false }
    if ($F.Cpu -match 'Ryzen.*?\b(\d{4})(\w*)') { $c.Kind = 'amd'; $c.Model = [int]$Matches[1]; $c.Gen = [math]::Floor($c.Model / 1000) }
    elseif ($F.Cpu -match 'Core.*?i([3579])-(\d{4,5})(\w*)') {
        $tier = [int]$Matches[1]; $num = [int]$Matches[2]; $suf = $Matches[3]
        $c.Kind = 'intel'; $c.Model = $num; $c.Gen = [math]::Floor($num / 1000); $c.K = $suf -match '^K'
        $c.Fragile = (-not $F.Laptop) -and $c.Gen -in 13, 14 -and ($tier -ge 7 -or ($num -in 13600, 14600 -and $c.K))
    } elseif ($F.Cpu -match 'Core.*?Ultra \d (\d{3})(\w*)') { $c.Kind = 'intel'; $c.Gen = 15; $c.K = $Matches[2] -match '^K' }
    $c
}

function Get-BiosGuide($F) {
    $b = Get-BoardInfo $F; $c = Get-CpuInfo $F
    $chip = ''; if ($F.Board -match '(X870E?|X670E?|B650E?|[XBAHZ]\d{3})(?!\d)') { $chip = $Matches[1] }
    $cards = @(); $notes = @()
    $card = { param($lvl, $tag, $t, $why, $steps, $tip) @{ Level = $lvl; Tag = $tag; Title = $t; Why = $why; Steps = @($steps); Tip = $tip } }

    # Safety first: BIOS age problems that matter before anything else.
    if ($c.Fragile) {
        $fixed = $F.Microcode -ge 0x12B -and $F.Microcode -lt 0x200; $old = $F.Microcode -ge 0x100 -and $F.Microcode -lt 0x12B
        $txt = 'Some 13th and 14th gen Intel chips can be damaged over time by too much voltage. BIOS updates from late 2024 on contain the fix.'
        if ($fixed) { $cards += & $card 'good' 'Done' 'Your Intel chip has the safety fix' $txt @('Keep the Intel Default Settings profile. Avoid overclocking this processor.') '' }
        else { $s = if ($old) { 'needed' } else { 'check' }; $cards += & $card 'bad' 'Do this first' "Intel safety BIOS update: $s" $txt @('Open the manual link above and find the BIOS downloads for your exact motherboard.', 'Install the newest version, following its instructions. Have your BitLocker recovery key ready if your drive is encrypted, and do not let the PC lose power.', 'Then choose Intel Default Settings in the BIOS.') 'Crashes in games are a common sign of this problem. Intel extended the warranty on affected boxed chips.' }
    }
    if (-not $F.Laptop -and $F.RamType -eq 'DDR5' -and $c.Kind -eq 'amd' -and $c.Gen -in 7, 8, 9 -and $F.BiosDate -and $F.BiosDate -lt '2023-06-01') {
        $cards += & $card 'bad' 'Do this first' 'Update your BIOS before turning on fast memory' "Yours is from $($F.BiosDate). Early BIOS versions for this platform could feed the processor too much voltage when EXPO was on. Later ones cap it." @('Open the manual link above and find the BIOS downloads for your exact motherboard.', 'Install the newest version, following its instructions. Have your BitLocker recovery key ready if your drive is encrypted, and do not let the PC lose power.') ''
    }

    # Memory
    if ($b.Locked -and -not $F.RamSlow) { $notes += 'Ready-built PCs and laptops hide most of these options. If you cannot find one, your PC does not offer it, and that is normal.' }
    if ($F.RamSlow) {
        $tip = 'If Windows becomes unstable, turn this off again or pick a slower memory speed.'
        if ($F.RamType -eq 'DDR5') { $tip = 'The first start can show a black screen for several minutes while memory is tested. Do not switch it off. ' + $tip }
        if (@($F.Ram).Count -ge 4) { $tip += ' With four sticks, the full speed may not be possible.' }
        if ($chip -match '^(H610|H510|H410|B460|H470|H310|B360|B365|H370|H810)$') { $tip += " Your $chip motherboard may limit memory speed below the kit's rating." }
        $cards += & $card 'warn' 'Best free speed-up' "Turn on $($b.Xmp)" "Your memory runs at $($F.RamRunning) but is built for $($F.RamRated)." @($b.Mem, "Save and restart: $($b.Save)") $tip
    } elseif ($F.RamRunning) { $cards += & $card 'good' 'Done' 'Memory speed looks right' "Running at $($F.RamRunning)." @() '' }

    # Resizable BAR
    $g = $F.Dgpu
    $barGpu = $g -and ($g.Name -match 'RTX\s?[3-9]0\d\d|RX\s?[6-9]\d{3}|Arc.*[AB]\d{3}')
    $barCpu = ($c.Kind -eq 'amd' -and ($c.Gen -ge 5 -or ($c.Gen -in 3, 4 -and $F.Cpu -notmatch '\dG'))) -or ($c.Kind -eq 'intel' -and $c.Gen -ge 10)
    if ($barGpu -and $barCpu -and -not $F.Laptop) {
        $on = $F.BarMB -gt 0 -and $F.Nvidia -and $F.BarMB -ge ($F.Nvidia.VramTotal * 0.9)
        if ($on) { $cards += & $card 'good' 'Done' 'Resizable BAR is already on' 'The processor can use all of your graphics memory at once.' @() '' }
        else {
            $lead = if ($F.BarMB) { 'It is off now.' } else { 'This app cannot read whether it is on for your card, so check.' }
            $cards += & $card 'warn' 'Easy win' 'Turn on Resizable BAR' "$lead It lets the processor use all of your graphics memory at once. Some games gain a few percent, and Intel Arc cards need it." @($b.Bar, "Save and restart: $($b.Save)") 'If there is a CSM option, it must be off. If Windows then will not start, turn CSM back on.'
        }
    }
    if (-not $F.Laptop) { $cards += & $card 'info' 'Quieter and cooler' 'Set a sensible fan curve' 'A cooler PC holds its top speed for longer.' @($b.Fan, 'Choose Standard, or have case and processor fans reach about 70% speed at 70 C.') 'Never set the processor fan or water pump to Silent or Off.' }

    # Overclocking
    $oc = @()
    if ($F.Laptop) { $oc += & $card 'info' 'Skip' 'Processor overclocking' 'Laptops are limited by heat, so overclocking usually makes them slower. Raise the back slightly, clean the vents, and use the maker''s Performance mode when plugged in.' @() '' }
    elseif ($c.Fragile) { $oc += & $card 'bad' 'Not advised' 'Processor overclocking' 'This Intel generation is already pushed to its limit and has known voltage problems. The safe choice is to leave it on Intel Default Settings.' @() '' }
    elseif ($c.Kind -eq 'amd') {
        if ($c.Gen -eq 5 -and $c.X3D) { $oc += & $card 'info' 'Skip' 'Processor overclocking' 'AMD locks this chip because its extra cache is sensitive to voltage. It is already excellent for games.' @() '' }
        elseif ($chip -match '^(A320|A520|A620|B840)$') { $oc += & $card 'info' 'Not supported' 'Processor overclocking' "The $chip chipset does not support processor overclocking. Memory profiles can still work." @() '' }
        elseif ($c.Gen -ge 5) {
            $oc += & $card 'warn' 'Intermediate' 'Curve Optimizer: same speed, less voltage' 'This lowers voltage so the chip runs cooler and boosts higher by itself. It is a better choice than old-style overclocking on Ryzen.' @($b.Pbo, 'Set Precision Boost Overdrive to Advanced, then open Curve Optimizer.', 'Choose All Cores, Negative, and start at 10.', 'Test for a few days. If stable, try 15, then 20. Go back 5 at the first crash.') 'Every chip is different. Crashes when the PC is idle also mean the number is too high.'
        } else { $oc += & $card 'info' 'Small gain' 'Precision Boost Overdrive' 'Gives an older Ryzen a little more room to boost, for more heat. Fast memory usually helps more.' @($b.Pbo, 'Set it to Enabled, if your board offers it.') 'Only worth it with a good cooler.' }
    } elseif ($c.Kind -eq 'intel') {
        if ($c.K -and $chip -match '^Z') { $oc += & $card 'warn' 'Advanced' 'Raise the processor speed a little' "Your K-series chip on a $chip board can be overclocked." @($b.Mult, 'Raise the all-core speed by 1 step (100 MHz) and leave voltage on Auto.', 'Test, then repeat. Stop at the first crash, or if it goes over 90 C, and go back one step.') 'Gains in games are often under 5%. Do not type in voltages unless you know the limits for your chip.' }
        else { $oc += & $card 'info' 'Not supported' 'Processor overclocking' 'This needs both an Intel K-series processor and a Z-series motherboard. Fast memory is your best BIOS upgrade.' @() '' }
    }
    if ($g -and -not $F.Laptop) {
        if ($g.Vendor -eq 'NVIDIA') { $s = @('Open the NVIDIA App (free from nvidia.com).', 'Go to System > Performance and turn on Automatic Tuning.', 'Leave the PC alone until it finishes.') }
        elseif ($g.Vendor -eq 'AMD') { $s = @('Open AMD Software: Adrenalin Edition.', 'Go to Performance > Tuning.', 'Choose Undervolt GPU for cooler and quieter, or Overclock GPU for speed. Use one, not both.') }
        else { $s = @('Open Intel Graphics Software.', 'Go to Performance and raise the power limit slightly.') }
        $oc += & $card 'warn' 'Easiest overclock' "Tune your $($g.Name)" 'For games this usually gives more than overclocking the processor, and it needs no BIOS changes.' $s 'If a game crashes or shows strange colors, set it back to default.'
    }

    $url = ''
    $q = "$($b.Brand) $(if ($b.Locked) { $F.Model } else { $F.Board }) BIOS update manual"; if ($b.Site) { $q += " site:$($b.Site)" }
    $url = 'https://www.google.com/search?q=' + [uri]::EscapeDataString($q)
    @{
        Board = "$($b.Brand) $(if ($b.Locked) { $F.Model } else { $F.Board })".Trim(); Chipset = $chip; Key = $b.Key; First = [string]$b.First; ManualUrl = $url; Notes = @($notes); Cards = @($cards); Overclock = @($oc)
        Rules = @('Change one thing at a time, then use the PC normally before changing the next.', 'Take a phone photo of each screen before you change it.', 'Never raise voltages by hand to chase speed.', 'Overclocking, including XMP and EXPO, may not be covered by warranty.')
        Rescue = @('Wait. After a memory change, a black screen can last several minutes.', 'Turn the PC off, wait 10 seconds, and start it again. Many boards undo a bad setting by themselves after a few tries.', 'Still stuck? Reset the BIOS: switch off and unplug the PC, then follow "Clear CMOS" in the motherboard manual.')
    }
}
