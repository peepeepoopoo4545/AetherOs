import path from 'node:path';

const CRITICAL_SYSTEM_PATHS = new Set([
  '/',
  '/bin',
  '/boot',
  '/dev',
  '/etc',
  '/home',
  '/lib',
  '/lib64',
  '/media',
  '/mnt',
  '/opt',
  '/opt/server-os',
  '/proc',
  '/root',
  '/run',
  '/sbin',
  '/srv',
  '/sys',
  '/tmp',
  '/usr',
  '/var',
]);

const SYSTEM_UNMOUNT_BLOCKLIST = new Set([
  '/',
  '/boot',
  '/boot/efi',
  '/etc',
  '/usr',
  '/var',
  '/opt',
  '/opt/server-os',
  '/home',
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

export function isCriticalSystemPath(rawPath) {
  const normalized = normalizePosixPath(rawPath);
  if (CRITICAL_SYSTEM_PATHS.has(normalized)) return true;

  const protectedPrefixes = [
    '/bin/',
    '/boot/',
    '/dev/',
    '/etc/',
    '/lib/',
    '/lib64/',
    '/proc/',
    '/sbin/',
    '/sys/',
    '/usr/',
  ];
  return protectedPrefixes.some((prefix) => normalized.startsWith(prefix));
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
  if (!trimmed || !trimmed.startsWith('/') || trimmed.includes('\0')) {
    return true;
  }
  const normalized = normalizePosixPath(trimmed);
  return SYSTEM_UNMOUNT_BLOCKLIST.has(normalized);
}
