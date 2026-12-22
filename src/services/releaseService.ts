import {
  APP_VERSION,
  APP_LATEST_RELEASE_URL,
  GITHUB_API_LATEST_RELEASE,
} from '../lib/constants';

export interface GitHubReleaseInfo {
  tagName: string;
  version: string;
  name: string;
  publishedAt: string;
  publishedDateFormatted: string;
  htmlUrl: string;
  apkDownloadUrl: string;
  apkFileName: string;
  apkSize: number | null;
  apkSizeFormatted: string;
  otaDownloadUrl: string | null;
  otaFileName: string | null;
  otaSize: number | null;
  otaSizeFormatted: string;
  otaChecksum: string | null;
  otaMinNativeVersion: string | null;
  isOtaSupported: boolean;
  body: string;
  isUpdateAvailable: boolean;
}

const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;
const REQUEST_TIMEOUT_MS = 12_000;

/**
 * Strips leading 'v' or 'V' and whitespace.
 */
export function normalizeVersion(v: string): string {
  return v.trim().replace(/^v/i, '');
}

/**
 * Returns true if candidateVersion is strictly newer than currentVersion according to semver.
 */
export function isVersionNewer(candidateVersion: string, currentVersion: string): boolean {
  const c1 = normalizeVersion(candidateVersion);
  const c2 = normalizeVersion(currentVersion);
  if (!c1 || !c2) return false;

  const p1 = c1.split('.').map((n) => parseInt(n, 10) || 0);
  const p2 = c2.split('.').map((n) => parseInt(n, 10) || 0);
  const maxLen = Math.max(p1.length, p2.length);

  for (let i = 0; i < maxLen; i++) {
    const num1 = p1[i] ?? 0;
    const num2 = p2[i] ?? 0;
    if (num1 > num2) return true;
    if (num1 < num2) return false;
  }
  return false;
}

export function isVersionAtLeast(currentVersion: string, minimumVersion: string): boolean {
  const c1 = normalizeVersion(currentVersion);
  const c2 = normalizeVersion(minimumVersion);
  if (!c1 || !c2) return false;
  return !isVersionNewer(c2, c1);
}

export function isTrustedGitHubReleaseUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'github.com' || host.endsWith('.githubusercontent.com');
  } catch {
    return false;
  }
}

export function extractSha256Checksum(digest: unknown, body = ''): string | null {
  if (typeof digest === 'string') {
    const clean = digest.trim().replace(/^sha256:/i, '');
    if (SHA256_HEX_RE.test(clean)) return clean.toLowerCase();
  }
  if (typeof body === 'string') {
    const match = body.match(/<!--\s*ota-sha256:([a-f0-9]{64})\s*-->/i);
    if (match?.[1] && SHA256_HEX_RE.test(match[1])) {
      return match[1].toLowerCase();
    }
  }
  return null;
}

export function extractMinNativeVersion(body = ''): string | null {
  if (typeof body !== 'string') return null;
  const match = body.match(/<!--\s*ota-min-native:v?([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?)\s*-->/i);
  return match?.[1] ? normalizeVersion(match[1]) : null;
}

export function isOtaCompatible(release: GitHubReleaseInfo, nativeVersion: string): boolean {
  if (!release.isOtaSupported || !release.otaDownloadUrl || !release.otaChecksum) return false;
  if (!release.otaMinNativeVersion) return true;
  return isVersionAtLeast(nativeVersion, release.otaMinNativeVersion);
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return 'Unknown size';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export function formatReleaseDate(iso: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function parseGitHubReleasePayload(data: any, currentVersion = APP_VERSION): GitHubReleaseInfo {
  const rawTag = (data?.tag_name as string) || '';
  const version = normalizeVersion(rawTag);
  const body = (data?.body as string) || '';
  const assets = Array.isArray(data?.assets) ? data.assets : [];

  // Look for the compiled APK asset
  const apkAsset = assets.find((a: any) => typeof a?.name === 'string' && a.name.endsWith('.apk')) || null;
  const rawHtmlUrl = isTrustedGitHubReleaseUrl(data?.html_url) ? data.html_url : APP_LATEST_RELEASE_URL;
  const apkDownloadUrl = isTrustedGitHubReleaseUrl(apkAsset?.browser_download_url)
    ? apkAsset.browser_download_url
    : rawHtmlUrl;
  const apkFileName = apkAsset?.name || `AquaPlus-Service-v${version || APP_VERSION}.apk`;
  const apkSize = typeof apkAsset?.size === 'number' ? apkAsset.size : null;

  // Look for the OTA web bundle zip (dist.zip)
  const otaAsset =
    assets.find((a: any) => typeof a?.name === 'string' && a.name.toLowerCase() === 'dist.zip') || null;
  const otaDownloadUrl = isTrustedGitHubReleaseUrl(otaAsset?.browser_download_url)
    ? otaAsset.browser_download_url
    : null;
  const otaFileName = typeof otaAsset?.name === 'string' ? otaAsset.name : null;
  const otaSize = typeof otaAsset?.size === 'number' ? otaAsset.size : null;
  const otaChecksum = otaAsset ? extractSha256Checksum(otaAsset.digest, body) : null;
  const otaMinNativeVersion = extractMinNativeVersion(body);

  return {
    tagName: rawTag || `v${version}`,
    version: version || APP_VERSION,
    name: (data?.name as string) || `AquaPlus Service v${version}`,
    publishedAt: (data?.published_at as string) || '',
    publishedDateFormatted: formatReleaseDate(data?.published_at as string),
    htmlUrl: rawHtmlUrl,
    apkDownloadUrl,
    apkFileName,
    apkSize,
    apkSizeFormatted: formatBytes(apkSize),
    otaDownloadUrl,
    otaFileName,
    otaSize,
    otaSizeFormatted: formatBytes(otaSize),
    otaChecksum,
    otaMinNativeVersion,
    isOtaSupported: Boolean(otaDownloadUrl && otaChecksum),
    body,
    isUpdateAvailable: isVersionNewer(version, currentVersion),
  };
}

/**
 * Fetches the latest published release for AquaPlus Service from the public GitHub API.
 */
export async function fetchLatestRelease(currentVersion = APP_VERSION): Promise<GitHubReleaseInfo> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeout = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;
  try {
    const response = await fetch(GITHUB_API_LATEST_RELEASE, {
      headers: {
        Accept: 'application/vnd.github.v3+json',
      },
      signal: controller?.signal,
    });

    if (!response.ok) {
      throw new Error(`GitHub API returned HTTP ${response.status}: ${response.statusText}`);
    }

    const data = await response.json();
    return parseGitHubReleasePayload(data, currentVersion);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
