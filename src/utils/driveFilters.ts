import { BlockDevice, MountedDrive } from '../types/serverOs';
import { isSystemMountProtected } from './pathGuard';

const VIRTUAL_FS_TYPES = new Set([
  'tmpfs',
  'devtmpfs',
  'squashfs',
  'overlay',
  'proc',
  'sysfs',
  'cgroup',
  'cgroup2',
  'devpts',
  'debugfs',
  'tracefs',
  'securityfs',
  'pstore',
  'efivarfs',
  'hugetlbfs',
  'mqueue',
  'fusectl',
  'configfs',
  'autofs',
  'rpc_pipefs',
  'nsfs',
  'binfmt_misc',
  'bpf',
  'iso9660',
  'udf',
]);

const SYSTEM_MOUNT_PREFIXES = [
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

const SYSTEM_MOUNT_EXACT = new Set([
  '/',
  '/opt',
  '/home',
  '/mnt',
  '/media',
  '/srv',
  '/lib',
  '/lib32',
  '/lib64',
  '/bin',
  '/sbin',
]);

const LOOP_DEVICE_RE = /^(?:\/dev\/)?loop\d+$/i;
const RAM_DEVICE_RE = /^(?:\/dev\/)?(?:ram|zram)\d+$/i;
const OPTICAL_DEVICE_RE = /^(?:\/dev\/)?(?:sr|fd)\d+$/i;
const DEFAULT_OS_DEVICE_RE = /^(?:\/dev\/)?sda3$/i;
const SYSTEM_LABEL_RE =
  /(?:^|[-_\s])(?:efi|esp|boot|bios|grub|swap|recovery|reserved|msr|ubuntu-root|system)(?:[-_\s]|$)/i;

const EFI_MAX_BYTES = 1024 * 1024 * 1024; // 1 GiB

function normalizeMount(mount: string | null | undefined): string {
  if (typeof mount !== 'string') return '';
  const trimmed = mount.trim();
  if (!trimmed || trimmed === '/') return trimmed;
  return trimmed.replace(/\/+$/, '');
}

function getMountReason(mount: string): string | null {
  const norm = normalizeMount(mount);
  if (!norm) return null;
  if (norm.toUpperCase() === '[SWAP]') return 'Swap';
  if (norm === '/boot' || norm.startsWith('/boot/') || norm === '/efi' || norm.startsWith('/efi/')) {
    return 'Boot';
  }
  if (norm === '/snap' || norm.startsWith('/snap/')) {
    return 'Snap';
  }
  if (
    SYSTEM_MOUNT_EXACT.has(norm) ||
    SYSTEM_MOUNT_PREFIXES.some((prefix) => norm === prefix || norm.startsWith(`${prefix}/`)) ||
    (norm.startsWith('/') && isSystemMountProtected(norm))
  ) {
    return 'System';
  }
  return null;
}

export function getMountedDriveHiddenReason(drive: MountedDrive): string | null {
  const fsType = (drive.type || '').trim().toLowerCase();
  const fsName = (drive.fs || '').trim();
  const mount = normalizeMount(drive.mount);

  if (LOOP_DEVICE_RE.test(fsName)) return 'Loop';
  if (RAM_DEVICE_RE.test(fsName)) return 'RAM';
  if (OPTICAL_DEVICE_RE.test(fsName)) return 'Optical';
  if (DEFAULT_OS_DEVICE_RE.test(fsName)) return 'System';
  if (fsType === 'lvm2_member') return 'LVM';
  if (fsType === 'squashfs' || mount === '/snap' || mount.startsWith('/snap/')) return 'Snap';
  if (fsType === 'swap') return 'Swap';
  if (VIRTUAL_FS_TYPES.has(fsType)) return 'Virtual';

  const mountReason = getMountReason(mount);
  if (mountReason) return mountReason;

  if (drive.protected) return 'System';
  return null;
}

export function isHiddenMountedDrive(drive: MountedDrive): boolean {
  return getMountedDriveHiddenReason(drive) !== null;
}

export function getBlockDeviceHiddenReason(dev: BlockDevice): string | null {
  const type = (dev.type || '').trim().toLowerCase();
  const name = (dev.name || '').trim();
  const path = (dev.path || '').trim();
  const fstype = (dev.fstype || '').trim().toLowerCase();
  const mount = normalizeMount(dev.mountpoint);
  const label = (dev.label || '').trim();
  const sizeBytes = Number(dev.sizeBytes) || 0;

  if (type === 'loop' || LOOP_DEVICE_RE.test(path) || LOOP_DEVICE_RE.test(name)) {
    return 'Loop';
  }
  if (type === 'rom' || OPTICAL_DEVICE_RE.test(path) || OPTICAL_DEVICE_RE.test(name)) {
    return 'Optical';
  }
  if (type === 'ram' || type === 'zram' || RAM_DEVICE_RE.test(path) || RAM_DEVICE_RE.test(name)) {
    return 'RAM';
  }
  if (fstype === 'swap' || mount.toUpperCase() === '[SWAP]') {
    return 'Swap';
  }
  if (fstype === 'squashfs' || mount === '/snap' || mount.startsWith('/snap/')) {
    return 'Snap';
  }
  if (VIRTUAL_FS_TYPES.has(fstype)) {
    return 'Virtual';
  }

  if (mount) {
    const mountReason = getMountReason(mount);
    if (mountReason) return mountReason;
  }

  // Default Ubuntu Server OS partition (typically /dev/sda3, often backing LVM root)
  if (DEFAULT_OS_DEVICE_RE.test(path) || DEFAULT_OS_DEVICE_RE.test(name)) {
    return 'System';
  }

  // LVM physical volume member without a direct user mountpoint
  if (fstype === 'lvm2_member' && !mount) {
    return 'LVM';
  }

  // Raw parent disk container with no filesystem or mountpoint
  if (type === 'disk' && !fstype && !mount) {
    return 'Parent Disk';
  }

  // Unmounted raw/unformatted partition (e.g., 1MB BIOS boot / extended partition)
  if (type === 'part' && !fstype && !mount) {
    return 'System Partition';
  }

  // Small FAT/EFI system partition even when unmounted
  if (
    !mount &&
    sizeBytes > 0 &&
    sizeBytes <= EFI_MAX_BYTES &&
    /^(?:vfat|fat12|fat16|fat32)$/i.test(fstype)
  ) {
    return 'Boot';
  }

  // Clearly labeled boot/EFI/system partitions even if unmounted
  if (!mount && label && SYSTEM_LABEL_RE.test(label)) {
    return 'Boot';
  }

  return null;
}

export function isHiddenBlockDevice(dev: BlockDevice): boolean {
  return getBlockDeviceHiddenReason(dev) !== null;
}

export function partitionMountedDrives(drives: MountedDrive[]): {
  visible: MountedDrive[];
  hidden: MountedDrive[];
} {
  const visible: MountedDrive[] = [];
  const hidden: MountedDrive[] = [];
  for (const drive of drives) {
    if (isHiddenMountedDrive(drive)) {
      hidden.push(drive);
    } else {
      visible.push(drive);
    }
  }
  return { visible, hidden };
}

export function partitionBlockDevices(devices: BlockDevice[]): {
  visible: BlockDevice[];
  hidden: BlockDevice[];
} {
  const visible: BlockDevice[] = [];
  const hidden: BlockDevice[] = [];
  for (const dev of devices) {
    if (isHiddenBlockDevice(dev)) {
      hidden.push(dev);
    } else {
      visible.push(dev);
    }
  }
  return { visible, hidden };
}
