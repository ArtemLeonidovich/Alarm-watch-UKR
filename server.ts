import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import { fileURLToPath } from 'url';
import { build as viteBuild, createServer as createViteServer } from 'vite';
import {
  processVoiceOrTextCommand,
  type TimerContextPayload,
} from './src/server/geminiAssistant.ts';
import { fetchSteamFreeGames } from './src/server/steamFreeGames.ts';
import { LOCKED_GITHUB_REPO_SLUG } from './src/utils/githubUpdate.ts';
import { buildTimeCoreExe } from './src/windows/peLauncherBuilder.ts';
import {
  readPackageVersion,
  syncAppVersion,
} from './scripts/syncVersion.ts';
import {
  buildHostPs1,
  buildReadmeUa,
  buildShellConfigJson,
} from './src/windows/portableScripts.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;

function collectFilesRecursively(dirPath: string, baseDir: string): string[] {
  const results: string[] = [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursively(fullPath, baseDir));
    } else if (entry.isFile()) {
      results.push(path.relative(baseDir, fullPath));
    }
  }
  return results;
}

function getLatestMtimeMs(targetPath: string): number {
  if (!fs.existsSync(targetPath)) return 0;
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) return stat.mtimeMs;
  if (!stat.isDirectory()) return 0;
  let maxMtime = stat.mtimeMs;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') {
      continue;
    }
    const childMax = getLatestMtimeMs(path.join(targetPath, entry.name));
    if (childMax > maxMtime) maxMtime = childMax;
  }
  return maxMtime;
}

