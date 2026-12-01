import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const SEMVER_REGEX = /^(\d+)\.(\d+)\.(\d+)$/;

function parseSemver(raw?: string | null): [number, number, number] | null {
  if (!raw) return null;
  const match = raw.trim().match(SEMVER_REGEX);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a) ?? [1, 1, 0];
  const pb = parseSemver(b) ?? [1, 1, 0];
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

function incrementPatch(version: string): string {
  const [major, minor, patch] = parseSemver(version) ?? [1, 1, 0];
  return `${major}.${minor}.${patch + 1}`;
}

function collectSourceFiles(dirPath: string, rootDir: string, out: string[]): void {
  if (!fs.existsSync(dirPath)) return;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === '.git'
    ) {
      continue;
    }
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(fullPath, rootDir, out);
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, fullPath).split(path.sep).join('/');
      if (rel === 'src/version.ts') continue;
      out.push(rel);
    }
  }
}

function computeSourceFingerprint(rootDir: string): string {
  const files: string[] = [];
  collectSourceFiles(path.join(rootDir, 'src'), rootDir, files);

  for (const rootFile of ['index.html', 'server.ts', 'vite.config.ts']) {
    const fullPath = path.join(rootDir, rootFile);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      files.push(rootFile);
    }
  }

  files.sort();
  const hash = crypto.createHash('sha256');
  for (const rel of files) {
    const fullPath = path.join(rootDir, rel);
    hash.update(rel);
    hash.update('\0');
    hash.update(fs.readFileSync(fullPath));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 16);
}

export function readPackageVersion(rootDir: string): string {
  try {
    const pkgPath = path.join(rootDir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      version?: string;
    };
    const parsed = parseSemver(pkg.version);
    if (parsed) return `${parsed[0]}.${parsed[1]}.${parsed[2]}`;
  } catch {
    // Ignore read errors
  }
  return '1.1.0';
}

function readVersionTs(rootDir: string): {
  version: string | null;
  fingerprint: string | null;
  lastUpdatedAt: string | null;
} {
  try {
    const versionTsPath = path.join(rootDir, 'src', 'version.ts');
    if (!fs.existsSync(versionTsPath)) {
      return { version: null, fingerprint: null, lastUpdatedAt: null };
    }
    const content = fs.readFileSync(versionTsPath, 'utf8');
    const verMatch = content.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
    const fpMatch = content.match(/SOURCE_FINGERPRINT\s*=\s*['"]([^'"]*)['"]/);
    const updatedMatch = content.match(/LAST_UPDATED_AT\s*=\s*['"]([^'"]*)['"]/);
    return {
      version: verMatch ? verMatch[1] : null,
      fingerprint: fpMatch ? fpMatch[1] : null,
      lastUpdatedAt: updatedMatch ? updatedMatch[1] : null,
    };
  } catch {
    return { version: null, fingerprint: null, lastUpdatedAt: null };
  }
}

export function syncAppVersion(rootDir: string): string {
  const pkgVersion = readPackageVersion(rootDir);
  const {
    version: tsVersion,
    fingerprint: savedFingerprint,
    lastUpdatedAt: savedLastUpdatedAt,
  } = readVersionTs(rootDir);

  let effectiveVersion = pkgVersion;
  if (tsVersion && parseSemver(tsVersion) && compareSemver(tsVersion, pkgVersion) > 0) {
    effectiveVersion = tsVersion;
  }

  if (process.env.CHRONOMETER_SKIP_AUTO_BUMP === '1') {
    return effectiveVersion;
  }

  try {
    const currentFingerprint = computeSourceFingerprint(rootDir);
    const codeChanged =
      !savedFingerprint || savedFingerprint !== currentFingerprint;

    let nextVersion = effectiveVersion;
    if (codeChanged) {
      nextVersion = incrementPatch(effectiveVersion);
    }

    const nextLastUpdatedAt =
      codeChanged || !savedLastUpdatedAt
        ? new Date().toISOString()
        : savedLastUpdatedAt;

    const versionTsPath = path.join(rootDir, 'src', 'version.ts');
    const nextVersionTsContent =
      `// Автоматично синхронізується при кожній правці коду\n` +
      `export const APP_VERSION = '${nextVersion}';\n` +
      `export const SOURCE_FINGERPRINT = '${currentFingerprint}';\n` +
      `export const LAST_UPDATED_AT = '${nextLastUpdatedAt}';\n`;

    if (
      codeChanged ||
      tsVersion !== nextVersion ||
      savedFingerprint !== currentFingerprint ||
      savedLastUpdatedAt !== nextLastUpdatedAt
    ) {
      fs.writeFileSync(versionTsPath, nextVersionTsContent, 'utf8');
    }

    const pkgPath = path.join(rootDir, 'package.json');
    const pkgRaw = fs.readFileSync(pkgPath, 'utf8');
    const pkgJson = JSON.parse(pkgRaw) as Record<string, unknown>;
    if (pkgJson.version !== nextVersion) {
      pkgJson.version = nextVersion;
      fs.writeFileSync(pkgPath, `${JSON.stringify(pkgJson, null, 2)}\n`, 'utf8');
    }

    return nextVersion;
  } catch {
    return effectiveVersion;
  }
}
