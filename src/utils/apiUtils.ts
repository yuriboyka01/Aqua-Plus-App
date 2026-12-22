import { Capacitor } from '@capacitor/core';

export function isHttpProtocol(protocol: string): boolean {
  return protocol === 'http:' || protocol === 'https:';
}

export function trustedApiOrigin(value: string, allowLoopbackHttp = false): string | null {
  try {
    const url = new URL(value);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(allowLoopbackHttp && loopback && url.protocol === 'http:')) return null;
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export interface ShellLocationLike {
  protocol: string;
  hostname?: string;
  port?: string;
  isNativePlatform?: boolean;
}

/**
 * Capacitor Android serves bundled assets from `https://localhost` (no port),
 * whereas iOS uses `capacitor://localhost`. Both must use an explicit public
 * backend API URL rather than treating `https://localhost` as same-origin.
 */
export function isNativeShellLocation(loc: ShellLocationLike): boolean {
  if (loc.isNativePlatform) return true;
  if (loc.protocol === 'capacitor:' || loc.protocol === 'file:') return true;
  if (loc.protocol === 'https:' && loc.hostname === 'localhost' && !loc.port) return true;
  return false;
}

export function isNativeShell(): boolean {
  if (typeof window === 'undefined') return false;
  let nativePlatform = false;
  try {
    nativePlatform = Capacitor.isNativePlatform();
  } catch {
    nativePlatform = false;
  }
  return isNativeShellLocation({
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    port: window.location.port,
    isNativePlatform: nativePlatform,
  });
}

export function isAllowedOrigin(origin: string): boolean {
  const configuredAppUrl = process.env.APP_URL?.trim().replace(/\/+$/, '');
  const allowedOrigins = new Set(
    [
      configuredAppUrl,
      'https://localhost',
      'http://localhost',
      'capacitor://localhost',
      `http://${'localhost'}:3000`,
      `http://${'localhost'}:5173`,
      `http://${'127.0.0.1'}:3000`,
      `http://${'127.0.0.1'}:5173`,
    ].filter(Boolean)
  );
  return allowedOrigins.has(origin);
}
