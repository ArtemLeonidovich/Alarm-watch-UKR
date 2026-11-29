export function buildChronometerVbs(): string {
  return [
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    'Set shell = CreateObject("WScript.Shell")',
    'baseDir = fso.GetParentFolderName(WScript.ScriptFullName)',
    'psScript = fso.BuildPath(baseDir, "app\\host.ps1")',
    'cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & psScript & """"',
    'shell.Run cmd, 0, False',
    '',
  ].join('\r\n');
}

export function buildStartCmd(): string {
  return [
    '@echo off',
    'setlocal',
    'set "BASE_DIR=%~dp0"',
    'wscript.exe "%BASE_DIR%Chronometer.vbs"',
    'endlocal',
    '',
  ].join('\r\n');
}

export function buildHostPs1(defaultAutostart: boolean): string {
  const autostartLiteral = defaultAutostart ? '$true' : '$false';
  return `\uFEFF$ErrorActionPreference = "Stop"

$Port = 47821
$BaseUrl = "http://127.0.0.1:$Port/"
$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $AppDir
$DistDir = Join-Path $AppDir "dist"
$VbsPath = Join-Path $RootDir "Chronometer.vbs"
$InitFlagPath = Join-Path $AppDir "initialized.flag"
$RegPath = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
$RegName = "ChronometerSteam"
$DefaultAutostart = ${autostartLiteral}

function Get-AutostartEnabled {
    try {
        $prop = Get-ItemProperty -Path $RegPath -Name $RegName -ErrorAction SilentlyContinue
        return ($null -ne $prop -and -not [string]::IsNullOrWhiteSpace($prop.$RegName))
    } catch {
        return $false
    }
}

function Set-AutostartEnabled([bool]$Enable) {
    if ($Enable) {
        if (-not (Test-Path $RegPath)) {
            New-Item -Path $RegPath -Force | Out-Null
        }
        $cmdValue = 'wscript.exe "' + $VbsPath + '"'
        Set-ItemProperty -Path $RegPath -Name $RegName -Value $cmdValue -Force
    } else {
        if (Test-Path $RegPath) {
            Remove-ItemProperty -Path $RegPath -Name $RegName -ErrorAction SilentlyContinue
        }
    }
}

function Find-BrowserExecutable {
    $candidates = @(
        "$env:ProgramFiles (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        "$env:ProgramFiles\\Microsoft\\Edge\\Application\\msedge.exe",
        "$env:LocalAppData\\Microsoft\\Edge\\Application\\msedge.exe",
        "$env:ProgramFiles\\Google\\Chrome\\Application\\chrome.exe",
        "$env:ProgramFiles (x86)\\Google\\Chrome\\Application\\chrome.exe",
        "$env:LocalAppData\\Google\\Chrome\\Application\\chrome.exe"
    )
    foreach ($path in $candidates) {
        if (Test-Path $path) {
            return $path
        }
    }
    return $null
}

function Open-AppWindow {
    $browser = Find-BrowserExecutable
    $profileDir = Join-Path $env:LocalAppData "ChronometerSteam"
    if ($null -ne $browser) {
        $args = @(
            "--app=$BaseUrl",
            "--user-data-dir=""$profileDir""",
            "--window-size=1220,840",
            "--no-first-run",
            "--no-default-browser-check"
        )
        return Start-Process -FilePath $browser -ArgumentList $args -PassThru
    } else {
        Start-Process $BaseUrl
        return $null
    }
}

# Apply initial autostart preference on very first launch if requested
if (-not (Test-Path $InitFlagPath)) {
    if ($DefaultAutostart) {
        Set-AutostartEnabled $true
    }
    "initialized" | Set-Content -Path $InitFlagPath -Encoding UTF8
}

# Check if another instance is already serving on this port
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($BaseUrl)
try {
    $listener.Start()
} catch {
    # Already running: just open/focus the app window and exit
    Open-AppWindow | Out-Null
    exit 0
}

$mimeTypes = @{
    ".html" = "text/html; charset=utf-8"
    ".js"   = "application/javascript; charset=utf-8"
    ".mjs"  = "application/javascript; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".json" = "application/json; charset=utf-8"
    ".svg"  = "image/svg+xml"
    ".png"  = "image/png"
    ".jpg"  = "image/jpeg"
    ".jpeg" = "image/jpeg"
    ".ico"  = "image/x-icon"
    ".woff" = "font/woff"
    ".woff2"= "font/woff2"
    ".txt"  = "text/plain; charset=utf-8"
}

$browserProc = Open-AppWindow

# Run HTTP loop on background runspace or non-blocking async pattern
$asyncResult = $listener.BeginGetContext($null, $null)
$lastHeartbeat = [DateTime]::UtcNow

try {
    while ($listener.IsListening) {
        if ($asyncResult.AsyncWaitHandle.WaitOne(250)) {
            $context = $null
            try {
                $context = $listener.EndGetContext($asyncResult)
            } catch {
                break
            }
            $asyncResult = $listener.BeginGetContext($null, $null)

            $request = $context.Request
            $response = $context.Response
            $rawPath = $request.Url.AbsolutePath
            $lastHeartbeat = [DateTime]::UtcNow

            try {
                if ($rawPath -eq "/api/windows/status" -and $request.HttpMethod -eq "GET") {
                    $enabled = Get-AutostartEnabled
                    $json = @{
                        isWindowsHost = $true
                        autostart = $enabled
                    } | ConvertTo-Json -Compress
                    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
                    $response.StatusCode = 200
                    $response.ContentType = "application/json; charset=utf-8"
                    $response.ContentLength64 = $bytes.Length
                    $response.OutputStream.Write($bytes, 0, $bytes.Length)
                }
                elseif ($rawPath -eq "/api/windows/autostart" -and $request.HttpMethod -eq "POST") {
                    $reader = New-Object System.IO.StreamReader($request.InputStream, $request.ContentEncoding)
                    $body = $reader.ReadToEnd()
                    $reader.Close()
                    $payload = $body | ConvertFrom-Json
                    $wantEnabled = [bool]$payload.enabled
                    Set-AutostartEnabled $wantEnabled
                    $actual = Get-AutostartEnabled
                    $json = @{
                        isWindowsHost = $true
                        autostart = $actual
                    } | ConvertTo-Json -Compress
                    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
                    $response.StatusCode = 200
                    $response.ContentType = "application/json; charset=utf-8"
                    $response.ContentLength64 = $bytes.Length
                    $response.OutputStream.Write($bytes, 0, $bytes.Length)
                }
                else {
                    $relPath = $rawPath.TrimStart('/') -replace '/', '\\'
                    if ([string]::IsNullOrWhiteSpace($relPath)) {
                        $relPath = "index.html"
                    }
                    $fullPath = [System.IO.Path]::GetFullPath((Join-Path $DistDir $relPath))
                    $distRoot = [System.IO.Path]::GetFullPath($DistDir)
                    if (-not $fullPath.StartsWith($distRoot, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $fullPath -PathType Leaf)) {
                        $fullPath = Join-Path $DistDir "index.html"
                    }
                    $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
                    $contentType = $mimeTypes[$ext]
                    if ([string]::IsNullOrWhiteSpace($contentType)) {
                        $contentType = "application/octet-stream"
                    }
                    $bytes = [System.IO.File]::ReadAllBytes($fullPath)
                    $response.StatusCode = 200
                    $response.ContentType = $contentType
                    $response.ContentLength64 = $bytes.Length
                    $response.OutputStream.Write($bytes, 0, $bytes.Length)
                }
            } catch {
                $response.StatusCode = 500
            } finally {
                $response.OutputStream.Close()
            }
        }

        if ($null -ne $browserProc -and $browserProc.HasExited) {
            # Give a brief 1.5s grace period in case a child process took over
            if (([DateTime]::UtcNow - $lastHeartbeat).TotalSeconds -gt 2) {
                break
            }
        }
    }
} finally {
    if ($listener.IsListening) {
        $listener.Stop()
    }
    $listener.Close()
}
`;
}

export function buildReadmeUa(): string {
  return `\uFEFFХРОНОМЕТР — ПОРТАТИВНА ПРОГРАМА ДЛЯ WINDOWS (БЕЗ ВСТАНОВЛЕННЯ)
==================================================================

ЯК ЗАПУСТИТИ:
1. Розпакуйте цей ZIP-архів у будь-яку зручну папку (наприклад, на Робочий стіл або флешку).
2. Двічі натисніть файл Chronometer.vbs (або Start-Chronometer.cmd).
3. Програма відкриється в окремому вікні без інсталяції та інтернету.

АВТОЗАПУСК ІЗ WINDOWS:
- Перемикач «Запускати разом із Windows» доступний безпосередньо всередині інтерфейсу програми у блоці «Програма для Windows».
- При ввімкненні запис додається до автозавантаження поточного користувача Windows (HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run), права адміністратора не потрібні.
- Якщо ви перемістите папку з програмою в інше місце, просто вимкніть і знову увімкніть автозапуск у програмі, щоб оновити шлях.
`;
}
