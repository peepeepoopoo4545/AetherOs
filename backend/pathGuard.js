import fs from 'node:fs';
import path from 'node:path';

const CRITICAL_SYSTEM_PATHS = new Set([
  '/',
  '/bin',
  '/boot',
  '/dev',
  '/etc',
  '/home',
  '/lib',
  '/lib32',
  '/lib64',
  '/media',
  '/mnt',
  '/opt',
  '/opt/server-os',
  '/opt/server-os/apps',
  '/opt/server-os/backups',
  '/opt/aetheros',
  '/opt/aetheros/apps',
  '/opt/aetheros/stacks',
  '/opt/aetheros/appdata',
  '/proc',
  '/root',
  '/run',
  '/sbin',
  '/snap',
  '/srv',
  '/sys',
  '/tmp',
  '/usr',
  '/var',
]);

const PROTECTED_PREFIXES = [
  '/bin/',
  '/boot/',
  '/dev/',
  '/etc/',
  '/lib/',
  '/lib32/',
  '/lib64/',
  '/proc/',
  '/root/',
  '/run/',
  '/sbin/',
  '/snap/',
  '/sys/',
  '/tmp/',
  '/usr/',
  '/var/',
];

const SERVER_OS_ALLOWED_PREFIXES = [
  '/opt/server-os/apps/',
  '/opt/server-os/backups/',
  '/opt/aetheros/apps/',
  '/opt/aetheros/stacks/',
  '/opt/aetheros/appdata/',
];

const HOME_SENSITIVE_RE =
  /^\/home\/[^/]+\/(?:\.ssh|\.gnupg|\.aws|\.kube|\.docker|\.config\/gcloud|\.env(?:\..+)?|\.bashrc|\.profile|\.bash_profile|\.bash_history|\.zshrc|\.netrc)(?:\/|$)/i;

const SYSTEM_UNMOUNT_BLOCKLIST = new Set([
  '/',
  '/boot',
  '/boot/efi',
  '/dev',
  '/etc',
  '/home',
  '/opt',
  '/opt/server-os',
  '/opt/aetheros',
  '/proc',
  '/run',
  '/sys',
  '/tmp',
  '/usr',
  '/var',
]);

const BLOCK_DEVICE_REGEX =
  /^\/dev\/(?:sd[a-z]+[0-9]+|nvme[0-9]+n[0-9]+p[0-9]+|vd[a-z]+[0-9]+|hd[a-z]+[0-9]+|mmcblk[0-9]+p[0-9]+|mapper\/[a-zA-Z0-9._-]+)$/;

export function normalizePosixPath(rawPath) {
  if (typeof rawPath !== 'string' || rawPath.includes('\0')) {
    throw new Error('Invalid file path.');
  }
  const trimmed = rawPath.trim() || '/';
  if (!trimmed.startsWith('/')) {
    throw new Error('Path must be absolute.');
  }
  return path.posix.resolve('/', trimmed);
}

/**
 * Resolves symlinks for an absolute POSIX path, walking up to the nearest
 * existing ancestor when the leaf does not exist yet (e.g. upload/mkdir).
 */
export function resolveCanonicalPath(rawPath) {
  const normalized = normalizePosixPath(rawPath);
  let probe = normalized;
  const tail = [];

  while (probe !== '/') {
    try {
      const real = fs.realpathSync(probe);
      return tail.length > 0 ? path.posix.join(real, ...tail.reverse()) : real;
    } catch {
      tail.push(path.posix.basename(probe));
      const parent = path.posix.dirname(probe);
      if (parent === probe) break;
      probe = parent;
    }
  }
  return normalized;
}

export function isCriticalSystemPath(rawPath) {
  const normalized = normalizePosixPath(rawPath);
  if (CRITICAL_SYSTEM_PATHS.has(normalized)) return true;

  if (normalized.startsWith('/opt/server-os/') || normalized.startsWith('/opt/aetheros/')) {
    const inAllowedServerOsSubdir = SERVER_OS_ALLOWED_PREFIXES.some((prefix) =>
      normalized.startsWith(prefix),
    );
    if (!inAllowedServerOsSubdir) return true;
  }

  if (HOME_SENSITIVE_RE.test(normalized)) return true;

  return PROTECTED_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

export function isCriticalOrSymlinkProtected(rawPath) {
  const normalized = normalizePosixPath(rawPath);
  if (isCriticalSystemPath(normalized)) return true;
  const canonical = resolveCanonicalPath(normalized);
  return isCriticalSystemPath(canonical);
}

export function validateSingleFileName(name) {
  if (typeof name !== 'string' || name.includes('\0')) {
    throw new Error('Invalid file or folder name.');
  }
  const trimmed = name.trim();
  if (!trimmed || trimmed === '.' || trimmed === '..' || trimmed.includes('/') || trimmed.includes('\\')) {
    throw new Error('Name cannot be empty or contain path separators.');
  }
  return trimmed;
}

export function isPathStrictlyInside(targetDir, baseDir) {
  const resolvedTarget = path.resolve(targetDir);
  const resolvedBase = path.resolve(baseDir);
  return resolvedTarget !== resolvedBase && resolvedTarget.startsWith(resolvedBase + path.sep);
}

export function isCanonicalPathStrictlyInside(targetDir, baseDir) {
  const realBase = resolveCanonicalPath(baseDir);
  const realTarget = resolveCanonicalPath(targetDir);
  return realTarget !== realBase && realTarget.startsWith(realBase + '/');
}

export function validateBlockDevicePath(devicePath) {
  if (typeof devicePath !== 'string' || devicePath.includes('\0')) {
    throw new Error('Invalid device path.');
  }
  const trimmed = devicePath.trim();
  if (!BLOCK_DEVICE_REGEX.test(trimmed)) {
    throw new Error(`Unsupported or unsafe block device path: "${trimmed}"`);
  }
  return trimmed;
}

export function buildSafeMountPoint(labelOrDevice) {
  const raw = (labelOrDevice || 'drive')
    .replace(/^\/dev\//, '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);

  const clean = raw || 'storage';
  return path.posix.join('/mnt', clean);
}

export function isSystemMountProtected(mountPoint) {
  if (typeof mountPoint !== 'string') return true;
  const trimmed = mountPoint.trim();
  if (!trimmed || trimmed.toUpperCase() === '[SWAP]' || !trimmed.startsWith('/') || trimmed.includes('\0')) {
    return true;
  }
  const normalized = normalizePosixPath(trimmed);
  return SYSTEM_UNMOUNT_BLOCKLIST.has(normalized);
}
