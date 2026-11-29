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

export interface WindowsHostDefaults {
  autostart: boolean;
  repo: string;
  branch: string;
  autoUpdate: boolean;
}

export function buildHostPs1(defaults: WindowsHostDefaults): string {
  const autostartLiteral = defaults.autostart ? '$true' : '$false';
  const autoUpdateLiteral = defaults.autoUpdate ? '$true' : '$false';
  const safeRepo = (
    defaults.repo?.trim() || 'ArtemLeonidovich/Alarm-watch-UKR'
  ).replace(/'/g, "''");
  const safeBranch = (defaults.branch || 'main').replace(/'/g, "''");

  return `\uFEFF$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Port = 47821
$BaseUrl = "http://127.0.0.1:$Port/"
$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $AppDir
$DistDir = Join-Path $AppDir "dist"
$VbsPath = Join-Path $RootDir "Chronometer.vbs"
$InitFlagPath = Join-Path $AppDir "initialized.flag"
$UpdateConfigPath = Join-Path $AppDir "update-config.json"
$RegPath = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
$RegName = "ChronometerSteam"
$DefaultAutostart = ${autostartLiteral}

function Normalize-GitHubRepo([string]$RawRepo) {
    if ([string]::IsNullOrWhiteSpace($RawRepo)) { return "" }
    $trimmed = $RawRepo.Trim()
    if ($trimmed -match '^https?://(?:www\\.)?github\\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\\.git|/.*)?$') {
        return "$($Matches[1])/$($Matches[2])"
    }
    if ($trimmed -match '^([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\\.git)?$') {
        return "$($Matches[1])/$($Matches[2])"
    }
    return ""
}

function Get-UpdateConfig {
    $cfg = @{
        repo = 'ArtemLeonidovich/Alarm-watch-UKR'
        branch = '${safeBranch}'
        autoUpdate = ${autoUpdateLiteral}
        installedSha = ''
    }
    if (Test-Path $UpdateConfigPath) {
        try {
            $raw = Get-Content -Path $UpdateConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($null -ne $raw.branch -and -not [string]::IsNullOrWhiteSpace($raw.branch)) { $cfg.branch = [string]$raw.branch }
            if ($null -ne $raw.autoUpdate) { $cfg.autoUpdate = [bool]$raw.autoUpdate }
            if ($null -ne $raw.installedSha) { $cfg.installedSha = [string]$raw.installedSha }
        } catch {}
    }
    return $cfg
}

function Save-UpdateConfig($cfg) {
    $json = $cfg | ConvertTo-Json -Depth 4
    Set-Content -Path $UpdateConfigPath -Value $json -Encoding UTF8
}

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

function Invoke-GitHubCheck([string]$RawRepo, [string]$Branch) {
    $Repo = Normalize-GitHubRepo $RawRepo
    if ([string]::IsNullOrWhiteSpace($Repo)) {
        throw "Некоректний формат репозиторію GitHub. Вкажіть owner/repo або посилання."
    }
    if ([string]::IsNullOrWhiteSpace($Branch)) {
        $Branch = "main"
    }

    $headers = @{
        "User-Agent" = "Chronometer-Windows-App"
        "Accept"     = "application/vnd.github+json"
    }

    $commit = $null
    try {
        $commitUrl = "https://api.github.com/repos/$Repo/commits/$Branch"
        $commit = Invoke-RestMethod -Uri $commitUrl -Headers $headers -Method Get
    } catch {
        # Fallback: detect repository default_branch if specified branch returned 404/422
        $repoInfo = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo" -Headers $headers -Method Get
        if ($null -ne $repoInfo.default_branch -and $repoInfo.default_branch -ne $Branch) {
            $Branch = [string]$repoInfo.default_branch
            $commit = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/commits/$Branch" -Headers $headers -Method Get
        } else {
            throw
        }
    }

    $releaseTag = $null
    $releaseUrl = $null
    $hasPortableAsset = $false
    $assetDownloadUrl = $null

    try {
        $relUrl = "https://api.github.com/repos/$Repo/releases/latest"
        $rel = Invoke-RestMethod -Uri $relUrl -Headers $headers -Method Get
        if ($null -ne $rel.tag_name) {
            $releaseTag = [string]$rel.tag_name
            $releaseUrl = [string]$rel.html_url
            if ($null -ne $rel.assets) {
                foreach ($asset in @($rel.assets)) {
                    if ($asset.name -match '\\.zip$') {
                        $hasPortableAsset = $true
                        $assetDownloadUrl = [string]$asset.browser_download_url
                        break
                    }
                }
            }
        }
    } catch {}

    $sha = [string]$commit.sha
    $shortSha = if ($sha.Length -ge 7) { $sha.Substring(0, 7) } else { $sha }
    $msg = ""
    if ($null -ne $commit.commit.message) {
        $msg = ([string]$commit.commit.message -split "\`n")[0].Trim()
    }
    $date = ""
    if ($null -ne $commit.commit.committer.date) {
        $date = [string]$commit.commit.committer.date
    }

    return @{
        repo             = $Repo
        branch           = $Branch
        latestSha        = $sha
        shortSha         = $shortSha
        commitMessage    = $msg
        commitDate       = $date
        releaseTag       = $releaseTag
        releaseUrl       = $releaseUrl
        hasPortableAsset = $hasPortableAsset
        assetDownloadUrl = $assetDownloadUrl
        htmlUrl          = "https://github.com/$Repo"
    }
}

function Download-FileWithWebClient([string]$Url, [string]$OutPath) {
    $wc = New-Object System.Net.WebClient
    $wc.Headers.Add("User-Agent", "Chronometer-Windows-App")
    try {
        $wc.DownloadFile($Url, $OutPath)
    } finally {
        $wc.Dispose()
    }
}

function Apply-GitHubUpdate([string]$RawRepo, [string]$Branch) {
    $check = Invoke-GitHubCheck $RawRepo $Branch
    $Repo = $check.repo
    $Branch = $check.branch
    $downloadUrl = $check.assetDownloadUrl
    if ([string]::IsNullOrWhiteSpace($downloadUrl)) {
        $downloadUrl = "https://github.com/$Repo/archive/refs/heads/$Branch.zip"
    }

    $tempZip = Join-Path $env:TEMP ("chronometer-update-" + [Guid]::NewGuid().ToString("N") + ".zip")
    $tempExtract = Join-Path $env:TEMP ("chronometer-extract-" + [Guid]::NewGuid().ToString("N"))

    try {
        Download-FileWithWebClient $downloadUrl $tempZip
        Expand-Archive -Path $tempZip -DestinationPath $tempExtract -Force

        $sourceDist = $null
        $candidates = @(Get-ChildItem -Path $tempExtract -Filter "index.html" -Recurse -ErrorAction SilentlyContinue)
        foreach ($cand in $candidates) {
            $parentDir = $cand.DirectoryName
            if ($parentDir -match '(\\app\\dist$|\\dist$)') {
                $sourceDist = $parentDir
                break
            }
        }
        if ($null -eq $sourceDist -and $candidates.Count -gt 0) {
            foreach ($cand in $candidates) {
                $assetsSibling = Join-Path $cand.DirectoryName "assets"
                if (Test-Path $assetsSibling) {
                    $sourceDist = $cand.DirectoryName
                    break
                }
            }
        }

        # If only source code exists on GitHub, try building locally if Node.js/npm is installed
        if ($null -eq $sourceDist) {
            $pkgFiles = @(Get-ChildItem -Path $tempExtract -Filter "package.json" -Recurse -ErrorAction SilentlyContinue)
            if ($pkgFiles.Count -gt 0) {
                $projectRoot = $pkgFiles[0].DirectoryName
                $npmCmd = Get-Command "npm.cmd" -ErrorAction SilentlyContinue
                if ($null -ne $npmCmd) {
                    Push-Location $projectRoot
                    try {
                        & npm.cmd install --no-audit --no-fund | Out-Null
                        & npm.cmd run build | Out-Null
                        $builtDist = Join-Path $projectRoot "dist"
                        if (Test-Path (Join-Path $builtDist "index.html")) {
                            $sourceDist = $builtDist
                        }
                    } finally {
                        Pop-Location
                    }
                }
            }
        }

        if ($null -eq $sourceDist) {
            return @{
                updated = $false
                error   = "У репозиторії знайдено лише вихідний код без зібраної папки dist/ та без .zip-релізу. Опублікуйте Chronometer-Windows-Portable.zip у GitHub Releases або встановіть Node.js."
            }
        }

        $backupDir = Join-Path $AppDir "dist.bak"
        if (Test-Path $backupDir) { Remove-Item -Path $backupDir -Recurse -Force }
        if (Test-Path $DistDir) { Move-Item -Path $DistDir -Destination $backupDir -Force }

        New-Item -ItemType Directory -Path $DistDir -Force | Out-Null
        Copy-Item -Path (Join-Path $sourceDist "*") -Destination $DistDir -Recurse -Force

        if (Test-Path $backupDir) { Remove-Item -Path $backupDir -Recurse -Force }

        $cfg = Get-UpdateConfig
        $cfg.repo = $Repo
        $cfg.branch = $Branch
        $cfg.installedSha = $check.latestSha
        Save-UpdateConfig $cfg

        return @{
            updated      = $true
            installedSha = $check.latestSha
            shortSha     = $check.shortSha
            releaseTag   = $check.releaseTag
        }
    } finally {
        if (Test-Path $tempZip) { Remove-Item -Path $tempZip -Force -ErrorAction SilentlyContinue }
        if (Test-Path $tempExtract) { Remove-Item -Path $tempExtract -Recurse -Force -ErrorAction SilentlyContinue }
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

# Apply initial autostart & update config on very first launch
if (-not (Test-Path $InitFlagPath)) {
    if ($DefaultAutostart) {
        Set-AutostartEnabled $true
    }
    $initialCfg = Get-UpdateConfig
    Save-UpdateConfig $initialCfg
    "initialized" | Set-Content -Path $InitFlagPath -Encoding UTF8
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($BaseUrl)
try {
    $listener.Start()
} catch {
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

function Send-JsonResponse($response, [int]$statusCode, $data) {
    $json = $data | ConvertTo-Json -Depth 6 -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $response.StatusCode = $statusCode
    $response.ContentType = "application/json; charset=utf-8"
    $response.ContentLength64 = $bytes.Length
    $response.OutputStream.Write($bytes, 0, $bytes.Length)
}

$browserProc = Open-AppWindow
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
                    $cfg = Get-UpdateConfig
                    Send-JsonResponse $response 200 @{
                        isWindowsHost = $true
                        autostart     = (Get-AutostartEnabled)
                        repo          = $cfg.repo
                        branch        = $cfg.branch
                        autoUpdate    = $cfg.autoUpdate
                        installedSha  = $cfg.installedSha
                    }
                }
                elseif ($rawPath -eq "/api/windows/autostart" -and $request.HttpMethod -eq "POST") {
                    $reader = New-Object System.IO.StreamReader($request.InputStream, $request.ContentEncoding)
                    $body = $reader.ReadToEnd()
                    $reader.Close()
                    $payload = $body | ConvertFrom-Json
                    Set-AutostartEnabled ([bool]$payload.enabled)
                    Send-JsonResponse $response 200 @{
                        isWindowsHost = $true
                        autostart     = (Get-AutostartEnabled)
                    }
                }
                elseif ($rawPath -eq "/api/windows/update-config" -and $request.HttpMethod -eq "POST") {
                    $reader = New-Object System.IO.StreamReader($request.InputStream, $request.ContentEncoding)
                    $body = $reader.ReadToEnd()
                    $reader.Close()
                    $payload = $body | ConvertFrom-Json
                    $cfg = Get-UpdateConfig
                    $cfg.repo = 'ArtemLeonidovich/Alarm-watch-UKR'
                    if ($null -ne $payload.branch -and -not [string]::IsNullOrWhiteSpace($payload.branch)) { $cfg.branch = [string]$payload.branch }
                    if ($null -ne $payload.autoUpdate) { $cfg.autoUpdate = [bool]$payload.autoUpdate }
                    Save-UpdateConfig $cfg
                    Send-JsonResponse $response 200 $cfg
                }
                elseif ($rawPath -eq "/api/update/check" -and $request.HttpMethod -eq "GET") {
                    $cfg = Get-UpdateConfig
                    $qRepo = $request.QueryString["repo"]
                    $qBranch = $request.QueryString["branch"]
                    $targetRepo = if ([string]::IsNullOrWhiteSpace($qRepo)) { $cfg.repo } else { $qRepo }
                    $targetBranch = if ([string]::IsNullOrWhiteSpace($qBranch)) { $cfg.branch } else { $qBranch }
                    if ([string]::IsNullOrWhiteSpace($targetRepo)) {
                        Send-JsonResponse $response 400 @{ error = "Репозиторій GitHub не вказано." }
                    } else {
                        try {
                            $info = Invoke-GitHubCheck $targetRepo $targetBranch
                            Send-JsonResponse $response 200 $info
                        } catch {
                            $detail = $_.Exception.Message
                            Send-JsonResponse $response 502 @{ error = "Не вдалося перевірити репозиторій на GitHub: $detail" }
                        }
                    }
                }
                elseif ($rawPath -eq "/api/windows/update" -and $request.HttpMethod -eq "POST") {
                    $reader = New-Object System.IO.StreamReader($request.InputStream, $request.ContentEncoding)
                    $body = $reader.ReadToEnd()
                    $reader.Close()
                    $payload = if ([string]::IsNullOrWhiteSpace($body)) { @{} } else { $body | ConvertFrom-Json }
                    $cfg = Get-UpdateConfig
                    $targetRepo = if ($null -ne $payload.repo -and -not [string]::IsNullOrWhiteSpace($payload.repo)) { [string]$payload.repo } else { $cfg.repo }
                    $targetBranch = if ($null -ne $payload.branch -and -not [string]::IsNullOrWhiteSpace($payload.branch)) { [string]$payload.branch } else { $cfg.branch }
                    if ([string]::IsNullOrWhiteSpace($targetRepo)) {
                        Send-JsonResponse $response 400 @{ updated = $false; error = "Репозиторій GitHub не вказано." }
                    } else {
                        try {
                            $result = Apply-GitHubUpdate $targetRepo $targetBranch
                            $code = if ($result.updated) { 200 } else { 422 }
                            Send-JsonResponse $response $code $result
                        } catch {
                            $detail = $_.Exception.Message
                            Send-JsonResponse $response 502 @{ updated = $false; error = "Помилка завантаження оновлення з GitHub: $detail" }
                        }
                    }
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
- Перемикач «Автоматичний запуск із Windows» доступний безпосередньо всередині інтерфейсу програми.
- При ввімкненні запис додається до автозавантаження поточного користувача Windows (HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run), права адміністратора не потрібні.

ОНОВЛЕННЯ З GITHUB:
- Офіційний репозиторій оновлень зафіксовано: https://github.com/ArtemLeonidovich/Alarm-watch-UKR (гілка за замовчуванням: main).
- Програма підтримує оновлення як із готового .zip-архіву в GitHub Releases, так і зібраної папки dist/ у репозиторії (або автоматичну збірку з вихідного коду, якщо встановлено Node.js).
`;
}
