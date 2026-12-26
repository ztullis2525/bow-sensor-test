# PC Optimizer. Start it with "Start PC Optimizer.cmd".
param([switch]$Demo, [switch]$WeeklyCheck, [int]$Pace = 700)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$State = [hashtable]::Synchronized(@{
    Phase = 'idle'; JobMode = ''; Step = ''; Steps = @(); Log = [Collections.ArrayList]::Synchronized((New-Object Collections.ArrayList)); Error = ''
    Specs = @(); Findings = @(); Passed = @(); Events = $null; Storage = $null; Upgrades = @(); Links = @(); Play = $null; Games = @(); Guide = $null; Undo = @(); Prompt = $null; Answer = ''; Monitor = $null; NeedRestart = $false
    BitLocker = $false; BitLockerKnown = $false; Quit = $false; IsDemo = [bool]$Demo; Pace = $Pace; Demo = $null; Weekly = $false; BiosRestart = $false
})
$libs = @('Windows.ps1', 'Core.ps1', 'Diagnose.ps1', 'Events.ps1', 'Advisor.ps1', 'Bios.ps1') | ForEach-Object { Join-Path (Join-Path $root 'lib') $_ }
if ($Demo) { $libs += Join-Path (Join-Path $root 'lib') 'Demo.ps1' }
foreach ($l in $libs) { . $l }

if ($WeeklyCheck) {
    Invoke-Job 'scan' ''
    $n = @($State.Steps | Where-Object { $_.Status -eq 'found' }).Count + @($State.Findings | Where-Object { $_.Level -eq 'bad' }).Count
    if ($n) { Show-Popup "Your weekly check found $n thing(s) worth fixing. Nothing was changed. Open PC Optimizer to see them." }
    return
}

function Start-Worker([string]$Command, [object[]]$Arguments) {
    $rs = [runspacefactory]::CreateRunspace(); $rs.Open()
    $rs.SessionStateProxy.SetVariable('State', $State)
    $ps = [powershell]::Create(); $ps.Runspace = $rs
    [void]$ps.AddScript('param($libs, $cmd, $cmdArgs) $ErrorActionPreference = "Stop"; foreach ($l in $libs) { . $l }; & $cmd @cmdArgs').AddArgument($libs).AddArgument($Command).AddArgument($Arguments)
    @{ Ps = $ps; Handle = $ps.BeginInvoke() }
}
function Send-Reply($Ctx, [int]$Code, [string]$Type, [byte[]]$Bytes) {
    $r = $Ctx.Response
    $r.StatusCode = $Code; $r.ContentType = $Type
    $r.Headers['Cache-Control'] = 'no-store'; $r.Headers['X-Content-Type-Options'] = 'nosniff'; $r.Headers['Referrer-Policy'] = 'no-referrer'
    $r.Headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    $r.ContentLength64 = $Bytes.Length; $r.OutputStream.Write($Bytes, 0, $Bytes.Length); $r.Close()
}
function Send-Json($Ctx, [int]$Code, $Data) { Send-Reply $Ctx $Code 'application/json; charset=utf-8' ([Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $Data -Depth 8 -Compress))) }

