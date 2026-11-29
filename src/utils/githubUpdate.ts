export const LOCKED_GITHUB_REPO_URL =
  'https://github.com/ArtemLeonidovich/Alarm-watch-UKR';
export const LOCKED_GITHUB_REPO_SLUG = 'ArtemLeonidovich/Alarm-watch-UKR';
export const DEFAULT_GITHUB_BRANCH = 'main';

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
