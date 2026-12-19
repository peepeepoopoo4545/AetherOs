import { RELEASE_NOTES, ReleaseNote } from '../data/changelog';

export function normalizeVersion(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().replace(/^v/i, '');
}

export function parseSemver(raw?: string | null): [number, number, number] | null {
  const clean = normalizeVersion(raw);
  const match = clean.match(/^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareSemver(a?: string | null, b?: string | null): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) {
      return pa[i] > pb[i] ? 1 : -1;
    }
  }
  return 0;
}

export function findReleaseByVersion(
  version?: string | null,
  notes: ReleaseNote[] = RELEASE_NOTES,
): ReleaseNote | null {
  const clean = normalizeVersion(version);
  if (!clean) return null;
  return notes.find((r) => normalizeVersion(r.version) === clean) || null;
}

/**
 * Returns releases newer than `previousVersion` up to (and including) `currentVersion`,
 * ordered newest first. Falls back to the current release note when no earlier bound exists.
 */
export function getReleasesSince(
  previousVersion?: string | null,
  currentVersion?: string | null,
  notes: ReleaseNote[] = RELEASE_NOTES,
): ReleaseNote[] {
  const prevClean = normalizeVersion(previousVersion);
  const currClean = normalizeVersion(currentVersion);
  const sorted = [...notes].sort((a, b) => compareSemver(b.version, a.version));

  const withinCurrent = currClean
    ? sorted.filter((n) => compareSemver(n.version, currClean) <= 0)
    : sorted;

  if (!prevClean || !parseSemver(prevClean)) {
    return withinCurrent.length > 0 ? [withinCurrent[0]] : [];
  }

  const newer = withinCurrent.filter((n) => compareSemver(n.version, prevClean) > 0);
  if (newer.length > 0) return newer;
  return withinCurrent.length > 0 ? [withinCurrent[0]] : [];
}

/**
 * Determines whether the What's New dialog should automatically open after load.
 * Does NOT open on first-time setup before an admin account exists.
 */
export function shouldShowWhatsNew(params: {
  requiresSetup?: boolean;
  appVersion?: string | null;
  lastSeenVersion?: string | null;
  justUpdated?: boolean;
}): boolean {
  if (params.requiresSetup) return false;
  if (params.justUpdated) return true;
  const appV = normalizeVersion(params.appVersion);
  const seenV = normalizeVersion(params.lastSeenVersion);
  if (!appV || !seenV) return false;
  return compareSemver(appV, seenV) > 0;
}
