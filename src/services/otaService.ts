import type { BundleInfo } from '@capgo/capacitor-updater';
import { APP_VERSION } from '../lib/constants';
import { isNativeShell } from '../utils/apiUtils';
import {
  fetchLatestRelease,
  GitHubReleaseInfo,
  isOtaCompatible,
  isVersionNewer,
  normalizeVersion,
} from './releaseService';

export interface InstalledOtaState {
  supported: boolean;
  activeVersion: string;
  nativeVersion: string;
  bundleId: string;
  isOtaActive: boolean;
  pendingVersion: string | null;
  pendingBundleId: string | null;
}

export type OtaCheckResult =
  | { status: 'unsupported' }
  | { status: 'up_to_date'; currentVersion: string; release: GitHubReleaseInfo }
  | { status: 'apk_required'; currentVersion: string; release: GitHubReleaseInfo }
  | {
      status: 'ready_to_restart' | 'applied';
      currentVersion: string;
      release: GitHubReleaseInfo;
      bundle: BundleInfo;
    };

type OtaListener = (state: InstalledOtaState) => void;

const listeners = new Set<OtaListener>();
let inFlightCheck: Promise<OtaCheckResult> | null = null;
let appReadyNotified = false;

async function getPlugin() {
  const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
  return CapacitorUpdater;
}

function emitState(state: InstalledOtaState): void {
  listeners.forEach((listener) => {
    try {
      listener(state);
    } catch {
      // Ignore listener errors
    }
  });
}

export function subscribeOtaState(listener: OtaListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Confirms to CapacitorUpdater that the current JS bundle rendered successfully.
 * If a newly applied OTA bundle crashes before this runs, the native plugin
 * automatically rolls back to the previous working bundle.
 */
export async function notifyOtaAppReady(): Promise<void> {
  if (!isNativeShell() || appReadyNotified) return;
  appReadyNotified = true;
  try {
    const updater = await getPlugin();
    await updater.notifyAppReady();
  } catch (err) {
    appReadyNotified = false;
    console.error('OTA notifyAppReady failed:', err);
  }
}

export async function getInstalledOtaState(): Promise<InstalledOtaState> {
  if (!isNativeShell()) {
    return {
      supported: false,
      activeVersion: APP_VERSION,
      nativeVersion: APP_VERSION,
      bundleId: 'web',
      isOtaActive: false,
      pendingVersion: null,
      pendingBundleId: null,
    };
  }

  const updater = await getPlugin();
  const [currentRes, nextBundle] = await Promise.all([
    updater.current(),
    updater.getNextBundle().catch(() => null),
  ]);

  const bundleId = currentRes.bundle?.id || 'builtin';
  const isOtaActive = bundleId !== 'builtin';
  const rawBundleVersion = currentRes.bundle?.version ? normalizeVersion(currentRes.bundle.version) : '';
  const nativeVersion = currentRes.native ? normalizeVersion(currentRes.native) : APP_VERSION;
  const activeVersion = isOtaActive && rawBundleVersion ? rawBundleVersion : APP_VERSION;

  const state: InstalledOtaState = {
    supported: true,
    activeVersion,
    nativeVersion,
    bundleId,
    isOtaActive,
    pendingVersion: nextBundle?.version ? normalizeVersion(nextBundle.version) : null,
    pendingBundleId: nextBundle?.id || null,
  };
  emitState(state);
  return state;
}

/**
 * Checks GitHub Releases for a newer OTA bundle (`dist.zip` + SHA-256 checksum).
 * Downloads and verifies the bundle natively, then either queues it for the next
 * background/restart (`next`) or applies it immediately (`set`).
 */
export async function checkAndDownloadOtaUpdate(options?: {
  applyImmediately?: boolean;
  preloadedRelease?: GitHubReleaseInfo;
}): Promise<OtaCheckResult> {
  if (!isNativeShell()) {
    return { status: 'unsupported' };
  }

  if (inFlightCheck) {
    const existing = await inFlightCheck;
    if (options?.applyImmediately && existing.status === 'ready_to_restart') {
      const updater = await getPlugin();
      await updater.set({ id: existing.bundle.id });
      return { ...existing, status: 'applied' };
    }
    return existing;
  }

  inFlightCheck = (async (): Promise<OtaCheckResult> => {
    const updater = await getPlugin();
    const state = await getInstalledOtaState();
    const currentVersion = isVersionNewer(state.activeVersion, APP_VERSION)
      ? state.activeVersion
      : APP_VERSION;

    const release = options?.preloadedRelease ?? (await fetchLatestRelease(currentVersion));
    if (!isVersionNewer(release.version, currentVersion)) {
      return { status: 'up_to_date', currentVersion, release };
    }

    if (!isOtaCompatible(release, state.nativeVersion) || !release.otaDownloadUrl || !release.otaChecksum) {
      return { status: 'apk_required', currentVersion, release };
    }

    // Reuse an already-downloaded verified bundle for this exact version & checksum
    const listRes = await updater.list().catch(() => ({ bundles: [] as BundleInfo[] }));
    const existingBundle = listRes.bundles.find(
      (b) =>
        normalizeVersion(b.version) === normalizeVersion(release.version) &&
        b.status !== 'error' &&
        b.status !== 'deleted' &&
        b.status !== 'deleting' &&
        (!b.checksum || b.checksum.toLowerCase() === release.otaChecksum?.toLowerCase())
    );

    const bundle =
      existingBundle ??
      (await updater.download({
        url: release.otaDownloadUrl,
        version: release.version,
        checksum: release.otaChecksum,
      }));

    if (options?.applyImmediately) {
      await updater.set({ id: bundle.id });
      return { status: 'applied', currentVersion, release, bundle };
    }

    await updater.next({ id: bundle.id });
    await getInstalledOtaState().catch(() => undefined);
    return { status: 'ready_to_restart', currentVersion, release, bundle };
  })();

  try {
    return await inFlightCheck;
  } finally {
    inFlightCheck = null;
  }
}

export async function applyPendingOtaUpdate(bundleId?: string | null): Promise<void> {
  if (!isNativeShell()) return;
  const updater = await getPlugin();
  if (bundleId) {
    await updater.set({ id: bundleId });
    return;
  }
  const nextBundle = await updater.getNextBundle();
  if (nextBundle?.id) {
    await updater.set({ id: nextBundle.id });
    return;
  }
  await updater.reload();
}

export async function resetToBuiltinBundle(): Promise<void> {
  if (!isNativeShell()) return;
  const updater = await getPlugin();
  await updater.reset();
}
