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

function resolvePosix(rawPath: string): string {
  const parts = rawPath.split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return `/${stack.join('/')}`;
}

export function normalizePosixPath(rawPath: string): string {
  if (typeof rawPath !== 'string' || rawPath.includes('\0')) {
    throw new Error('Invalid file path.');
  }
  const trimmed = rawPath.trim() || '/';
  if (!trimmed.startsWith('/')) {
    throw new Error('Path must be absolute.');
  }
  return resolvePosix(trimmed);
}

export function isCriticalSystemPath(rawPath: string): boolean {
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

export function validateSingleFileName(name: string): string {
  if (typeof name !== 'string' || name.includes('\0')) {
    throw new Error('Invalid file or folder name.');
  }
  const trimmed = name.trim();
  if (
    !trimmed ||
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('/') ||
    trimmed.includes('\\')
  ) {
    throw new Error('Name cannot be empty or contain path separators.');
  }
  return trimmed;
}

export function isPathStrictlyInside(targetDir: string, baseDir: string): boolean {
  const resolvedTarget = resolvePosix(targetDir);
  const resolvedBase = resolvePosix(baseDir);
  return resolvedTarget !== resolvedBase && resolvedTarget.startsWith(`${resolvedBase}/`);
}

export function validateBlockDevicePath(devicePath: string): string {
  if (typeof devicePath !== 'string' || devicePath.includes('\0')) {
    throw new Error('Invalid device path.');
  }
  const trimmed = devicePath.trim();
  if (!BLOCK_DEVICE_REGEX.test(trimmed)) {
    throw new Error(`Unsupported or unsafe block device path: "${trimmed}"`);
  }
  return trimmed;
}

export function buildSafeMountPoint(labelOrDevice: string): string {
  const raw = (labelOrDevice || 'drive')
    .replace(/^\/dev\//, '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);

  const clean = raw || 'storage';
  return `/mnt/${clean}`;
}

export function isSystemMountProtected(mountPoint: string): boolean {
  if (typeof mountPoint !== 'string') return true;
  const trimmed = mountPoint.trim();
  if (!trimmed || trimmed.toUpperCase() === '[SWAP]' || !trimmed.startsWith('/') || trimmed.includes('\0')) {
    return true;
  }
  const normalized = normalizePosixPath(trimmed);
  return SYSTEM_UNMOUNT_BLOCKLIST.has(normalized);
}
