import { buildSafeMountPoint, isSystemMountProtected } from './pathGuard.js';

export const VALID_FORMAT_FILESYSTEMS = ['ext4', 'xfs', 'btrfs', 'ntfs', 'exfat'];
export const VALID_PARTITION_TABLES = ['gpt'];

const WHOLE_DISK_RE = /^\/dev\/(?:sd[a-z]+|nvme[0-9]+n[0-9]+|vd[a-z]+|hd[a-z]+|mmcblk[0-9]+)$/;
const PARTITION_RE =
  /^\/dev\/(?:(sd[a-z]+|vd[a-z]+|hd[a-z]+)([0-9]+)|(nvme[0-9]+n[0-9]+|mmcblk[0-9]+)p([0-9]+))$/;
const DEFAULT_OS_PART_RE = /^\/dev\/sda3$/i;

const PROTECTED_WIPE_PREFIXES = [
  '/boot',
  '/efi',
  '/snap',
  '/dev',
  '/proc',
  '/sys',
  '/run',
  '/tmp',
  '/var',
  '/usr',
  '/etc',
  '/root',
  '/opt/server-os',
  '/opt/aetheros',
];

const PROTECTED_WIPE_EXACT = new Set([
  '/',
  '/opt',
  '/home',
  '/mnt',
  '/media',
  '/srv',
  '/bin',
  '/sbin',
  '/lib',
  '/lib32',
  '/lib64',
]);

export function validateFormatDevicePath(rawPath) {
  if (typeof rawPath !== 'string' || rawPath.includes('\0')) {
    throw new Error('Invalid block device path.');
  }
  const trimmed = rawPath.trim();
  if (!WHOLE_DISK_RE.test(trimmed) && !PARTITION_RE.test(trimmed)) {
    throw new Error(`Unsupported or protected device path: "${trimmed}".`);
  }
  if (DEFAULT_OS_PART_RE.test(trimmed)) {
    throw new Error('Cannot wipe /dev/sda3 (default Ubuntu Server OS partition).');
  }
  return trimmed;
}

export function isWholeDiskPath(devicePath) {
  return WHOLE_DISK_RE.test(String(devicePath || '').trim());
}

export function getParentDiskPath(devicePath) {
  const clean = validateFormatDevicePath(devicePath);
  if (WHOLE_DISK_RE.test(clean)) return clean;
  const match = PARTITION_RE.exec(clean);
  if (!match) {
    throw new Error(`Cannot determine parent disk for "${clean}".`);
  }
  const base = match[1] || match[3];
  return `/dev/${base}`;
}

export function getFirstPartitionPath(diskPath) {
  const clean = validateFormatDevicePath(diskPath);
  if (!WHOLE_DISK_RE.test(clean)) return clean;
  if (/^\/dev\/(?:nvme|mmcblk)/.test(clean)) {
    return `${clean}p1`;
  }
  return `${clean}1`;
}

export function validateFormatFilesystem(rawFs) {
  const normalized = typeof rawFs === 'string' ? rawFs.trim().toLowerCase() : '';
  if (!VALID_FORMAT_FILESYSTEMS.includes(normalized)) {
    throw new Error(
      `Unsupported filesystem "${rawFs}". Allowed: ${VALID_FORMAT_FILESYSTEMS.join(', ')}.`,
    );
  }
  return normalized;
}

export function sanitizeVolumeLabel(rawLabel, filesystem = 'ext4') {
  const maxLen = filesystem === 'xfs' ? 12 : filesystem === 'ext4' ? 16 : 15;
  const cleaned = String(rawLabel || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return cleaned || 'data';
}

export function isProtectedMountForWipe(mountPoint) {
  if (typeof mountPoint !== 'string') return false;
  const trimmed = mountPoint.trim();
  if (!trimmed) return false;
  if (trimmed.toUpperCase() === '[SWAP]') return true;
  const norm = trimmed === '/' ? '/' : trimmed.replace(/\/+$/, '');
  if (PROTECTED_WIPE_EXACT.has(norm)) return true;
  if (PROTECTED_WIPE_PREFIXES.some((p) => norm === p || norm.startsWith(`${p}/`))) return true;
  if (norm.startsWith('/') && isSystemMountProtected(norm)) return true;
  return false;
}

function flattenLsblkNode(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  out.push(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      flattenLsblkNode(child, out);
    }
  }
  return out;
}

