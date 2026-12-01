import { APP_VERSION } from '../version.ts';

export interface WindowsHostDefaults {
  autostart: boolean;
  repo: string;
  branch: string;
  autoUpdate: boolean;
  appVersion?: string;
}

export function buildShellConfigJson(): string {
  return JSON.stringify(
    {
      frameless: true,
      decorations: false,
      titleBarStyle: 'hidden',
      useWebView2: true,
      allowBrowserFallback: false,
      resizable: true,
      startCentered: true,
    },
    null,
    2
  );
}

export function buildHostPs1(defaults: WindowsHostDefaults): string {
  const autostartLiteral = defaults.autostart ? '$true' : '$false';
  const autoUpdateLiteral = defaults.autoUpdate ? '$true' : '$false';
  const safeBranch = (defaults.branch || 'main').replace(/'/g, "''");
  const safeAppVersion = /^\d+\.\d+\.\d+$/.test((defaults.appVersion || '').trim())
    ? defaults.appVersion!.trim()
    : APP_VERSION;

  return `\uFEFF$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

if ([System.Threading.Thread]::CurrentThread.GetApartmentState() -ne [System.Threading.ApartmentState]::STA) {
    $selfScript = $MyInvocation.MyCommand.Path
    if (-not [string]::IsNullOrWhiteSpace($selfScript)) {
        Start-Process -FilePath "powershell.exe" -ArgumentList @("-STA", "-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", ('"' + $selfScript + '"')) | Out-Null
        exit 0
    }
}

$Port = 47821
$BaseUrl = "http://127.0.0.1:$Port/"
$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $AppDir
$DistDir = Join-Path $AppDir "dist"
$ExePath = Join-Path $RootDir "TimeCore.exe"
$InitFlagPath = Join-Path $AppDir "initialized.flag"
$UpdateConfigPath = Join-Path $AppDir "update-config.json"
$ShellConfigPath = Join-Path $AppDir "shell-config.json"
$RegPath = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
$RegName = "TimeCoreApp"
$LegacyRegName = "ChronometerSteam"
$DefaultAutostart = ${autostartLiteral}

$script:ShellConfig = @{
    frameless            = $true
    decorations          = $false
    titleBarStyle        = "hidden"
    useWebView2          = $true
    allowBrowserFallback = $false
    resizable            = $true
    startCentered        = $true
}
if (Test-Path $ShellConfigPath -PathType Leaf) {
    try {
        $rawShellCfg = Get-Content -Path $ShellConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($null -ne $rawShellCfg.frameless) { $script:ShellConfig.frameless = [bool]$rawShellCfg.frameless }
        if ($null -ne $rawShellCfg.decorations) { $script:ShellConfig.decorations = [bool]$rawShellCfg.decorations }
        if ($null -ne $rawShellCfg.resizable) { $script:ShellConfig.resizable = [bool]$rawShellCfg.resizable }
    } catch {}
} else {
    try { ($script:ShellConfig | ConvertTo-Json -Depth 4) | Set-Content -Path $ShellConfigPath -Encoding UTF8 } catch {}
}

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

function Step-AppVersion([string]$CurrentVersion) {
    if ($CurrentVersion -match '^(\\d+)\\.(\\d+)\\.(\\d+)$') {
        $maj = [int]$Matches[1]
        $min = [int]$Matches[2]
        $pat = [int]$Matches[3] + 1
        return "$maj.$min.$pat"
    }
    return "${safeAppVersion}"
}

function Get-UpdateConfig {
    $cfg = @{
        repo = 'ArtemLeonidovich/Alarm-watch-UKR'
        branch = '${safeBranch}'
        autoUpdate = ${autoUpdateLiteral}
        installedSha = ''
        appVersion = '${safeAppVersion}'
    }
    if (Test-Path $UpdateConfigPath) {
        try {
            $raw = Get-Content -Path $UpdateConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($null -ne $raw.branch -and -not [string]::IsNullOrWhiteSpace($raw.branch)) { $cfg.branch = [string]$raw.branch }
            if ($null -ne $raw.autoUpdate) { $cfg.autoUpdate = [bool]$raw.autoUpdate }
            if ($null -ne $raw.installedSha) { $cfg.installedSha = [string]$raw.installedSha }
            if ($null -ne $raw.appVersion -and ([string]$raw.appVersion) -match '^\\d+\\.\\d+\\.\\d+$') { $cfg.appVersion = [string]$raw.appVersion }
        } catch {}
    }
    return $cfg
}

function Save-UpdateConfig($cfg) {
    $json = $cfg | ConvertTo-Json -Depth 4
    Set-Content -Path $UpdateConfigPath -Value $json -Encoding UTF8
}

function Test-IsTempDirectory([string]$PathToCheck) {
    if ([string]::IsNullOrWhiteSpace($PathToCheck)) { return $false }
    return ($PathToCheck -match '(\\\\Temp\\\\|\\\\Tmp\\\\|\\\\_tc\\\\|\\\\Rar\\$|\\\\7z[Oo]|\\\\INetCache\\\\)')
}

function Get-AutostartEnabled {
    try {
        $prop = Get-ItemProperty -Path $RegPath -Name $RegName -ErrorAction SilentlyContinue
        if ($null -ne $prop -and -not [string]::IsNullOrWhiteSpace($prop.$RegName)) {
            return $true
        }
        $legacyProp = Get-ItemProperty -Path $RegPath -Name $LegacyRegName -ErrorAction SilentlyContinue
        if ($null -ne $legacyProp -and -not [string]::IsNullOrWhiteSpace($legacyProp.$LegacyRegName)) {
            return $true
        }
        return $false
    } catch {
        return $false
    }
}

function Set-AutostartEnabled([bool]$Enable) {
    if ($Enable) {
        if (-not (Test-Path $RegPath)) {
            New-Item -Path $RegPath -Force | Out-Null
        }
        $targetExe = $ExePath
        if (Test-IsTempDirectory $RootDir) {
            # Mirror portable app into persistent LocalAppData folder so temp cleanup never breaks Windows startup
            $persistentRoot = Join-Path $env:LocalAppData "TimeCoreApp"
            if (-not (Test-Path $persistentRoot)) {
                New-Item -ItemType Directory -Path $persistentRoot -Force | Out-Null
            }
            Copy-Item -Path (Join-Path $RootDir "*") -Destination $persistentRoot -Recurse -Force
            $targetExe = Join-Path $persistentRoot "TimeCore.exe"
        }
        $cmdValue = '"' + $targetExe + '"'
        Set-ItemProperty -Path $RegPath -Name $RegName -Value $cmdValue -Force
        Remove-ItemProperty -Path $RegPath -Name $LegacyRegName -ErrorAction SilentlyContinue
    } else {
        if (Test-Path $RegPath) {
            Remove-ItemProperty -Path $RegPath -Name $RegName -ErrorAction SilentlyContinue
            Remove-ItemProperty -Path $RegPath -Name $LegacyRegName -ErrorAction SilentlyContinue
        }
    }
}

# Repair broken, legacy (.vbs/.cmd/Chronometer), temp-folder, or outdated-path autostart entry automatically on launch
if (Get-AutostartEnabled) {
    try {
        $regVal = [string](Get-ItemProperty -Path $RegPath -Name $RegName -ErrorAction SilentlyContinue).$RegName
        $hasLegacy = $false
        if ([string]::IsNullOrWhiteSpace($regVal)) {
            $regVal = [string](Get-ItemProperty -Path $RegPath -Name $LegacyRegName -ErrorAction SilentlyContinue).$LegacyRegName
            if (-not [string]::IsNullOrWhiteSpace($regVal)) { $hasLegacy = $true }
        }
        $needsRepair = $hasLegacy
        if ($regVal -match '"([^"]+)"') {
            $registeredPath = $Matches[1]
            if (-not (Test-Path $registeredPath -PathType Leaf) -or (Test-IsTempDirectory $registeredPath) -or ($registeredPath -notmatch '\\.exe$') -or ($registeredPath -ne $ExePath)) {
                $needsRepair = $true
            }
        } else {
            $needsRepair = $true
        }
        if ($needsRepair -and -not (Test-IsTempDirectory $RootDir) -and (Test-Path $ExePath -PathType Leaf)) {
            Set-AutostartEnabled $true
        }
    } catch {}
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
        "User-Agent" = "TimeCore-Windows-App"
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
    $wc.Headers.Add("User-Agent", "TimeCore-Windows-App")
    try {
        $wc.DownloadFile($Url, $OutPath)
    } finally {
        $wc.Dispose()
    }
}

function Ensure-PortableNpm {
    $existing = Get-Command "npm.cmd" -ErrorAction SilentlyContinue
    if ($null -ne $existing -and -not [string]::IsNullOrWhiteSpace($existing.Source)) {
        return $existing.Source
    }

    $localNodeNpm = Join-Path $AppDir "runtime\\node\\npm.cmd"
    $progFilesX86 = [Environment]::GetFolderPath('ProgramFilesX86')
    $knownPaths = @(
        $localNodeNpm,
        "$env:ProgramFiles\\nodejs\\npm.cmd",
        $(if (-not [string]::IsNullOrWhiteSpace($progFilesX86)) { Join-Path $progFilesX86 "nodejs\\npm.cmd" } else { "" }),
        "$env:LocalAppData\\Programs\\nodejs\\npm.cmd"
    )
    foreach ($candidate in $knownPaths) {
        if (-not [string]::IsNullOrWhiteSpace($candidate) -and (Test-Path $candidate -PathType Leaf)) {
            return $candidate
        }
    }

    $arch = "win-x64"
    if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") {
        $arch = "win-arm64"
    } elseif ($env:PROCESSOR_ARCHITECTURE -eq "x86" -and [string]::IsNullOrWhiteSpace($env:PROCESSOR_ARCHITEW6432)) {
        $arch = "win-x86"
    }

    $nodeVersion = "v22.14.0"
    $nodeFolderName = "node-$nodeVersion-$arch"
    $nodeUrl = "https://nodejs.org/dist/$nodeVersion/$nodeFolderName.zip"

    $runtimeDir = Join-Path $AppDir "runtime"
    $nodeDir = Join-Path $runtimeDir "node"
    $nodeZip = Join-Path $env:TEMP ("chronometer-node-" + [Guid]::NewGuid().ToString("N") + ".zip")
    $nodeExtract = Join-Path $env:TEMP ("chronometer-node-extract-" + [Guid]::NewGuid().ToString("N"))

    try {
        if (-not (Test-Path $runtimeDir)) {
            New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
        }
        Download-FileWithWebClient $nodeUrl $nodeZip
        Expand-Archive -Path $nodeZip -DestinationPath $nodeExtract -Force

        $extractedInner = Join-Path $nodeExtract $nodeFolderName
        if (-not (Test-Path $extractedInner)) {
            $dirs = @(Get-ChildItem -Path $nodeExtract -Directory -ErrorAction SilentlyContinue)
            if ($dirs.Count -gt 0) {
                $extractedInner = $dirs[0].FullName
            }
        }
        if (-not (Test-Path (Join-Path $extractedInner "npm.cmd"))) {
            throw "Не вдалося підготувати портативний Node.js для збірки оновлення."
        }
        if (Test-Path $nodeDir) {
            Remove-Item -Path $nodeDir -Recurse -Force -ErrorAction SilentlyContinue
        }
        Move-Item -Path $extractedInner -Destination $nodeDir -Force
        return (Join-Path $nodeDir "npm.cmd")
    } finally {
        if (Test-Path $nodeZip) { Remove-Item -Path $nodeZip -Force -ErrorAction SilentlyContinue }
        if (Test-Path $nodeExtract) { Remove-Item -Path $nodeExtract -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

function Invoke-NpmStep([string]$NpmCmdPath, [string]$Arguments, [string]$WorkingDir, [string]$LogPath) {
    $nodeBinDir = Split-Path -Parent $NpmCmdPath
    $prevPath = $env:PATH
    $env:PATH = "$nodeBinDir;$prevPath"
    try {
        $quotedCmd = '"' + $NpmCmdPath + '" ' + $Arguments
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $env:ComSpec
        $psi.Arguments = '/c "' + $quotedCmd + '"'
        $psi.WorkingDirectory = $WorkingDir
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow = $true
        $psi.RedirectStandardOutput = $true
        $psi.RedirectStandardError = $true

        $proc = New-Object System.Diagnostics.Process
        $proc.StartInfo = $psi
        [void]$proc.Start()
        $stdout = $proc.StandardOutput.ReadToEnd()
        $stderr = $proc.StandardError.ReadToEnd()
        $proc.WaitForExit()

        if ($proc.ExitCode -ne 0) {
            $combined = ($stdout + [Environment]::NewLine + $stderr).Trim()
            if (-not [string]::IsNullOrWhiteSpace($LogPath)) {
                Set-Content -Path $LogPath -Value $combined -Encoding UTF8 -ErrorAction SilentlyContinue
            }
            $tail = $combined
            if ($tail.Length -gt 280) {
                $tail = $tail.Substring($tail.Length - 280)
            }
            throw "Помилка збірки оновлення (код $($proc.ExitCode)): $tail"
        }
    } finally {
        $env:PATH = $prevPath
    }
}

function Apply-GitHubUpdate([string]$RawRepo, [string]$Branch) {
    $check = Invoke-GitHubCheck $RawRepo $Branch
    $Repo = $check.repo
    $Branch = $check.branch
    $downloadUrl = "https://github.com/$Repo/archive/refs/heads/$Branch.zip"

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

        # Build directly from repository source code (auto-bootstrapping portable Node.js if needed)
        if ($null -eq $sourceDist) {
            $pkgFiles = @(Get-ChildItem -Path $tempExtract -Filter "package.json" -Recurse -ErrorAction SilentlyContinue)
            if ($pkgFiles.Count -eq 0) {
                return @{
                    updated = $false
                    error   = "У репозиторії $Repo (гілка $Branch) не знайдено файлів програми."
                }
            }

            $projectRoot = $pkgFiles[0].DirectoryName
            $npmPath = Ensure-PortableNpm
            $buildCacheDir = Join-Path $AppDir "build-cache"
            $buildLogPath = Join-Path $AppDir "last-build.log"

            if (-not (Test-Path $buildCacheDir)) {
                New-Item -ItemType Directory -Path $buildCacheDir -Force | Out-Null
            }

            # Clean stale source/build artifacts while keeping cached node_modules
            foreach ($cleanSub in @("src", "dist", "public")) {
                $subPath = Join-Path $buildCacheDir $cleanSub
                if (Test-Path $subPath) {
                    Remove-Item -Path $subPath -Recurse -Force -ErrorAction SilentlyContinue
                }
            }

            $repoItems = @(Get-ChildItem -Path $projectRoot -Force)
            foreach ($item in $repoItems) {
                if ($item.Name -eq "node_modules" -or $item.Name -eq ".git") { continue }
                Copy-Item -Path $item.FullName -Destination (Join-Path $buildCacheDir $item.Name) -Recurse -Force
            }

            Invoke-NpmStep $npmPath "install --legacy-peer-deps --no-audit --no-fund" $buildCacheDir $buildLogPath
            $prevSkipBump = $env:CHRONOMETER_SKIP_AUTO_BUMP
            $env:CHRONOMETER_SKIP_AUTO_BUMP = "1"
            try {
                Invoke-NpmStep $npmPath "run build" $buildCacheDir $buildLogPath
            } finally {
                $env:CHRONOMETER_SKIP_AUTO_BUMP = $prevSkipBump
            }

            $builtDist = Join-Path $buildCacheDir "dist"
            if (-not (Test-Path (Join-Path $builtDist "index.html"))) {
                return @{
                    updated = $false
                    error   = "Збірка завершилася без папки dist/index.html."
                }
            }
            $sourceDist = $builtDist
        }

        $backupDir = Join-Path $AppDir "dist.bak"
        if (Test-Path $backupDir) { Remove-Item -Path $backupDir -Recurse -Force }
        if (Test-Path $DistDir) { Move-Item -Path $DistDir -Destination $backupDir -Force }

        New-Item -ItemType Directory -Path $DistDir -Force | Out-Null
        Copy-Item -Path (Join-Path $sourceDist "*") -Destination $DistDir -Recurse -Force

        if (Test-Path $backupDir) { Remove-Item -Path $backupDir -Recurse -Force }

        $hostUpdated = $false
        $buildCacheDir = Join-Path $AppDir "build-cache"
        $repoWebViewDir = Join-Path $buildCacheDir "src\\windows\\webview2"
        if (Test-Path $repoWebViewDir -PathType Container) {
            $dstWebViewDir = Join-Path $AppDir "webview2"
            if (-not (Test-Path $dstWebViewDir)) {
                New-Item -ItemType Directory -Path $dstWebViewDir -Force | Out-Null
            }
            Copy-Item -Path (Join-Path $repoWebViewDir "*") -Destination $dstWebViewDir -Recurse -Force
            try { Get-ChildItem -Path $dstWebViewDir -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue } catch {}
        }

        $cfg = Get-UpdateConfig
        $prevSha = [string]$cfg.installedSha
        $nextVersion = [string]$cfg.appVersion
        if ([string]::IsNullOrWhiteSpace($nextVersion)) { $nextVersion = "${safeAppVersion}" }
        if ($prevSha -ne $check.latestSha) {
            $nextVersion = Step-AppVersion $nextVersion
        }
        $cfg.repo = $Repo
        $cfg.branch = $Branch
        $cfg.installedSha = $check.latestSha
        $cfg.appVersion = $nextVersion
        Save-UpdateConfig $cfg

        $portableScriptsTs = Join-Path $buildCacheDir "src\\windows\\portableScripts.ts"
        if (Test-Path $portableScriptsTs -PathType Leaf) {
            try {
                $npmPath = Ensure-PortableNpm
                $hostPath = Join-Path $AppDir "host.ps1"
                $oldHash = if (Test-Path $hostPath -PathType Leaf) { (Get-FileHash $hostPath -Algorithm SHA256).Hash } else { "" }
                $syncScriptPath = Join-Path $buildCacheDir "_sync_win_host.mts"
                $syncCfgPath = Join-Path $buildCacheDir "_sync_win_host.json"
                $syncPayload = @{
                    hostPath        = $hostPath
                    shellConfigPath = $ShellConfigPath
                    exePath         = $ExePath
                    defaults        = @{
                        autostart  = (Get-AutostartEnabled)
                        repo       = $Repo
                        branch     = $Branch
                        autoUpdate = [bool]$cfg.autoUpdate
                        appVersion = $nextVersion
                    }
                } | ConvertTo-Json -Depth 4
                Set-Content -Path $syncCfgPath -Value $syncPayload -Encoding UTF8
                $repoIco = Join-Path $buildCacheDir "src\\windows\\TimeCore.ico"
                if (Test-Path $repoIco -PathType Leaf) {
                    Copy-Item -Path $repoIco -Destination (Join-Path $AppDir "TimeCore.ico") -Force -ErrorAction SilentlyContinue
                }
                $repoIconPng = Join-Path $buildCacheDir "public\\assets\\aistudio\\TimeCore_Icon_ea425a8a.png"
                if (Test-Path $repoIconPng -PathType Leaf) {
                    Copy-Item -Path $repoIconPng -Destination (Join-Path $AppDir "TimeCore_Icon.png") -Force -ErrorAction SilentlyContinue
                }
                $syncCode = @"
import fs from 'fs';
import { buildHostPs1, buildShellConfigJson } from './src/windows/portableScripts.ts';
import { buildTimeCoreExe } from './src/windows/peLauncherBuilder.ts';
const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
fs.writeFileSync(cfg.hostPath, buildHostPs1(cfg.defaults), 'utf8');
try { fs.writeFileSync(cfg.shellConfigPath, buildShellConfigJson(), 'utf8'); } catch {}
try { fs.writeFileSync(cfg.exePath, buildTimeCoreExe()); } catch {}
"@
                Set-Content -Path $syncScriptPath -Value $syncCode -Encoding UTF8
                $buildLogPath = Join-Path $AppDir "last-build.log"
                Invoke-NpmStep $npmPath ('exec -- tsx "' + $syncScriptPath + '" "' + $syncCfgPath + '"') $buildCacheDir $buildLogPath
                $newHash = if (Test-Path $hostPath -PathType Leaf) { (Get-FileHash $hostPath -Algorithm SHA256).Hash } else { "" }
                if (-not [string]::IsNullOrEmpty($newHash) -and $newHash -ne $oldHash) {
                    $hostUpdated = $true
                }
            } catch {}
        }

        return @{
            updated      = $true
            hostUpdated  = $hostUpdated
            installedSha = $check.latestSha
            shortSha     = $check.shortSha
            appVersion   = $nextVersion
            releaseTag   = $check.releaseTag
        }
    } finally {
        if (Test-Path $tempZip) { Remove-Item -Path $tempZip -Force -ErrorAction SilentlyContinue }
        if (Test-Path $tempExtract) { Remove-Item -Path $tempExtract -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

if (-not ("ChronometerWin32" -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class ChronometerWin32 {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT {
        public int X;
        public int Y;
    }

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern bool IsWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsZoomed(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

    [DllImport("user32.dll")]
    public static extern bool GetCursorPos(out POINT lpPoint);

    [DllImport("user32.dll")]
    public static extern short GetAsyncKeyState(int vKey);

    [DllImport("user32.dll")]
    public static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern IntPtr LoadLibrary(string lpFileName);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern bool DeleteFile(string lpFileName);

    public static void UnblockPath(string path) {
        if (string.IsNullOrEmpty(path)) return;
        try { DeleteFile(path + ":Zone.Identifier"); } catch {}
    }

    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();

    [DllImport("user32.dll")]
    public static extern uint GetDpiForWindow(IntPtr hwnd);

    [DllImport("gdi32.dll")]
    public static extern IntPtr CreateRectRgn(int nLeftRect, int nTopRect, int nRightRect, int nBottomRect);

    [DllImport("user32.dll")]
    public static extern int SetWindowRgn(IntPtr hWnd, IntPtr hRgn, bool bRedraw);

    [DllImport("dwmapi.dll")]
    public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    public static void MakeBorderless(IntPtr hWnd) {
        if (hWnd == IntPtr.Zero) return;
        const int GWL_STYLE = -16;
        const int WS_CAPTION = 0x00C00000;
        const int WS_THICKFRAME = 0x00040000;
        const uint SWP_NOSIZE = 0x0001;
        const uint SWP_NOMOVE = 0x0002;
        const uint SWP_NOZORDER = 0x0004;
        const uint SWP_NOACTIVATE = 0x0010;
        const uint SWP_FRAMECHANGED = 0x0020;

        int style = GetWindowLong(hWnd, GWL_STYLE);
        int nextStyle = style & ~(WS_CAPTION | WS_THICKFRAME);
        if (nextStyle != style) {
            SetWindowLong(hWnd, GWL_STYLE, nextStyle);
            SetWindowPos(hWnd, IntPtr.Zero, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
        }
        try {
            int cornerPref = 2; // DWMWCP_ROUND on Windows 11
            DwmSetWindowAttribute(hWnd, 33, ref cornerPref, sizeof(int));
        } catch {}
        try {
            RECT r;
            if (GetWindowRect(hWnd, out r)) {
                int w = r.Right - r.Left;
                int h = r.Bottom - r.Top;
                double scale = 1.0;
                try {
                    uint dpi = GetDpiForWindow(hWnd);
                    if (dpi >= 96) scale = dpi / 96.0;
                } catch {}
                int topCrop = (int)Math.Round(38.0 * scale);
                int sideCrop = (int)Math.Round(2.0 * scale);
                if (w > 100 && h > topCrop + 60) {
                    IntPtr rgn = CreateRectRgn(sideCrop, topCrop, w - sideCrop, h - sideCrop);
                    if (rgn != IntPtr.Zero) {
                        SetWindowRgn(hWnd, rgn, true);
                    }
                }
            }
        } catch {}
    }

    public static void TrackDrag(IntPtr hWnd) {
        if (hWnd == IntPtr.Zero) return;
        POINT startCursor;
        RECT startRect;
        if (!GetCursorPos(out startCursor) || !GetWindowRect(hWnd, out startRect)) return;

        const uint SWP_NOSIZE = 0x0001;
        const uint SWP_NOZORDER = 0x0004;
        const uint SWP_NOACTIVATE = 0x0010;
        int lastX = startRect.Left;
        int lastY = startRect.Top;

        while ((GetAsyncKeyState(0x01) & 0x8000) != 0) {
            POINT cur;
            if (!GetCursorPos(out cur)) break;
            int nx = startRect.Left + (cur.X - startCursor.X);
            int ny = startRect.Top + (cur.Y - startCursor.Y);
            if (nx != lastX || ny != lastY) {
                lastX = nx;
                lastY = ny;
                SetWindowPos(hWnd, IntPtr.Zero, nx, ny, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
            }
            System.Threading.Thread.Sleep(10);
        }
    }

    public static IntPtr FindChronometerWindow() {
        IntPtr found = IntPtr.Zero;
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            StringBuilder sb = new StringBuilder(256);
            GetWindowText(hWnd, sb, sb.Capacity);
            string title = sb.ToString();
            if (!string.IsNullOrEmpty(title) && (title.IndexOf("TimeCore", StringComparison.OrdinalIgnoreCase) >= 0 || title.IndexOf("Хронометр", StringComparison.OrdinalIgnoreCase) >= 0)) {
                found = hWnd;
                return false;
            }
            return true;
        }, IntPtr.Zero);
        return found;
    }
}
"@
}

$script:AppHwnd = [IntPtr]::Zero
$script:ShellForm = $null
$script:AlwaysOnTop = $false
$script:CompactMode = $false
$script:IsMaximized = $false
$script:HiddenToTray = $false
$script:ShouldExit = $false
$script:NormalBounds = $null
$script:CompactBounds = $null
$script:UseFallbackEdge = $false
$script:WvAssemblyResolverRegistered = $false
$script:WvCoreAsm = $null
$script:WvWinFormsAsm = $null
$script:SteamFreeCache = $null
$script:SteamFreeCacheAt = [DateTime]::MinValue

function Unwrap-SteamGroupUrl([string]$rawHref) {
    if ([string]::IsNullOrWhiteSpace($rawHref)) { return $null }
    $cleaned = [System.Net.WebUtility]::HtmlDecode($rawHref).Trim()
    if ($cleaned -notmatch '^https?://') { return $null }
    try {
        $uri = New-Object System.Uri($cleaned)
        if ($uri.Host.ToLowerInvariant().EndsWith("steamcommunity.com") -and $uri.AbsolutePath.StartsWith("/linkfilter")) {
            $m = [regex]::Match($uri.Query, '(?:^|[?&])(?:u|url)=([^&]+)')
            if ($m.Success) {
                $target = [Uri]::UnescapeDataString($m.Groups[1].Value)
                if ($target -match '^https?://') {
                    $cleaned = $target
                }
            }
        }
        $finalUri = New-Object System.Uri($cleaned)
        if ((-not [string]::IsNullOrEmpty($finalUri.UserInfo)) -or $finalUri.AbsoluteUri.Contains("@")) {
            if ([string]::IsNullOrEmpty($finalUri.AbsolutePath) -or $finalUri.AbsolutePath -eq "/") {
                return $null
            }
        }
        return $finalUri.AbsoluteUri
    } catch {
        return $null
    }
}

function Get-SteamFreeGamesData([bool]$Force) {
    $nowUtc = [DateTime]::UtcNow
    if (-not $Force -and $null -ne $script:SteamFreeCache -and (($nowUtc - $script:SteamFreeCacheAt).TotalMinutes -lt 3)) {
        return $script:SteamFreeCache
    }

    $groupsDef = @(
        @{ slug = "freegamesfinders"; name = "Free Games Finders"; url = "https://steamcommunity.com/groups/freegamesfinders"; rssUrl = "https://steamcommunity.com/groups/freegamesfinders/rss/" },
        @{ slug = "freeegames"; name = "FREE GAMES! GIVEAWAYS!"; url = "https://steamcommunity.com/groups/freeegames"; rssUrl = "https://steamcommunity.com/groups/freeegames/rss/" }
    )

    $epoch = New-Object DateTime 1970, 1, 1, 0, 0, 0, ([System.DateTimeKind]::Utc)
    $allItems = New-Object 'System.Collections.Generic.List[object]'
    $groupStatuses = New-Object 'System.Collections.Generic.List[object]'

    foreach ($grp in $groupsDef) {
        $groupOk = $false
        $wc = New-Object System.Net.WebClient
        $wc.Encoding = [System.Text.Encoding]::UTF8
        $wc.Headers.Add("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)")
        $wc.Headers.Add("Accept", "application/rss+xml, application/xml, text/xml")
        try {
            $xmlText = $wc.DownloadString($grp.rssUrl)
            $xmlDoc = New-Object System.Xml.XmlDocument
            $xmlDoc.LoadXml($xmlText)
            $nodes = $xmlDoc.SelectNodes("//item")
            $groupOk = $true
            $count = 0
            if ($null -ne $nodes) {
                foreach ($node in $nodes) {
                    if ($count -ge 8) { break }
                    $tNode = $node.SelectSingleNode("title")
                    $dNode = $node.SelectSingleNode("description")
                    $lNode = $node.SelectSingleNode("link")
                    $gNode = $node.SelectSingleNode("guid")
                    $pNode = $node.SelectSingleNode("pubDate")

                    $title = if ($null -ne $tNode) { [System.Net.WebUtility]::HtmlDecode([string]$tNode.InnerText).Trim() } else { "" }
                    if ([string]::IsNullOrWhiteSpace($title)) { continue }

                    $rawDesc = if ($null -ne $dNode) { [string]$dNode.InnerText } else { "" }
                    $decodedDesc = [System.Net.WebUtility]::HtmlDecode($rawDesc)
                    $linkVal = if ($null -ne $lNode) { [System.Net.WebUtility]::HtmlDecode([string]$lNode.InnerText).Trim() } else { "" }
                    $guidVal = if ($null -ne $gNode) { [System.Net.WebUtility]::HtmlDecode([string]$gNode.InnerText).Trim() } else { "" }
                    $announcementUrl = if (-not [string]::IsNullOrWhiteSpace($linkVal)) { $linkVal } elseif (-not [string]::IsNullOrWhiteSpace($guidVal)) { $guidVal } else { $grp.url }
                    $itemGuid = if (-not [string]::IsNullOrWhiteSpace($guidVal)) { $guidVal } else { $announcementUrl }

                    $timestampMs = [int64]0
                    $pubDateIso = ""
                    if ($null -ne $pNode -and -not [string]::IsNullOrWhiteSpace($pNode.InnerText)) {
                        $dto = [DateTimeOffset]::MinValue
                        if ([DateTimeOffset]::TryParse([string]$pNode.InnerText, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::None, [ref]$dto)) {
                            $timestampMs = [int64](($dto.UtcDateTime - $epoch).TotalMilliseconds)
                            $pubDateIso = $dto.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
                        }
                    }

                    $linksList = New-Object 'System.Collections.Generic.List[object]'
                    $seenUrls = New-Object 'System.Collections.Generic.HashSet[string]'
                    $steamStoreUrl = $null
                    $firstClaimUrl = $null

                    $anchorMatches = [regex]::Matches($decodedDesc, '<a\\b[^>]*?href\\s*=\\s*["'']([^"'']+)["''][^>]*>([\\s\\S]*?)<\\/a>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
                    foreach ($am in $anchorMatches) {
                        $unwrapped = Unwrap-SteamGroupUrl $am.Groups[1].Value
                        if ([string]::IsNullOrWhiteSpace($unwrapped) -or $seenUrls.Contains($unwrapped)) { continue }
                        $uHost = ""
                        try { $uHost = (New-Object System.Uri($unwrapped)).Host.ToLowerInvariant() } catch { continue }

                        $rawLabel = [regex]::Replace($am.Groups[2].Value, '<[^>]+>', ' ')
                        $rawLabel = [regex]::Replace([System.Net.WebUtility]::HtmlDecode($rawLabel), '\\s+', ' ').Trim()
                        $isSteam = ($uHost -eq "store.steampowered.com" -or $uHost.EndsWith(".steampowered.com"))

                        if ($isSteam -and $null -eq $steamStoreUrl) {
                            $steamStoreUrl = $unwrapped
                        } elseif (-not $isSteam -and $null -eq $firstClaimUrl) {
                            $firstClaimUrl = $unwrapped
                        }
                        [void]$seenUrls.Add($unwrapped)

                        $lbl = $rawLabel
                        if ([string]::IsNullOrWhiteSpace($lbl) -or $lbl -match '^https?://' -or $lbl -match '^link$') {
                            $lbl = if ($isSteam) { "Steam Store" } else { [regex]::Replace($uHost, '^www\\.', '') }
                        } elseif ($isSteam -and $lbl -match 'steam\\s*store') {
                            $lbl = "Steam Store"
                        }
                        if ($lbl.Length -gt 40) { $lbl = $lbl.Substring(0, 40) }

                        if ($linksList.Count -lt 4) {
                            $linksList.Add(@{
                                label = $lbl
                                url   = $unwrapped
                                kind  = $(if ($isSteam) { "steam" } else { "claim" })
                            })
                        }
                    }

                    if (-not [string]::IsNullOrWhiteSpace($announcementUrl) -and -not $seenUrls.Contains($announcementUrl) -and $linksList.Count -lt 4) {
                        $linksList.Add(@{
                            label = "Оголошення Steam"
                            url   = $announcementUrl
                            kind  = "announcement"
                        })
                    }

                    $plainText = [regex]::Replace($decodedDesc, '<br\\s*/?>', ' ', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
                    $plainText = [regex]::Replace($plainText, '<[^>]+>', ' ')
                    $plainText = [regex]::Replace($plainText, '\\[[^\\]]+\\]', '')
                    $plainText = [regex]::Replace($plainText, '\\s+', ' ').Trim()
                    if ($plainText.Length -gt 165) {
                        $plainText = $plainText.Substring(0, 162).TrimEnd() + "..."
                    }

                    $primaryUrl = if ($null -ne $steamStoreUrl) { $steamStoreUrl } elseif ($null -ne $firstClaimUrl) { $firstClaimUrl } else { $announcementUrl }

                    $allItems.Add(@{
                        id              = "$($grp.slug):$itemGuid"
                        groupSlug       = $grp.slug
                        groupName       = $grp.name
                        groupUrl        = $grp.url
                        title           = $title
                        summary         = $plainText
                        pubDate         = $pubDateIso
                        timestampMs     = $timestampMs
                        announcementUrl = $announcementUrl
                        steamStoreUrl   = $steamStoreUrl
                        primaryUrl      = $primaryUrl
                        links           = @($linksList.ToArray())
                    })
                    $count++
                }
            }
        } catch {
        } finally {
            $wc.Dispose()
        }

        $groupStatuses.Add(@{
            slug = $grp.slug
            name = $grp.name
            url  = $grp.url
            ok   = $groupOk
        })
    }

    $sortedItems = @($allItems.ToArray() | Sort-Object -Property { $_.timestampMs } -Descending | Select-Object -First 16)
    $result = @{
        items     = $sortedItems
        fetchedAt = $nowUtc.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
        groups    = @($groupStatuses.ToArray())
    }

    if ($groupStatuses | Where-Object { $_.ok }) {
        $script:SteamFreeCache = $result
        $script:SteamFreeCacheAt = $nowUtc
    }
    return $result
}

function Get-ProportionalBounds {
    $wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
    $w = [Math]::Min(740, [Math]::Max(460, $wa.Width - 32))
    $h = [Math]::Min(940, [Math]::Max(520, $wa.Height - 24))
    $x = $wa.Left + [Math]::Max(0, [int](($wa.Width - $w) / 2))
    $y = $wa.Top + [Math]::Max(0, [int](($wa.Height - $h) / 2))
    return @{ X = $x; Y = $y; W = $w; H = $h }
}

function Get-CompactCornerBounds {
    $wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
    $w = [Math]::Min(356, [Math]::Max(336, $wa.Width - 24))
    $h = [Math]::Min(344, [Math]::Max(304, $wa.Height - 24))
    $x = $wa.Right - $w - 16
    $y = $wa.Bottom - $h - 16
    return @{ X = $x; Y = $y; W = $w; H = $h }
}

function Get-WebViewArchFolder {
    if ([Environment]::Is64BitProcess) {
        if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { return "win-arm64" }
        return "win-x64"
    }
    return "win-x86"
}

function Unblock-DirectoryTree([string]$dirPath) {
    if ([string]::IsNullOrWhiteSpace($dirPath) -or -not (Test-Path $dirPath)) { return }
    try {
        foreach ($f in @(Get-ChildItem -Path $dirPath -Recurse -File -ErrorAction SilentlyContinue)) {
            [ChronometerWin32]::UnblockPath($f.FullName)
            try { Unblock-File -Path $f.FullName -ErrorAction SilentlyContinue } catch {}
        }
    } catch {}
}

function Ensure-WebView2Assemblies {
    $archFolder = Get-WebViewArchFolder
    $candidateRoots = @(
        (Join-Path $AppDir "webview2"),
        (Join-Path $AppDir "runtime\\webview2")
    )

    foreach ($root in $candidateRoots) {
        $coreDll = Join-Path $root "Microsoft.Web.WebView2.Core.dll"
        $winFormsDll = Join-Path $root "Microsoft.Web.WebView2.WinForms.dll"
        $loaderDll = Join-Path $root "runtimes\\$archFolder\\native\\WebView2Loader.dll"
        if ((Test-Path $coreDll -PathType Leaf) -and (Test-Path $winFormsDll -PathType Leaf) -and (Test-Path $loaderDll -PathType Leaf)) {
            Unblock-DirectoryTree $root
            return @{
                Root        = $root
                CoreDll     = $coreDll
                WinFormsDll = $winFormsDll
                LoaderDll   = $loaderDll
                LoaderDir   = (Split-Path -Parent $loaderDll)
            }
        }
    }

    # Bootstrap WebView2 WinForms assemblies from official NuGet if missing
    $targetRoot = Join-Path $AppDir "runtime\\webview2"
    $tempZip = Join-Path $env:TEMP ("chronometer-wv2-" + [Guid]::NewGuid().ToString("N") + ".zip")
    $tempExtract = Join-Path $env:TEMP ("chronometer-wv2-ext-" + [Guid]::NewGuid().ToString("N"))

    try {
        if (-not (Test-Path $targetRoot)) {
            New-Item -ItemType Directory -Path $targetRoot -Force | Out-Null
        }
        $pkgUrl = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4191.47/microsoft.web.webview2.1.0.4191.47.nupkg"
        Download-FileWithWebClient $pkgUrl $tempZip
        Expand-Archive -Path $tempZip -DestinationPath $tempExtract -Force

        Copy-Item -Path (Join-Path $tempExtract "lib\\net462\\Microsoft.Web.WebView2.Core.dll") -Destination (Join-Path $targetRoot "Microsoft.Web.WebView2.Core.dll") -Force
        Copy-Item -Path (Join-Path $tempExtract "lib\\net462\\Microsoft.Web.WebView2.WinForms.dll") -Destination (Join-Path $targetRoot "Microsoft.Web.WebView2.WinForms.dll") -Force

        foreach ($arch in @("win-x64", "win-x86", "win-arm64")) {
            $srcLoader = Join-Path $tempExtract "runtimes\\$arch\\native\\WebView2Loader.dll"
            if (Test-Path $srcLoader -PathType Leaf) {
                $dstDir = Join-Path $targetRoot "runtimes\\$arch\\native"
                if (-not (Test-Path $dstDir)) {
                    New-Item -ItemType Directory -Path $dstDir -Force | Out-Null
                }
                Copy-Item -Path $srcLoader -Destination (Join-Path $dstDir "WebView2Loader.dll") -Force
            }
        }

        Unblock-DirectoryTree $targetRoot
        $coreDll = Join-Path $targetRoot "Microsoft.Web.WebView2.Core.dll"
        $winFormsDll = Join-Path $targetRoot "Microsoft.Web.WebView2.WinForms.dll"
        $loaderDll = Join-Path $targetRoot "runtimes\\$archFolder\\native\\WebView2Loader.dll"
        return @{
            Root        = $targetRoot
            CoreDll     = $coreDll
            WinFormsDll = $winFormsDll
            LoaderDll   = $loaderDll
            LoaderDir   = (Split-Path -Parent $loaderDll)
        }
    } finally {
        if (Test-Path $tempZip) { Remove-Item -Path $tempZip -Force -ErrorAction SilentlyContinue }
        if (Test-Path $tempExtract) { Remove-Item -Path $tempExtract -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

function Ensure-WebView2RuntimeAvailable {
    try {
        $ver = [Microsoft.Web.WebView2.Core.CoreWebView2Environment]::GetAvailableBrowserVersionString()
        if (-not [string]::IsNullOrWhiteSpace($ver)) {
            return $ver
        }
    } catch {}

    # Download & silently install Microsoft's official Evergreen WebView2 Runtime Bootstrapper (per-user without UAC)
    $setupExe = Join-Path $env:TEMP ("MicrosoftEdgeWebView2Setup-" + [Guid]::NewGuid().ToString("N") + ".exe")
    try {
        Download-FileWithWebClient "https://go.microsoft.com/fwlink/p/?LinkId=2124703" $setupExe
        [ChronometerWin32]::UnblockPath($setupExe)
        try { Unblock-File -Path $setupExe -ErrorAction SilentlyContinue } catch {}
        $proc = Start-Process -FilePath $setupExe -ArgumentList @("/silent", "/install") -Wait -PassThru -WindowStyle Hidden
        $verAfter = [Microsoft.Web.WebView2.Core.CoreWebView2Environment]::GetAvailableBrowserVersionString()
        if (-not [string]::IsNullOrWhiteSpace($verAfter)) {
            return $verAfter
        }
    } catch {} finally {
        if (Test-Path $setupExe) { Remove-Item -Path $setupExe -Force -ErrorAction SilentlyContinue }
    }

    throw "Microsoft Edge WebView2 Runtime не знайдено в системі."
}

function Initialize-WebViewHostType {
    [ChronometerWin32]::UnblockPath($ExePath)
    Unblock-DirectoryTree $AppDir
    $wv = Ensure-WebView2Assemblies
    $env:PATH = "$($wv.LoaderDir);$($wv.Root);$env:PATH"

    $rootLoaderCopy = Join-Path $wv.Root "WebView2Loader.dll"
    if (-not (Test-Path $rootLoaderCopy -PathType Leaf)) {
        try {
            Copy-Item -Path $wv.LoaderDll -Destination $rootLoaderCopy -Force
            [ChronometerWin32]::UnblockPath($rootLoaderCopy)
        } catch {}
    }

    if (-not $script:WvAssemblyResolverRegistered) {
        $script:WvCoreAsm = [System.Reflection.Assembly]::LoadFrom($wv.CoreDll)
        $script:WvWinFormsAsm = [System.Reflection.Assembly]::LoadFrom($wv.WinFormsDll)
        $resolver = [System.ResolveEventHandler]{
            param($s, $e)
            if ($e.Name -like "Microsoft.Web.WebView2.Core*") { return $script:WvCoreAsm }
            if ($e.Name -like "Microsoft.Web.WebView2.WinForms*") { return $script:WvWinFormsAsm }
            return $null
        }
        [System.AppDomain]::CurrentDomain.add_AssemblyResolve($resolver)
        $script:WvAssemblyResolverRegistered = $true
    }

    try {
        [Microsoft.Web.WebView2.Core.CoreWebView2Environment]::SetLoaderDllFolderPath($wv.LoaderDir)
    } catch {}

    $hLoader = [ChronometerWin32]::LoadLibrary($wv.LoaderDll)
    if ($hLoader -eq [IntPtr]::Zero) {
        $win32Err = [System.Runtime.InteropServices.Marshal]::GetLastWin32Error()
        throw "Не вдалося завантажити WebView2Loader.dll ($($wv.LoaderDll)), Win32 код: $win32Err"
    }

    [void](Ensure-WebView2RuntimeAvailable)

    if (-not ("ChronometerShellForm" -as [type])) {
        $refAssemblies = @(
            ([System.ComponentModel.Component].Assembly.Location),
            ([System.Linq.Enumerable].Assembly.Location),
            ([System.Drawing.Bitmap].Assembly.Location),
            ([System.Windows.Forms.Form].Assembly.Location),
            $wv.CoreDll,
            $wv.WinFormsDll
        )
        Add-Type -IgnoreWarnings -ReferencedAssemblies $refAssemblies -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

public class ChronometerShellForm : Form {
    public WebView2 WebView;
    public bool IsMaximizedMode;
    public bool IsCompactMode;
    public Action OnCaptionDoubleClick;
    public Action<string> OnWebViewFailed;

    private string _startUrl;
    private string _userDataFolder;
    private bool _webViewStarted;

    [DllImport("user32.dll")]
    private static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    private static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    public ChronometerShellForm(string startUrl, string userDataFolder) {
        _startUrl = startUrl;
        _userDataFolder = userDataFolder;

        this.FormBorderStyle = FormBorderStyle.None;
        this.ControlBox = false;
        this.MinimizeBox = false;
        this.MaximizeBox = false;
        this.StartPosition = FormStartPosition.Manual;
        this.BackColor = Color.FromArgb(255, 23, 29, 37);
        this.Padding = new Padding(0);
        this.Text = "TimeCore";
        this.ShowInTaskbar = true;
        this.MinimumSize = new Size(336, 304);
        this.SetStyle(ControlStyles.ResizeRedraw, true);

        this.WebView = new WebView2();
        ((ISupportInitialize)this.WebView).BeginInit();
        this.WebView.Dock = DockStyle.Fill;
        this.WebView.DefaultBackgroundColor = Color.FromArgb(255, 23, 29, 37);
        CoreWebView2CreationProperties props = new CoreWebView2CreationProperties();
        props.UserDataFolder = _userDataFolder;
        this.WebView.CreationProperties = props;
        this.Controls.Add(this.WebView);
        ((ISupportInitialize)this.WebView).EndInit();
    }

    protected override CreateParams CreateParams {
        get {
            CreateParams cp = base.CreateParams;
            cp.Style &= ~0x00C00000; // WS_CAPTION
            cp.Style &= ~0x00800000; // WS_BORDER
            cp.Style &= ~0x00040000; // WS_THICKFRAME
            return cp;
        }
    }

    protected override void OnHandleCreated(EventArgs e) {
        base.OnHandleCreated(e);
        try {
            int cornerPref = 2; // DWMWCP_ROUND on Windows 11
            DwmSetWindowAttribute(this.Handle, 33, ref cornerPref, sizeof(int));
        } catch {}
    }

    protected override void OnShown(EventArgs e) {
        base.OnShown(e);
        if (!_webViewStarted) {
            _webViewStarted = true;
            InitializeWebView();
        }
    }

    private void InitializeWebView() {
        try {
            this.WebView.CoreWebView2InitializationCompleted += OnCoreWebView2InitializationCompleted;
            this.WebView.Source = new Uri(_startUrl);
        } catch (Exception ex) {
            if (OnWebViewFailed != null) {
                OnWebViewFailed(ex.ToString());
            }
        }
    }

    private void OnCoreWebView2InitializationCompleted(object sender, CoreWebView2InitializationCompletedEventArgs args) {
        if (!args.IsSuccess || this.WebView.CoreWebView2 == null) {
            if (OnWebViewFailed != null) {
                OnWebViewFailed(args.InitializationException != null ? args.InitializationException.ToString() : "WebView2 initialization failed");
            }
            return;
        }

        try {
            CoreWebView2Settings settings = this.WebView.CoreWebView2.Settings;
            try { settings.IsNonClientRegionSupportEnabled = true; } catch {}
            try { settings.AreDefaultContextMenusEnabled = false; } catch {}
            try { settings.IsStatusBarEnabled = false; } catch {}
            try { settings.AreDevToolsEnabled = false; } catch {}
            try { settings.IsZoomControlEnabled = false; } catch {}
        } catch {}

        this.WebView.CoreWebView2.PermissionRequested += delegate(object s, CoreWebView2PermissionRequestedEventArgs pArgs) {
            if (pArgs.PermissionKind == CoreWebView2PermissionKind.Microphone) {
                pArgs.State = CoreWebView2PermissionState.Allow;
            }
        };

        this.WebView.CoreWebView2.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs nwArgs) {
            if (!string.IsNullOrEmpty(nwArgs.Uri)) {
                try {
                    Process.Start(new ProcessStartInfo(nwArgs.Uri) { UseShellExecute = true });
                } catch {}
                nwArgs.Handled = true;
            }
        };

        this.WebView.CoreWebView2.WebMessageReceived += delegate(object s, CoreWebView2WebMessageReceivedEventArgs msgArgs) {
            try {
                string msg = msgArgs.TryGetWebMessageAsString();
                if (msg == "drag-begin" && !this.IsMaximizedMode) {
                    BeginNativeDrag();
                }
            } catch {}
        };
    }

    public void BeginNativeDrag() {
        if (!this.IsMaximizedMode) {
            ReleaseCapture();
            SendMessage(this.Handle, 0xA1, (IntPtr)2, IntPtr.Zero);
        }
    }

    public void PostWindowState(bool isMaximized, bool alwaysOnTop, bool compactMode) {
        try {
            if (this.WebView != null && this.WebView.CoreWebView2 != null) {
                string json = string.Format(
                    "{{\\"type\\":\\"window-state\\",\\"isMaximized\\":{0},\\"alwaysOnTop\\":{1},\\"compactMode\\":{2}}}",
                    isMaximized ? "true" : "false",
                    alwaysOnTop ? "true" : "false",
                    compactMode ? "true" : "false"
                );
                this.WebView.CoreWebView2.PostWebMessageAsJson(json);
            }
        } catch {}
    }

    protected override void WndProc(ref Message m) {
        const int WM_NCCALCSIZE = 0x0083;
        const int WM_NCHITTEST = 0x0084;
        const int WM_NCLBUTTONDBLCLK = 0x00A3;
        const int HTCAPTION = 2;

        if (m.Msg == WM_NCCALCSIZE && m.WParam != IntPtr.Zero) {
            m.Result = IntPtr.Zero;
            return;
        }

        if (m.Msg == WM_NCLBUTTONDBLCLK && m.WParam == (IntPtr)HTCAPTION) {
            if (OnCaptionDoubleClick != null) {
                OnCaptionDoubleClick();
            }
            return;
        }

        if (m.Msg == WM_NCHITTEST && !this.IsMaximizedMode && !this.IsCompactMode) {
            base.WndProc(ref m);
            if (m.Result == (IntPtr)1) {
                int lp = unchecked((int)m.LParam.ToInt64());
                short sx = (short)(lp & 0xFFFF);
                short sy = (short)((lp >> 16) & 0xFFFF);
                Point pt = this.PointToClient(new Point(sx, sy));
                const int grip = 5;
                bool left = pt.X <= grip;
                bool right = pt.X >= this.ClientSize.Width - grip;
                bool top = pt.Y <= grip;
                bool bottom = pt.Y >= this.ClientSize.Height - grip;

                if (top && left) m.Result = (IntPtr)13;
                else if (top && right) m.Result = (IntPtr)14;
                else if (bottom && left) m.Result = (IntPtr)16;
                else if (bottom && right) m.Result = (IntPtr)17;
                else if (left) m.Result = (IntPtr)10;
                else if (right) m.Result = (IntPtr)11;
                else if (top) m.Result = (IntPtr)12;
                else if (bottom) m.Result = (IntPtr)15;
            }
            return;
        }

        base.WndProc(ref m);
    }
}

public static class ChronometerHttpBridge {
    private static readonly Dictionary<string, string> MimeMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
        { ".html", "text/html; charset=utf-8" },
        { ".js", "application/javascript; charset=utf-8" },
        { ".mjs", "application/javascript; charset=utf-8" },
        { ".css", "text/css; charset=utf-8" },
        { ".json", "application/json; charset=utf-8" },
        { ".svg", "image/svg+xml" },
        { ".png", "image/png" },
        { ".jpg", "image/jpeg" },
        { ".jpeg", "image/jpeg" },
        { ".ico", "image/x-icon" },
        { ".woff", "font/woff" },
        { ".woff2", "font/woff2" },
        { ".txt", "text/plain; charset=utf-8" }
    };

    public static void StartLoop(HttpListener listener, Control uiControl, string distDir, Action<HttpListenerContext> apiHandler) {
        string distRoot = Path.GetFullPath(distDir);
        Thread acceptThread = new Thread(delegate() {
            while (listener != null && listener.IsListening) {
                HttpListenerContext ctx = null;
                try {
                    ctx = listener.GetContext();
                } catch {
                    break;
                }
                ThreadPool.QueueUserWorkItem(delegate(object state) {
                    HttpListenerContext captured = (HttpListenerContext)state;
                    try {
                        string path = captured.Request.Url.AbsolutePath;
                        if (!path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase)) {
                            ServeStatic(captured, distDir, distRoot, path);
                            return;
                        }
                        if (uiControl != null && !uiControl.IsDisposed && uiControl.IsHandleCreated) {
                            uiControl.BeginInvoke(apiHandler, captured);
                        } else {
                            captured.Response.StatusCode = 503;
                            captured.Response.OutputStream.Close();
                        }
                    } catch {
                        try {
                            captured.Response.StatusCode = 500;
                            captured.Response.OutputStream.Close();
                        } catch {}
                    }
                }, ctx);
            }
        });
        acceptThread.IsBackground = true;
        acceptThread.Start();
    }

    private static void ServeStatic(HttpListenerContext ctx, string distDir, string distRoot, string rawPath) {
        string relPath = rawPath.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
        if (string.IsNullOrWhiteSpace(relPath)) relPath = "index.html";
        string fullPath = Path.GetFullPath(Path.Combine(distDir, relPath));
        if (!fullPath.StartsWith(distRoot, StringComparison.OrdinalIgnoreCase) || !File.Exists(fullPath)) {
            fullPath = Path.Combine(distDir, "index.html");
        }
        string ext = Path.GetExtension(fullPath);
        string mime;
        if (string.IsNullOrEmpty(ext) || !MimeMap.TryGetValue(ext, out mime)) {
            mime = "application/octet-stream";
        }
        byte[] bytes = File.ReadAllBytes(fullPath);
        ctx.Response.StatusCode = 200;
        ctx.Response.ContentType = mime;
        ctx.Response.ContentLength64 = bytes.Length;
        ctx.Response.OutputStream.Write(bytes, 0, bytes.Length);
        ctx.Response.OutputStream.Close();
    }
}
"@
    }
}

function Get-AppWindowHandle {
    if ($null -ne $script:ShellForm -and -not $script:ShellForm.IsDisposed -and $script:ShellForm.IsHandleCreated) {
        return $script:ShellForm.Handle
    }
    if ($script:AppHwnd -ne [IntPtr]::Zero -and [ChronometerWin32]::IsWindow($script:AppHwnd)) {
        return $script:AppHwnd
    }
    if ($null -ne $script:browserProc -and -not $script:browserProc.HasExited) {
        try {
            $script:browserProc.Refresh()
            if ($script:browserProc.MainWindowHandle -ne [IntPtr]::Zero) {
                $script:AppHwnd = $script:browserProc.MainWindowHandle
                return $script:AppHwnd
            }
        } catch {}
    }
    $found = [ChronometerWin32]::FindChronometerWindow()
    if ($found -ne [IntPtr]::Zero) {
        $script:AppHwnd = $found
    }
    return $script:AppHwnd
}

function Apply-AlwaysOnTop([bool]$enabled) {
    $script:AlwaysOnTop = $enabled
    if ($null -ne $script:ShellForm -and -not $script:ShellForm.IsDisposed) {
        $script:ShellForm.TopMost = $enabled
        $script:ShellForm.PostWindowState($script:IsMaximized, $script:AlwaysOnTop, $script:CompactMode)
    } else {
        $hwnd = Get-AppWindowHandle
        if ($hwnd -ne [IntPtr]::Zero) {
            $insertAfter = if ($enabled) { [IntPtr](-1) } else { [IntPtr](-2) }
            [ChronometerWin32]::SetWindowPos($hwnd, $insertAfter, 0, 0, 0, 0, 0x0013) | Out-Null
        }
    }
    if ($null -ne $script:TrayPinItem) {
        $script:TrayPinItem.Checked = $enabled
    }
}

function Apply-CompactWindowMode([bool]$compact) {
    if ($null -ne $script:ShellForm -and -not $script:ShellForm.IsDisposed) {
        if ($compact -and -not $script:CompactMode -and -not $script:IsMaximized) {
            $script:NormalBounds = @{
                X = $script:ShellForm.Left
                Y = $script:ShellForm.Top
                W = [Math]::Max(460, $script:ShellForm.Width)
                H = [Math]::Max(520, $script:ShellForm.Height)
            }
        } elseif (-not $compact -and $script:CompactMode) {
            $script:CompactBounds = @{
                X = $script:ShellForm.Left
                Y = $script:ShellForm.Top
                W = [Math]::Max(336, $script:ShellForm.Width)
                H = [Math]::Max(304, $script:ShellForm.Height)
            }
        }

        $script:CompactMode = $compact
        $script:IsMaximized = $false
        $script:ShellForm.IsCompactMode = $compact
        $script:ShellForm.IsMaximizedMode = $false
        $script:ShellForm.Padding = New-Object System.Windows.Forms.Padding 0

        $target = if ($compact) {
            if ($null -ne $script:CompactBounds) { $script:CompactBounds } else { Get-CompactCornerBounds }
        } else {
            if ($null -ne $script:NormalBounds) { $script:NormalBounds } else { Get-ProportionalBounds }
        }
        $script:ShellForm.Bounds = New-Object System.Drawing.Rectangle ([int]$target.X), ([int]$target.Y), ([int]$target.W), ([int]$target.H)
        $script:ShellForm.TopMost = $script:AlwaysOnTop
        $script:ShellForm.PostWindowState($false, $script:AlwaysOnTop, $compact)
        return
    }

    $hwnd = Get-AppWindowHandle
    $rect = New-Object ChronometerWin32+RECT
    $hasRect = ($hwnd -ne [IntPtr]::Zero) -and ([ChronometerWin32]::GetWindowRect($hwnd, [ref]$rect))

    if ($compact -and -not $script:CompactMode -and $hasRect) {
        $script:NormalBounds = @{
            X = $rect.Left
            Y = $rect.Top
            W = [Math]::Max(460, $rect.Right - $rect.Left)
            H = [Math]::Max(520, $rect.Bottom - $rect.Top)
        }
    } elseif (-not $compact -and $script:CompactMode -and $hasRect) {
        $script:CompactBounds = @{
            X = $rect.Left
            Y = $rect.Top
            W = [Math]::Max(336, $rect.Right - $rect.Left)
            H = [Math]::Max(304, $rect.Bottom - $rect.Top)
        }
    }

    $script:CompactMode = $compact
    $script:IsMaximized = $false
    if ($hwnd -eq [IntPtr]::Zero) { return }

    $target = if ($compact) {
        if ($null -ne $script:CompactBounds) { $script:CompactBounds } else { Get-CompactCornerBounds }
    } else {
        if ($null -ne $script:NormalBounds) { $script:NormalBounds } else { Get-ProportionalBounds }
    }

    $insertAfter = if ($script:AlwaysOnTop) { [IntPtr](-1) } else { [IntPtr](-2) }
    [ChronometerWin32]::SetWindowPos($hwnd, $insertAfter, [int]$target.X, [int]$target.Y, [int]$target.W, [int]$target.H, 0x0040) | Out-Null
    [ChronometerWin32]::MakeBorderless($hwnd)
}

function Invoke-WindowAction([string]$action) {
    if ($null -ne $script:ShellForm -and -not $script:ShellForm.IsDisposed) {
        if ($action -eq "minimize") {
            $script:ShellForm.WindowState = [System.Windows.Forms.FormWindowState]::Minimized
        }
        elseif ($action -eq "toggle-maximize") {
            if ($script:CompactMode) {
                Apply-CompactWindowMode $false
                return
            }
            $wa = [System.Windows.Forms.Screen]::FromControl($script:ShellForm).WorkingArea
            if (-not $script:IsMaximized) {
                $script:NormalBounds = @{
                    X = $script:ShellForm.Left
                    Y = $script:ShellForm.Top
                    W = [Math]::Max(460, $script:ShellForm.Width)
                    H = [Math]::Max(520, $script:ShellForm.Height)
                }
                $script:IsMaximized = $true
                $script:ShellForm.IsMaximizedMode = $true
                $script:ShellForm.Padding = New-Object System.Windows.Forms.Padding 0
                $script:ShellForm.Bounds = $wa
            } else {
                $script:IsMaximized = $false
                $script:ShellForm.IsMaximizedMode = $false
                $script:ShellForm.Padding = New-Object System.Windows.Forms.Padding 0
                $target = if ($null -ne $script:NormalBounds) { $script:NormalBounds } else { Get-ProportionalBounds }
                $script:ShellForm.Bounds = New-Object System.Drawing.Rectangle ([int]$target.X), ([int]$target.Y), ([int]$target.W), ([int]$target.H)
            }
            $script:ShellForm.PostWindowState($script:IsMaximized, $script:AlwaysOnTop, $script:CompactMode)
        }
        elseif ($action -eq "close") {
            $script:ShouldExit = $true
            $script:HiddenToTray = $false
            $script:ShellForm.Close()
        }
        return
    }

    $hwnd = Get-AppWindowHandle
    if ($hwnd -eq [IntPtr]::Zero) { return }

    if ($action -eq "minimize") {
        [ChronometerWin32]::ShowWindow($hwnd, 6) | Out-Null
    }
    elseif ($action -eq "toggle-maximize") {
        if ($script:CompactMode) {
            Apply-CompactWindowMode $false
            return
        }
        $wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
        if (-not $script:IsMaximized) {
            $rect = New-Object ChronometerWin32+RECT
            if ([ChronometerWin32]::GetWindowRect($hwnd, [ref]$rect)) {
                $script:NormalBounds = @{
                    X = $rect.Left
                    Y = $rect.Top
                    W = [Math]::Max(460, $rect.Right - $rect.Left)
                    H = [Math]::Max(520, $rect.Bottom - $rect.Top)
                }
            }
            $script:IsMaximized = $true
            $insertAfter = if ($script:AlwaysOnTop) { [IntPtr](-1) } else { [IntPtr](-2) }
            [ChronometerWin32]::SetWindowPos($hwnd, $insertAfter, $wa.Left, $wa.Top, $wa.Width, $wa.Height, 0x0040) | Out-Null
            [ChronometerWin32]::MakeBorderless($hwnd)
        } else {
            $script:IsMaximized = $false
            $target = if ($null -ne $script:NormalBounds) { $script:NormalBounds } else { Get-ProportionalBounds }
            $insertAfter = if ($script:AlwaysOnTop) { [IntPtr](-1) } else { [IntPtr](-2) }
            [ChronometerWin32]::SetWindowPos($hwnd, $insertAfter, [int]$target.X, [int]$target.Y, [int]$target.W, [int]$target.H, 0x0040) | Out-Null
            [ChronometerWin32]::MakeBorderless($hwnd)
        }
    }
    elseif ($action -eq "close") {
        $script:ShouldExit = $true
        $script:HiddenToTray = $false
        if ($null -ne $script:browserProc -and -not $script:browserProc.HasExited) {
            try { $script:browserProc.CloseMainWindow() | Out-Null } catch {}
        }
    }
}

function Hide-ToTray {
    if ($null -ne $script:ShellForm -and -not $script:ShellForm.IsDisposed) {
        $script:HiddenToTray = $true
        $script:ShellForm.Hide()
        if ($null -ne $script:NotifyIcon) {
            try {
                $script:NotifyIcon.ShowBalloonTip(1800, "TimeCore", "Програму згорнуто в трей. Натисніть на іконку, щоб розгорнути.", [System.Windows.Forms.ToolTipIcon]::Info)
            } catch {}
        }
        return
    }
    $hwnd = Get-AppWindowHandle
    if ($hwnd -ne [IntPtr]::Zero) {
        $script:HiddenToTray = $true
        [ChronometerWin32]::ShowWindow($hwnd, 0) | Out-Null
        if ($null -ne $script:NotifyIcon) {
            try {
                $script:NotifyIcon.ShowBalloonTip(1800, "TimeCore", "Програму згорнуто в трей. Натисніть на іконку, щоб розгорнути.", [System.Windows.Forms.ToolTipIcon]::Info)
            } catch {}
        }
    }
}

function Restore-FromTray {
    $script:HiddenToTray = $false
    if ($null -ne $script:ShellForm -and -not $script:ShellForm.IsDisposed) {
        $script:ShellForm.Show()
        if ($script:ShellForm.WindowState -eq [System.Windows.Forms.FormWindowState]::Minimized) {
            $script:ShellForm.WindowState = [System.Windows.Forms.FormWindowState]::Normal
        }
        $script:ShellForm.Activate()
        $script:ShellForm.TopMost = $script:AlwaysOnTop
        return
    }
    $hwnd = Get-AppWindowHandle
    if ($hwnd -ne [IntPtr]::Zero) {
        [ChronometerWin32]::ShowWindow($hwnd, 9) | Out-Null
        [ChronometerWin32]::MakeBorderless($hwnd)
        [ChronometerWin32]::SetForegroundWindow($hwnd) | Out-Null
        if ($script:AlwaysOnTop) {
            Apply-AlwaysOnTop $true
        }
    }
}

function New-ChronometerTrayIcon {
    $icoPath = Join-Path $AppDir "TimeCore.ico"
    if (Test-Path $icoPath -PathType Leaf) {
        try {
            return (New-Object System.Drawing.Icon($icoPath))
        } catch {}
    }

    $pngPath = Join-Path $AppDir "TimeCore_Icon.png"
    if (Test-Path $pngPath -PathType Leaf) {
        try {
            $srcBmp = [System.Drawing.Bitmap]::FromFile($pngPath)
            $resized = New-Object System.Drawing.Bitmap 64, 64
            $gr = [System.Drawing.Graphics]::FromImage($resized)
            $gr.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $gr.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
            $gr.DrawImage($srcBmp, 0, 0, 64, 64)
            $gr.Dispose()
            $srcBmp.Dispose()
            $hIconFromPng = $resized.GetHicon()
            return [System.Drawing.Icon]::FromHandle($hIconFromPng)
        } catch {}
    }

    $bmp = New-Object System.Drawing.Bitmap 32, 32
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)

    $bgBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 23, 29, 37))
    $g.FillEllipse($bgBrush, 2, 2, 28, 28)

    $ringPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 102, 192, 244)), 2.5
    $g.DrawEllipse($ringPen, 3, 3, 26, 26)

    $handPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 102, 192, 244)), 2.2
    $handPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $handPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $g.DrawLine($handPen, 16, 16, 22, 10)
    $g.DrawLine($handPen, 16, 16, 16, 8)

    $g.Dispose()
    $bgBrush.Dispose()
    $ringPen.Dispose()
    $handPen.Dispose()

    $hIcon = $bmp.GetHicon()
    $icon = [System.Drawing.Icon]::FromHandle($hIcon)
    return $icon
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
    $sameVersionRunning = $false
    try {
        $existingStatus = Invoke-RestMethod -Uri ($BaseUrl + "api/windows/status") -Method Get -TimeoutSec 2
        if ($null -ne $existingStatus -and ([string]$existingStatus.appVersion) -eq "${safeAppVersion}") {
            $sameVersionRunning = $true
        }
    } catch {}

    if ($sameVersionRunning) {
        try {
            $showBody = '{"action":"show"}'
            Invoke-RestMethod -Uri ($BaseUrl + "api/windows/tray") -Method Post -ContentType "application/json" -Body $showBody -TimeoutSec 2 | Out-Null
            exit 0
        } catch {}
    }

    # Terminate any older host.ps1 or legacy browser --app windows holding/targeting port $Port
    try {
        $procs = @()
        try {
            $procs = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue)
        } catch {
            $procs = @(Get-WmiObject Win32_Process -ErrorAction SilentlyContinue)
        }
        foreach ($p in $procs) {
            if ([int]$p.ProcessId -eq $PID) { continue }
            $pName = [string]$p.Name
            $pCmd = [string]$p.CommandLine
            if (($pName -match '^(powershell|pwsh)\\.exe$' -and $pCmd -match 'host\\.ps1') -or
                ($pName -match '^(msedge|chrome)\\.exe$' -and $pCmd -match "127\\.0\\.0\\.1:$Port")) {
                try { Stop-Process -Id ([int]$p.ProcessId) -Force -ErrorAction SilentlyContinue } catch {}
            }
        }
    } catch {}

    $startedAfterTakeover = $false
    for ($attempt = 0; $attempt -lt 12; $attempt++) {
        Start-Sleep -Milliseconds 200
        $listener = New-Object System.Net.HttpListener
        $listener.Prefixes.Add($BaseUrl)
        try {
            $listener.Start()
            $startedAfterTakeover = $true
            break
        } catch {
            try { $listener.Close() } catch {}
        }
    }

    if (-not $startedAfterTakeover) {
        try {
            $showBody = '{"action":"show"}'
            Invoke-RestMethod -Uri ($BaseUrl + "api/windows/tray") -Method Post -ContentType "application/json" -Body $showBody -TimeoutSec 2 | Out-Null
        } catch {}
        exit 0
    }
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

function Handle-HttpContext($context) {
    $request = $context.Request
    $response = $context.Response
    $rawPath = $request.Url.AbsolutePath

    try {
        if ($rawPath -eq "/api/windows/status" -and $request.HttpMethod -eq "GET") {
            $cfg = Get-UpdateConfig
            Send-JsonResponse $response 200 @{
                isWindowsHost = $true
                autostart     = (Get-AutostartEnabled)
                alwaysOnTop   = $script:AlwaysOnTop
                compactMode   = $script:CompactMode
                isMaximized   = $script:IsMaximized
                hiddenToTray  = $script:HiddenToTray
                repo          = $cfg.repo
                branch        = $cfg.branch
                autoUpdate    = $cfg.autoUpdate
                installedSha  = $cfg.installedSha
                appVersion    = $cfg.appVersion
            }
        }
        elseif ($rawPath -eq "/api/windows/always-on-top" -and $request.HttpMethod -eq "POST") {
            $reader = New-Object System.IO.StreamReader($request.InputStream, $request.ContentEncoding)
            $body = $reader.ReadToEnd()
            $reader.Close()
            $payload = $body | ConvertFrom-Json
            Apply-AlwaysOnTop ([bool]$payload.enabled)
            Send-JsonResponse $response 200 @{
                isWindowsHost = $true
                alwaysOnTop   = $script:AlwaysOnTop
            }
        }
        elseif ($rawPath -eq "/api/windows/window-mode" -and $request.HttpMethod -eq "POST") {
            $reader = New-Object System.IO.StreamReader($request.InputStream, $request.ContentEncoding)
            $body = $reader.ReadToEnd()
            $reader.Close()
            $payload = $body | ConvertFrom-Json
            Apply-CompactWindowMode ([bool]$payload.compact)
            Send-JsonResponse $response 200 @{
                isWindowsHost = $true
                compactMode   = $script:CompactMode
                isMaximized   = $script:IsMaximized
            }
        }
        elseif ($rawPath -eq "/api/windows/window-action" -and $request.HttpMethod -eq "POST") {
            $reader = New-Object System.IO.StreamReader($request.InputStream, $request.ContentEncoding)
            $body = $reader.ReadToEnd()
            $reader.Close()
            $payload = $body | ConvertFrom-Json
            if ([string]$payload.action -eq "close" -and $null -ne $script:ShellForm -and -not $script:ShellForm.IsDisposed) {
                $script:ShouldExit = $true
                $script:HiddenToTray = $false
                Send-JsonResponse $response 200 @{
                    isWindowsHost = $true
                    isMaximized   = $script:IsMaximized
                }
                $script:ShellForm.BeginInvoke([System.Action]{ $script:ShellForm.Close() }) | Out-Null
            } else {
                Invoke-WindowAction ([string]$payload.action)
                Send-JsonResponse $response 200 @{
                    isWindowsHost = $true
                    isMaximized   = $script:IsMaximized
                }
            }
        }
        elseif ($rawPath -eq "/api/windows/drag-begin" -and $request.HttpMethod -eq "POST") {
            if ($null -ne $script:ShellForm -and -not $script:ShellForm.IsDisposed) {
                $script:ShellForm.BeginNativeDrag()
            } else {
                $hwnd = Get-AppWindowHandle
                if ($hwnd -ne [IntPtr]::Zero -and -not $script:IsMaximized) {
                    [ChronometerWin32]::TrackDrag($hwnd)
                    $rect = New-Object ChronometerWin32+RECT
                    if ([ChronometerWin32]::GetWindowRect($hwnd, [ref]$rect)) {
                        if ($script:CompactMode) {
                            $script:CompactBounds = @{
                                X = $rect.Left
                                Y = $rect.Top
                                W = [Math]::Max(336, $rect.Right - $rect.Left)
                                H = [Math]::Max(304, $rect.Bottom - $rect.Top)
                            }
                        } else {
                            $script:NormalBounds = @{
                                X = $rect.Left
                                Y = $rect.Top
                                W = [Math]::Max(460, $rect.Right - $rect.Left)
                                H = [Math]::Max(520, $rect.Bottom - $rect.Top)
                            }
                        }
                    }
                }
            }
            Send-JsonResponse $response 200 @{ ok = $true }
        }
        elseif ($rawPath -eq "/api/windows/tray" -and $request.HttpMethod -eq "POST") {
            $reader = New-Object System.IO.StreamReader($request.InputStream, $request.ContentEncoding)
            $body = $reader.ReadToEnd()
            $reader.Close()
            $payload = $body | ConvertFrom-Json
            $action = [string]$payload.action
            if ($action -eq "show") {
                Restore-FromTray
            } else {
                Hide-ToTray
            }
            Send-JsonResponse $response 200 @{
                isWindowsHost = $true
                hiddenToTray  = $script:HiddenToTray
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
            if ($null -ne $payload.installedSha -and -not [string]::IsNullOrWhiteSpace($payload.installedSha) -and [string]::IsNullOrWhiteSpace($cfg.installedSha)) {
                $cfg.installedSha = [string]$payload.installedSha
            }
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
                    if ($result.updated -and $result.hostUpdated -and (Test-Path $ExePath -PathType Leaf)) {
                        $script:ShouldExit = $true
                        Start-Process -FilePath $env:ComSpec -ArgumentList @("/c", ('ping -n 2 127.0.0.1 >nul & start "" "' + $ExePath + '"')) -WindowStyle Hidden | Out-Null
                        if ($null -ne $script:ShellForm -and -not $script:ShellForm.IsDisposed) {
                            $script:ShellForm.BeginInvoke([System.Action]{ $script:ShellForm.Close() }) | Out-Null
                        }
                    }
                } catch {
                    $detail = $_.Exception.Message
                    Send-JsonResponse $response 502 @{ updated = $false; error = "Помилка завантаження оновлення з GitHub: $detail" }
                }
            }
        }
        elseif ($rawPath -eq "/api/steam/free-games" -and $request.HttpMethod -eq "GET") {
            try {
                $qForce = $request.QueryString["force"]
                $forceFetch = ($qForce -eq "1" -or $qForce -eq "true")
                $steamData = Get-SteamFreeGamesData $forceFetch
                Send-JsonResponse $response 200 $steamData
            } catch {
                Send-JsonResponse $response 502 @{ error = "Не вдалося завантажити роздачі зі спільнот Steam." }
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

try { [ChronometerWin32]::SetProcessDPIAware() | Out-Null } catch {}
[System.Windows.Forms.Application]::EnableVisualStyles()
$appIcon = New-ChronometerTrayIcon
$script:NotifyIcon = New-Object System.Windows.Forms.NotifyIcon
$script:NotifyIcon.Icon = $appIcon
$script:NotifyIcon.Text = "TimeCore"
$script:NotifyIcon.Visible = $true

$trayMenu = New-Object System.Windows.Forms.ContextMenuStrip
$trayShowItem = New-Object System.Windows.Forms.ToolStripMenuItem "Показати TimeCore"
$trayShowItem.Add_Click({ Restore-FromTray })

$script:TrayPinItem = New-Object System.Windows.Forms.ToolStripMenuItem "Закріпити поверх всіх вікон"
$script:TrayPinItem.Add_Click({ Apply-AlwaysOnTop (-not $script:AlwaysOnTop) })

$trayExitItem = New-Object System.Windows.Forms.ToolStripMenuItem "Вийти"
$trayExitItem.Add_Click({
    $script:ShouldExit = $true
    if ($null -ne $script:ShellForm -and -not $script:ShellForm.IsDisposed) {
        $script:ShellForm.Close()
    } else {
        $hwnd = Get-AppWindowHandle
        if ($hwnd -ne [IntPtr]::Zero -and $null -ne $script:browserProc -and -not $script:browserProc.HasExited) {
            try { $script:browserProc.CloseMainWindow() | Out-Null } catch {}
        }
    }
})

$trayMenu.Items.Add($trayShowItem) | Out-Null
$trayMenu.Items.Add($script:TrayPinItem) | Out-Null
$trayMenu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator)) | Out-Null
$trayMenu.Items.Add($trayExitItem) | Out-Null

$script:NotifyIcon.ContextMenuStrip = $trayMenu
$script:NotifyIcon.Add_MouseClick({
    param($sender, $e)
    if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) {
        Restore-FromTray
    }
})

$wvErrorLogPath = Join-Path $AppDir "webview2-error.log"
$wvInitError = ""
$webViewReady = $false
try {
    Initialize-WebViewHostType
    $webViewReady = $true
    if (Test-Path $wvErrorLogPath) { Remove-Item -Path $wvErrorLogPath -Force -ErrorAction SilentlyContinue }
} catch {
    $webViewReady = $false
    $wvInitError = ($_ | Out-String)
    try { Set-Content -Path $wvErrorLogPath -Value $wvInitError -Encoding UTF8 } catch {}
}

try {
    if ($webViewReady) {
        if ($null -eq [System.Threading.SynchronizationContext]::Current) {
            [System.Threading.SynchronizationContext]::SetSynchronizationContext((New-Object System.Windows.Forms.WindowsFormsSynchronizationContext))
        }

        $profileDir = Join-Path $env:LocalAppData "TimeCore\\WebView2"
        if (-not (Test-Path $profileDir)) {
            New-Item -ItemType Directory -Path $profileDir -Force | Out-Null
        }

        $bounds = Get-ProportionalBounds
        $script:ShellForm = New-Object ChronometerShellForm -ArgumentList @($BaseUrl, $profileDir)
        $script:ShellForm.Icon = $appIcon
        $script:ShellForm.Bounds = New-Object System.Drawing.Rectangle ([int]$bounds.X), ([int]$bounds.Y), ([int]$bounds.W), ([int]$bounds.H)

        $script:ShellForm.OnCaptionDoubleClick = [System.Action]{
            Invoke-WindowAction "toggle-maximize"
        }

        $script:ShellForm.OnWebViewFailed = [System.Action[string]]{
            param($errMsg)
            $script:UseFallbackEdge = $true
            try { Set-Content -Path $wvErrorLogPath -Value $errMsg -Encoding UTF8 } catch {}
            [System.Windows.Forms.MessageBox]::Show(
                "Не вдалося ініціалізувати безрамкове вікно WebView2.\`n\`nДеталі збережено у: $wvErrorLogPath\`n\`n$errMsg",
                "TimeCore — Помилка WebView2",
                [System.Windows.Forms.MessageBoxButtons]::OK,
                [System.Windows.Forms.MessageBoxIcon]::Error
            ) | Out-Null
            $script:ShellForm.Close()
        }

        $apiDelegate = [System.Action[System.Net.HttpListenerContext]]{
            param($ctx)
            Handle-HttpContext $ctx
        }

        $null = $script:ShellForm.Handle
        [ChronometerHttpBridge]::StartLoop($listener, $script:ShellForm, $DistDir, $apiDelegate)
        [System.Windows.Forms.Application]::Run($script:ShellForm)
    }

    if (-not $webViewReady) {
        [System.Windows.Forms.MessageBox]::Show(
            "Не вдалося запустити безрамкове вікно WebView2. Переконайтеся, що розпаковано всю папку TimeCore та встановлено Microsoft Edge WebView2 Runtime.\`n\`nЛог помилки: $wvErrorLogPath",
            "TimeCore — Помилка запуску",
            [System.Windows.Forms.MessageBoxButtons]::OK,
            [System.Windows.Forms.MessageBoxIcon]::Error
        ) | Out-Null
    }
} finally {
    if ($null -ne $script:NotifyIcon) {
        $script:NotifyIcon.Visible = $false
        $script:NotifyIcon.Dispose()
    }
    if ($listener.IsListening) {
        $listener.Stop()
    }
    $listener.Close()
}
`;
}

export function buildReadmeUa(): string {
  return `\uFEFFTIMECORE — ПОРТАТИВНА ПРОГРАМА ДЛЯ WINDOWS (БЕЗ ВСТАНОВЛЕННЯ)
==================================================================

ЯК ЗАПУСТИТИ:
1. Розпакуйте цей ZIP-архів у будь-яку зручну папку (наприклад, на Робочий стіл або флешку).
2. Двічі натисніть файл TimeCore.exe.
3. Програма відкриється у чистому безрамковому вікні (без системної оболонки браузера) без інсталяції.

АВТОЗАПУСК ІЗ WINDOWS:
- Перемикач «Автоматичний запуск із Windows» доступний безпосередньо всередині інтерфейсу програми.
- При ввімкненні запис додається до автозавантаження поточного користувача Windows (HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run), права адміністратора не потрібні.

ОНОВЛЕННЯ З GITHUB:
- Офіційний репозиторій оновлень зафіксовано: https://github.com/ArtemLeonidovich/Alarm-watch-UKR (гілка за замовчуванням: main).
- Програма завантажує та оновлює версію напряму з репозиторію GitHub без потреби в окремих ZIP-релізах (за потреби портативний Node.js завантажується автоматично в папку app\\runtime\\node).
`;
}
