import { APP_VERSION } from '../version.ts';

export const LOCKED_GITHUB_REPO_URL =
  'https://github.com/ArtemLeonidovich/Alarm-watch-UKR';
export const LOCKED_GITHUB_REPO_SLUG = 'ArtemLeonidovich/Alarm-watch-UKR';
export const DEFAULT_GITHUB_BRANCH = 'main';
export const DEFAULT_APP_VERSION = APP_VERSION;

export function normalizeAppVersion(rawVersion?: string | null): string {
  if (!rawVersion) return DEFAULT_APP_VERSION;
  const match = rawVersion.trim().match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return DEFAULT_APP_VERSION;
  return `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}`;
}

export function isVersionLower(a: string, b: string): boolean {
  const pa = normalizeAppVersion(a).split('.').map(Number);
  const pb = normalizeAppVersion(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i];
  }
  return false;
}

export function incrementAppVersion(rawVersion?: string | null): string {
  const normalized = normalizeAppVersion(rawVersion);
  const [major, minor, patch] = normalized.split('.').map(Number);
  return `${major}.${minor}.${patch + 1}`;
}

export interface GitHubUpdateCheckResult {
  repo: string;
  branch: string;
  latestSha: string;
  shortSha: string;
  commitMessage: string;
  commitDate: string;
  releaseTag: string | null;
  releaseUrl: string | null;
  hasPortableAsset: boolean;
  htmlUrl: string;
}

export function parseGitHubRepo(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Accept full GitHub URLs like https://github.com/owner/repo(.git)
  const urlMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git|\/.*)?$/i
  );
  if (urlMatch) {
    return `${urlMatch[1]}/${urlMatch[2]}`;
  }

  // Accept owner/repo format
  const shortMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/);
  if (shortMatch) {
    return `${shortMatch[1]}/${shortMatch[2]}`;
  }

  return null;
}