function collectNodeMounts(node) {
  const mounts = [];
  if (typeof node.mountpoint === 'string' && node.mountpoint.trim()) {
    mounts.push(node.mountpoint.trim());
  }
  if (Array.isArray(node.mountpoints)) {
    for (const mp of node.mountpoints) {
      if (typeof mp === 'string' && mp.trim()) mounts.push(mp.trim());
    }
  }
  return mounts;
}

/**
 * Verifies the lsblk subtree for a device/disk contains NO OS, boot, EFI,
 * root, swap, LVM2_member, loop, or snap partitions before wiping.
 * @param {{ requestedDevice: string; repartitionDisk?: boolean; lsblkNodes?: Array<any> }} params
 */
export function assertDeviceSafeToWipe({
  requestedDevice,
  repartitionDisk = false,
  lsblkNodes = [],
}) {
  const cleanRequested = validateFormatDevicePath(requestedDevice);
  const effectiveWholeDisk = Boolean(repartitionDisk) || isWholeDiskPath(cleanRequested);
  const effectiveTarget = effectiveWholeDisk ? getParentDiskPath(cleanRequested) : cleanRequested;
  const targetPartition = effectiveWholeDisk ? getFirstPartitionPath(effectiveTarget) : cleanRequested;

  const flatAll = [];
  for (const node of Array.isArray(lsblkNodes) ? lsblkNodes : []) {
    flattenLsblkNode(node, flatAll);
  }

  const matchedRoot = flatAll.find((n) => {
    const p = n.path || (n.name ? `/dev/${n.name}` : '');
    return p === effectiveTarget;
  });

  if (!matchedRoot) {
    throw new Error(`Device "${effectiveTarget}" was not found by lsblk.`);
  }

  const subtree = flattenLsblkNode(matchedRoot, []);
  const mountPointsToUnmount = new Set();

  for (const node of subtree) {
    const nodePath = node.path || (node.name ? `/dev/${node.name}` : '');
    const nodeType = String(node.type || '').trim().toLowerCase();
    const nodeFs = String(node.fstype || '').trim().toLowerCase();

    if (DEFAULT_OS_PART_RE.test(nodePath)) {
      throw new Error(
        `Refusing to wipe "${effectiveTarget}" because it contains ${nodePath} (default Ubuntu Server OS partition).`,
      );
    }
    if (nodeType === 'loop' || nodeType === 'rom' || nodeType === 'ram' || nodeType === 'zram') {
      throw new Error(`Refusing to wipe virtual/optical device "${nodePath}".`);
    }
    if (nodeFs === 'swap') {
      throw new Error(`Refusing to wipe "${effectiveTarget}" because ${nodePath} is active swap space.`);
    }
    if (nodeFs === 'lvm2_member') {
      throw new Error(
        `Refusing to wipe "${effectiveTarget}" because ${nodePath} is an LVM physical volume.`,
      );
    }
    if (nodeFs === 'squashfs') {
      throw new Error(
        `Refusing to wipe "${effectiveTarget}" because ${nodePath} is a read-only squashfs/snap volume.`,
      );
    }

    for (const mp of collectNodeMounts(node)) {
      if (isProtectedMountForWipe(mp)) {
        throw new Error(
          `Refusing to wipe "${effectiveTarget}" because ${nodePath} is mounted at protected system path "${mp}".`,
        );
      }
      if (mp.startsWith('/')) {
        mountPointsToUnmount.add(mp);
      }
    }
  }

  return {
    effectiveWholeDisk,
    effectiveTarget,
    targetPartition,
    mountPointsToUnmount: Array.from(mountPointsToUnmount),
  };
}