async function ensureDistBuilt(): Promise<string> {
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  let needsBuild = !fs.existsSync(distIndex);
  if (!needsBuild) {
    const distMtime = fs.statSync(distIndex).mtimeMs;
    const latestSourceMtime = Math.max(
      getLatestMtimeMs(path.join(__dirname, 'src')),
      getLatestMtimeMs(path.join(__dirname, 'public')),
      getLatestMtimeMs(path.join(__dirname, 'index.html')),
      getLatestMtimeMs(path.join(__dirname, 'package.json')),
      getLatestMtimeMs(path.join(__dirname, 'vite.config.ts'))
    );
    if (latestSourceMtime > distMtime) {
      needsBuild = true;
    }
  }
  if (needsBuild) {
    await viteBuild({
      root: __dirname,
      logLevel: 'silent',
    });
  }
  return distDir;
}

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    syncAppVersion(__dirname);
  }
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // Gemini Voice Assistant endpoint
  app.post('/api/gemini/voice-assistant', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        audioBase64?: string;
        mimeType?: string;
        textCommand?: string;
        speakReply?: boolean;
        context?: TimerContextPayload;
      };
      const result = await processVoiceOrTextCommand({
        audioBase64: body.audioBase64,
        mimeType: body.mimeType,
        textCommand: body.textCommand,
        speakReply: body.speakReply,
        context: body.context ?? {
          status: 'idle',
          initialSeconds: 300,
          remainingSeconds: 300,
          timerLabel: '',
          currentTime: new Date().toLocaleTimeString('uk-UA'),
        },
      });
      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Не вдалося обробити голосову команду Gemini.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
      res.status(status).json({ error: message });
    }
  });

  // Steam free games RSS aggregator endpoint
  app.get('/api/steam/free-games', async (req, res) => {
    try {
      const force = req.query.force === '1' || req.query.force === 'true';
      const data = await fetchSteamFreeGames(force);
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch {
      res.status(502).json({
        error: 'Не вдалося завантажити роздачі зі спільнот Steam.',
      });
    }
  });

  // Web preview / cloud server status endpoint
  app.get('/api/windows/status', (_req, res) => {
    res.json({
      isWindowsHost: false,
      autostart: false,
      alwaysOnTop: false,
      compactMode: false,
      isMaximized: false,
      hiddenToTray: false,
      repo: LOCKED_GITHUB_REPO_SLUG,
      branch: process.env.GITHUB_BRANCH ?? 'main',
      autoUpdate: false,
      installedSha: '',
      appVersion: readPackageVersion(__dirname),
    });
  });

  // Real GitHub repository update check endpoint
  app.get('/api/update/check', async (req, res) => {
    const branch = String(req.query.branch ?? process.env.GITHUB_BRANCH ?? 'main').trim() || 'main';
    const repo = LOCKED_GITHUB_REPO_SLUG;

    const headers: Record<string, string> = {
      'User-Agent': 'TimeCore-App',
      Accept: 'application/vnd.github+json',
    };

    try {
      let effectiveBranch = branch;
      let commitResp = await fetch(
        `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(effectiveBranch)}`,
        { headers }
      );

      if (commitResp.status === 404 || commitResp.status === 422) {
        const repoResp = await fetch(`https://api.github.com/repos/${repo}`, {
          headers,
        });
        if (repoResp.ok) {
          const repoMeta = (await repoResp.json()) as { default_branch?: string };
          if (
            repoMeta.default_branch &&
            repoMeta.default_branch !== effectiveBranch
          ) {
            effectiveBranch = repoMeta.default_branch;
            commitResp = await fetch(
              `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(effectiveBranch)}`,
              { headers }
            );
          }
        }
      }

      if (commitResp.status === 404 || commitResp.status === 422) {
        res.status(404).json({
          error: `Репозиторій «${repo}» або гілку «${effectiveBranch}» не знайдено (або він приватний).`,
        });
        return;
      }
      if (commitResp.status === 403 || commitResp.status === 429) {
        res.status(429).json({
          error: 'Перевищено ліміт запитів GitHub API. Спробуйте пізніше.',
        });
        return;
      }
      if (!commitResp.ok) {
        res.status(502).json({
          error: `Помилка GitHub API (код ${commitResp.status}).`,
        });
        return;
      }

      const commitData = (await commitResp.json()) as {
        sha?: string;
        commit?: {
          message?: string;
          committer?: { date?: string };
        };
      };

      let releaseTag: string | null = null;
      let releaseUrl: string | null = null;
      let hasPortableAsset = false;

      try {
        const relResp = await fetch(
          `https://api.github.com/repos/${repo}/releases/latest`,
          { headers }
        );
        if (relResp.ok) {
          const relData = (await relResp.json()) as {
            tag_name?: string;
            html_url?: string;
            assets?: Array<{ name?: string }>;
          };
          releaseTag = relData.tag_name ?? null;
          releaseUrl = relData.html_url ?? null;
          hasPortableAsset = Boolean(
            relData.assets?.some((a) => a.name?.toLowerCase().endsWith('.zip'))
          );
        }
      } catch {
        // Releases are optional; commit check is sufficient
      }

      const latestSha = commitData.sha ?? '';
      const shortSha = latestSha.slice(0, 7);
      const commitMessage = (commitData.commit?.message ?? '').split('\n')[0].trim();
      const commitDate = commitData.commit?.committer?.date ?? '';

      res.json({
        repo,
        branch: effectiveBranch,
        latestSha,
        shortSha,
        commitMessage,
        commitDate,
        releaseTag,
        releaseUrl,
        hasPortableAsset,
        htmlUrl: `https://github.com/${repo}`,
      });
    } catch {
      res.status(502).json({
        error: 'Не вдалося з’єднатися з GitHub для перевірки оновлень.',
      });
    }
  });

  // Download zero-install Windows Portable ZIP
  app.get('/api/download-windows', async (req, res) => {
    try {
      const autostart = req.query.autostart === '1' || req.query.autostart === 'true';
      const autoUpdate = req.query.autoUpdate === '1' || req.query.autoUpdate === 'true';
      const repo = LOCKED_GITHUB_REPO_SLUG;
      const branch = String(req.query.branch ?? 'main').trim() || 'main';

      const distDir = await ensureDistBuilt();
      const zip = new JSZip();

      const files = collectFilesRecursively(distDir, distDir);
      for (const relPath of files) {
        const fileData = fs.readFileSync(path.join(distDir, relPath));
        const normalized = relPath.split(path.sep).join('/');
        zip.file(`TimeCore/app/dist/${normalized}`, fileData);
      }

      const webview2Dir = path.resolve(__dirname, 'src', 'windows', 'webview2');
      if (fs.existsSync(webview2Dir)) {
        const wvFiles = collectFilesRecursively(webview2Dir, webview2Dir);
        for (const relPath of wvFiles) {
          const fileData = fs.readFileSync(path.join(webview2Dir, relPath));
          const normalized = relPath.split(path.sep).join('/');
          zip.file(`TimeCore/app/webview2/${normalized}`, fileData);
        }
      }

      const icoPath = path.resolve(__dirname, 'src', 'windows', 'TimeCore.ico');
      if (fs.existsSync(icoPath)) {
        zip.file('TimeCore/app/TimeCore.ico', fs.readFileSync(icoPath));
      }
      const iconPngPath = path.resolve(
        __dirname,
        'public',
        'assets',
        'aistudio',
        'TimeCore_Icon_ea425a8a.png'
      );
      if (fs.existsSync(iconPngPath)) {
        zip.file('TimeCore/app/TimeCore_Icon.png', fs.readFileSync(iconPngPath));
      }

      zip.file('TimeCore/TimeCore.exe', buildTimeCoreExe());
      zip.file(
        'TimeCore/app/host.ps1',
        buildHostPs1({
          autostart,
          repo,
          branch,
          autoUpdate,
          appVersion: readPackageVersion(__dirname),
        })
      );
      zip.file('TimeCore/app/shell-config.json', buildShellConfigJson());
      zip.file('TimeCore/README-UA.txt', buildReadmeUa());

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="TimeCore-Windows-Portable.zip"'
      );
      res.setHeader(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, proxy-revalidate'
      );
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch (err) {
      console.error('Failed to build Windows portable package:', err);
      res.status(500).json({ error: 'Не вдалося зібрати архів для Windows' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
