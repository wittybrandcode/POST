/**
 * Single source of truth for the unified POST release version and repository metadata.
 * Managed atomically via `npm run version:bump -- <patch|minor|major|X.Y.Z>` across:
 * package.json ("1.1.0-beta.1"), src-tauri/tauri.conf.json, src-tauri/Cargo.toml, and public/sw.js.
 */
export const APP_VERSION = '1.1' as const;
export const APP_SEMVER = '1.1.0-beta.1' as const;
export const APP_RELEASE_LABEL = 'POST V1.1.0-beta.1' as const;
export const APP_REPO_SLUG = 'wittybrandcode/POST' as const;
export const APP_REPO_URL = `https://github.com/${APP_REPO_SLUG}` as const;
export const APP_RELEASES_URL = `${APP_REPO_URL}/releases` as const;
export const APP_LATEST_RELEASE_API = `https://api.github.com/repos/${APP_REPO_SLUG}/releases/latest` as const;

export function getAppBuildNumber(): number {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  const raw = env?.VITE_APP_BUILD_NUMBER?.trim();
  if (!raw) return 0;
  const num = Number.parseInt(raw, 10);
  return Number.isInteger(num) && num > 0 ? num : 0;
}

export function formatReleaseCopyText(
  semver: string = APP_SEMVER,
  repoUrl: string = APP_REPO_URL,
  buildNumber: number = 0,
): string {
  const buildSuffix = buildNumber > 0 ? ` (build #${buildNumber})` : '';
  return `POST v${semver}${buildSuffix} — ${repoUrl}`;
}