export function buildMkfsCommand(partitionPath, filesystem, label) {
  const safePart = validateFormatDevicePath(partitionPath);
  const safeFs = validateFormatFilesystem(filesystem);
  const safeLabel = sanitizeVolumeLabel(label, safeFs);

  switch (safeFs) {
    case 'ext4':
      return { cmd: 'mkfs.ext4', args: ['-F', '-L', safeLabel, safePart] };
    case 'xfs':
      return { cmd: 'mkfs.xfs', args: ['-f', '-L', safeLabel, safePart] };
    case 'btrfs':
      return { cmd: 'mkfs.btrfs', args: ['-f', '-L', safeLabel, safePart] };
    case 'ntfs':
      return { cmd: 'mkfs.ntfs', args: ['-F', '-Q', '-L', safeLabel, safePart] };
    case 'exfat':
      return { cmd: 'mkfs.exfat', args: ['-L', safeLabel, safePart] };
    default:
      throw new Error(`Unsupported filesystem: ${safeFs}`);
  }
}

/**
 * @param {{ effectiveTarget: string; targetPartition: string; effectiveWholeDisk: boolean; filesystem: string; label: string; mountPointsToUnmount?: string[] }} params
 */
export function buildFormatCommandPlan({
  effectiveTarget,
  targetPartition,
  effectiveWholeDisk,
  filesystem,
  label,
  mountPointsToUnmount = [],
}) {
  const safeTarget = validateFormatDevicePath(effectiveTarget);
  const safePart = validateFormatDevicePath(targetPartition);
  const safeFs = validateFormatFilesystem(filesystem);
  const safeLabel = sanitizeVolumeLabel(label, safeFs);
  const mountPoint = buildSafeMountPoint(safeLabel);

  const steps = [];

  for (const mp of mountPointsToUnmount) {
    if (isProtectedMountForWipe(mp)) {
      throw new Error(`Refusing to unmount protected path "${mp}".`);
    }
    steps.push({
      step: 'unmount',
      message: `Unmounting ${mp}...`,
      cmd: 'umount',
      args: [mp],
    });
  }

  steps.push({
    step: 'wipe',
    message: `Wiping existing filesystem signatures on ${safeTarget}...`,
    cmd: 'wipefs',
    args: ['-a', '-f', safeTarget],
  });

  if (effectiveWholeDisk) {
    const partedFsHint =
      safeFs === 'ntfs' || safeFs === 'exfat' ? 'ntfs' : safeFs === 'xfs' ? 'xfs' : safeFs === 'btrfs' ? 'btrfs' : 'ext4';
    steps.push({
      step: 'partition',
      message: `Creating fresh GPT partition table on ${safeTarget}...`,
      cmd: 'parted',
      args: ['-s', safeTarget, 'mklabel', 'gpt', 'mkpart', 'primary', partedFsHint, '0%', '100%'],
    });
    steps.push({
      step: 'settle',
      message: `Waiting for kernel to register ${safePart}...`,
      cmd: 'udevadm',
      args: ['settle', '--timeout=10'],
    });
  }

  const mkfs = buildMkfsCommand(safePart, safeFs, safeLabel);
  steps.push({
    step: 'format',
    message: `Formatting ${safePart} as ${safeFs} (label "${safeLabel}")...`,
    cmd: mkfs.cmd,
    args: mkfs.args,
  });

  steps.push({
    step: 'mount',
    message: `Mounting ${safePart} at ${mountPoint}...`,
    cmd: 'mount',
    args: [safePart, mountPoint],
    mountPoint,
  });

  return {
    effectiveTarget: safeTarget,
    targetPartition: safePart,
    filesystem: safeFs,
    label: safeLabel,
    mountPoint,
    steps,
  };
}