$mutex = $null; $listener = $null
try {
    if (-not $Demo) {
        $id = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
        if (-not $id.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Please open it with "Start PC Optimizer" and choose Yes when Windows asks.' }
        $created = $false
        $mutex = New-Object Threading.Mutex($true, 'Global\PCOptimizerApp', [ref]$created)
        if (-not $created) { throw 'PC Optimizer is already open. If you just closed its window, wait three minutes and try again.' }
    }
    Initialize-DataDir
    Update-UndoList
    $State.Weekly = Test-Weekly

    # The page and this script share a secret, so no other web page can press these buttons.
    $bytes = New-Object byte[] 32; $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($bytes)
    $token = -join ($bytes | ForEach-Object { $_.ToString('x2') })
    for ($try = 0; $try -lt 20 -and -not $listener; $try++) {
        $port = Get-Random -Minimum 20000 -Maximum 48000
        $l = New-Object Net.HttpListener; $l.Prefixes.Add("http://localhost:$port/")
        try { $l.Start(); $listener = $l } catch { $l.Close() }
    }
    if (-not $listener) { throw 'Windows would not let the app open its window.' }
    $origin = "http://localhost:$port"
    $monitor = Start-Worker 'Invoke-Monitor' @()
    $job = Start-Worker 'Read-Pc' @()
    Open-App "$origin/#$token"
    $seen = Get-Date
    while (-not $State.Quit) {
        $busy = -not $job.Handle.IsCompleted
        $wait = $listener.GetContextAsync()
        while (-not $wait.Wait(500)) {
            $busy = -not $job.Handle.IsCompleted
            if (-not $busy -and ((Get-Date) - $seen).TotalSeconds -gt 180) { $State.Quit = $true; break }
        }
        if ($State.Quit) { break }
        $ctx = $wait.Result; $q = $ctx.Request
        try {
            $path = $q.Url.AbsolutePath
            if ($q.Headers['Host'] -ne "localhost:$port") { Send-Json $ctx 403 @{ Error = 'No' }; continue }
            if ($path -eq '/' -and $q.HttpMethod -eq 'GET') { Send-Reply $ctx 200 'text/html; charset=utf-8' ([IO.File]::ReadAllBytes((Join-Path (Join-Path $root 'ui') 'index.html'))); continue }
            $o = $q.Headers['Origin']
            if ($q.Headers['X-Token'] -cne $token -or ($o -and $o -ne $origin)) { Send-Json $ctx 403 @{ Error = 'No' }; continue }
            $seen = Get-Date
            $busy = -not $job.Handle.IsCompleted
            if ($path -eq '/api/state' -and $q.HttpMethod -eq 'GET') {
                $out = @{ Busy = $busy; Log = @($State.Log.ToArray()) }
                foreach ($k in 'Phase', 'JobMode', 'Step', 'Steps', 'Error', 'Specs', 'Findings', 'Passed', 'Events', 'Storage', 'Upgrades', 'Links', 'Play', 'Guide', 'Undo', 'Prompt', 'Monitor', 'NeedRestart', 'BitLocker', 'BitLockerKnown', 'IsDemo', 'Weekly', 'BiosRestart') { $out[$k] = $State[$k] }
                Send-Json $ctx 200 $out; continue
            }
            if ($q.HttpMethod -ne 'POST' -or $q.ContentLength64 -gt 4096) { Send-Json $ctx 404 @{ Error = 'Not found' }; continue }
            $body = (New-Object IO.StreamReader($q.InputStream, [Text.Encoding]::UTF8)).ReadToEnd() | ConvertFrom-Json
            if ($path -eq '/api/answer') { $State.Answer = [string]$body.answer; Send-Json $ctx 200 @{ Ok = $true }; continue }
            if ($path -eq '/api/bios-cancel') { Stop-BiosRestart; $State.BiosRestart = $false; Send-Json $ctx 200 @{ Ok = $true }; continue }
            if ($busy) { Send-Json $ctx 409 @{ Error = 'Still working. Please wait for it to finish.' }; continue }
            if ($path -eq '/api/start' -and [string]$body.mode -cin 'deep', 'quick', 'scan', 'undo') {
                $State.Phase = 'working'; $job.Ps.Dispose()
                $job = Start-Worker 'Invoke-Job' @([string]$body.mode, [string]$body.fix)
            } elseif ($path -eq '/api/weekly') { Set-Weekly ([bool]$body.on) $PSCommandPath; $State.Weekly = Test-Weekly }
            elseif ($path -eq '/api/bios') { Restart-ToBios $State.BitLocker; $State.BiosRestart = $true }
            elseif ($path -eq '/api/quit') { $State.Quit = $true }
            else { Send-Json $ctx 404 @{ Error = 'Not found' }; continue }
            Send-Json $ctx 200 @{ Ok = $true }
        } catch { try { Send-Json $ctx 500 @{ Error = [string]$_.Exception.Message } } catch { $ctx.Response.Abort() } }
    }
} catch {
    Show-Popup "PC Optimizer could not start. Nothing was changed.`n`n$($_.Exception.Message)"
} finally {
    $State.Quit = $true
    if ($listener) { $listener.Close() }
    if ($mutex) { $mutex.Dispose() }
}
