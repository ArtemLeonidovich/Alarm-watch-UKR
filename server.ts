import express from 'express';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import { fileURLToPath } from 'url';
import { build as viteBuild, createServer as createViteServer } from 'vite';
import {
  buildChronometerVbs,
  buildHostPs1,
  buildReadmeUa,
  buildStartCmd,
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

async function ensureDistBuilt(): Promise<string> {
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  if (!fs.existsSync(distIndex)) {
    await viteBuild({
      root: __dirname,
      logLevel: 'silent',
    });
  }
  return distDir;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // Web preview / cloud server stub for Windows host detection
  app.get('/api/windows/status', (_req, res) => {
    res.json({
      isWindowsHost: false,
      autostart: false,
    });
  });

  // Download zero-install Windows Portable ZIP
  app.get('/api/download-windows', async (req, res) => {
    try {
      const autostart = req.query.autostart === '1' || req.query.autostart === 'true';
      const distDir = await ensureDistBuilt();
      const zip = new JSZip();

      const files = collectFilesRecursively(distDir, distDir);
      for (const relPath of files) {
        const fileData = fs.readFileSync(path.join(distDir, relPath));
        const normalized = relPath.split(path.sep).join('/');
        zip.file(`Chronometer/app/dist/${normalized}`, fileData);
      }

      zip.file('Chronometer/Chronometer.vbs', buildChronometerVbs());
      zip.file('Chronometer/Start-Chronometer.cmd', buildStartCmd());
      zip.file('Chronometer/app/host.ps1', buildHostPs1(autostart));
      zip.file('Chronometer/README-UA.txt', buildReadmeUa());

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="Chronometer-Windows-Portable.zip"'
      );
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
