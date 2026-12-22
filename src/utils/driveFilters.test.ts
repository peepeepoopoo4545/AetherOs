import test from 'node:test';
import assert from 'node:assert/strict';
import { BlockDevice, MountedDrive } from '../types/serverOs';
import {
  getBlockDeviceHiddenReason,
  getMountedDriveHiddenReason,
  partitionBlockDevices,
  partitionMountedDrives,
} from './driveFilters';

test('hides loop, snap, boot, root, and virtual mounted filesystems while keeping user pools visible', () => {
  const mounted: MountedDrive[] = [
    { fs: '/dev/nvme0n1p2', type: 'ext4', mount: '/', sizeBytes: 500e9, usedBytes: 100e9, availableBytes: 400e9, usePercent: 20, protected: true },
    { fs: '/dev/sda1', type: 'vfat', mount: '/boot/efi', sizeBytes: 512e6, usedBytes: 32e6, availableBytes: 480e6, usePercent: 6, protected: true },
    { fs: '/dev/sda2', type: 'ext4', mount: '/boot', sizeBytes: 1e9, usedBytes: 200e6, availableBytes: 800e6, usePercent: 20, protected: true },
    { fs: '/dev/loop1', type: 'squashfs', mount: '/snap/core22/1612', sizeBytes: 74e6, usedBytes: 74e6, availableBytes: 0, usePercent: 100, protected: true },
    { fs: 'tmpfs', type: 'tmpfs', mount: '/run/user/1000', sizeBytes: 4e9, usedBytes: 1e6, availableBytes: 4e9, usePercent: 0, protected: true },
    { fs: 'tank/pool', type: 'zfs', mount: '/mnt/pool', sizeBytes: 16e12, usedBytes: 7e12, availableBytes: 9e12, usePercent: 44, protected: false },
    { fs: '/dev/sdb1', type: 'ext4', mount: '/media/backup', sizeBytes: 4e12, usedBytes: 1e12, availableBytes: 3e12, usePercent: 25, protected: false },
  ];

  const { visible, hidden } = partitionMountedDrives(mounted);
  assert.deepEqual(
    visible.map((d) => d.mount),
    ['/mnt/pool', '/media/backup'],
  );
  assert.equal(hidden.length, 5);
  assert.equal(getMountedDriveHiddenReason(mounted[0]), 'System');
  assert.equal(getMountedDriveHiddenReason(mounted[1]), 'Boot');
  assert.equal(getMountedDriveHiddenReason(mounted[2]), 'Boot');
  assert.equal(getMountedDriveHiddenReason(mounted[3]), 'Loop');
  assert.equal(getMountedDriveHiddenReason(mounted[4]), 'Virtual');
});

test('hides loop devices, parent disks, swap, boot/EFI, raw partitions, and system mounts in block devices', () => {
  const devices: BlockDevice[] = [
    { name: 'loop1', path: '/dev/loop1', sizeBytes: 74e6, type: 'loop', fstype: 'squashfs', mountpoint: '/snap/core22/1612', model: '', label: '' },
    { name: 'sda', path: '/dev/sda', sizeBytes: 512e9, type: 'disk', fstype: '', mountpoint: null, model: 'OS SSD', label: '' },
    { name: 'sda1', path: '/dev/sda1', sizeBytes: 512e6, type: 'part', fstype: 'vfat', mountpoint: '/boot/efi', model: 'OS SSD', label: 'EFI' },
    { name: 'sda2', path: '/dev/sda2', sizeBytes: 1e9, type: 'part', fstype: 'ext4', mountpoint: '/boot', model: 'OS SSD', label: 'boot' },
    { name: 'sda3', path: '/dev/sda3', sizeBytes: 500e9, type: 'part', fstype: 'ext4', mountpoint: '/', model: 'OS SSD', label: 'ubuntu-root' },
    { name: 'nvme0n1p3', path: '/dev/nvme0n1p3', sizeBytes: 8e9, type: 'part', fstype: 'swap', mountpoint: '[SWAP]', model: 'NVMe', label: 'swap' },
    { name: 'nvme0n1p4', path: '/dev/nvme0n1p4', sizeBytes: 1e6, type: 'part', fstype: '', mountpoint: null, model: 'NVMe', label: '' },
    { name: 'sdc1', path: '/dev/sdc1', sizeBytes: 512e6, type: 'part', fstype: 'vfat', mountpoint: null, model: 'USB Boot', label: '' },
    { name: 'sr0', path: '/dev/sr0', sizeBytes: 2e9, type: 'rom', fstype: 'iso9660', mountpoint: null, model: 'DVD-ROM', label: '' },
    { name: 'sdb1', path: '/dev/sdb1', sizeBytes: 4e12, type: 'part', fstype: 'ext4', mountpoint: '/media/backup', model: 'WD Red', label: 'backup' },
    { name: 'sdd1', path: '/dev/sdd1', sizeBytes: 2e12, type: 'part', fstype: 'btrfs', mountpoint: null, model: 'Crucial MX500', label: 'scratch' },
  ];

  const { visible, hidden } = partitionBlockDevices(devices);
  assert.deepEqual(
    visible.map((d) => d.path),
    ['/dev/sdb1', '/dev/sdd1'],
  );
  assert.equal(hidden.length, 9);
  assert.equal(getBlockDeviceHiddenReason(devices[0]), 'Loop');
  assert.equal(getBlockDeviceHiddenReason(devices[1]), 'Parent Disk');
  assert.equal(getBlockDeviceHiddenReason(devices[2]), 'Boot');
  assert.equal(getBlockDeviceHiddenReason(devices[3]), 'Boot');
  assert.equal(getBlockDeviceHiddenReason(devices[4]), 'System');
  assert.equal(getBlockDeviceHiddenReason(devices[5]), 'Swap');
  assert.equal(getBlockDeviceHiddenReason(devices[6]), 'System Partition');
  assert.equal(getBlockDeviceHiddenReason(devices[7]), 'Boot');
  assert.equal(getBlockDeviceHiddenReason(devices[8]), 'Optical');
});

test('keeps unmounted user data partitions and non-system mounted pools visible', () => {
  const userMounted: BlockDevice = {
    name: 'nvme1n1p1',
    path: '/dev/nvme1n1p1',
    sizeBytes: 2e12,
    type: 'part',
    fstype: 'ext4',
    mountpoint: '/mnt/media',
    model: 'Samsung 990 PRO',
    label: 'media',
  };
  const userUnmounted: BlockDevice = {
    name: 'sde1',
    path: '/dev/sde1',
    sizeBytes: 1e12,
    type: 'part',
    fstype: 'ntfs',
    mountpoint: null,
    model: 'WD Black',
    label: 'archive-usb',
  };

  assert.equal(getBlockDeviceHiddenReason(userMounted), null);
  assert.equal(getBlockDeviceHiddenReason(userUnmounted), null);
});

test('hides /dev/sda3 and LVM2_member physical volumes by default even without a mountpoint', () => {
  const sda3Unmounted: BlockDevice = {
    name: 'sda3',
    path: '/dev/sda3',
    sizeBytes: 250e9,
    type: 'part',
    fstype: 'LVM2_member',
    mountpoint: null,
    model: 'Ubuntu Server Disk',
    label: '',
  };
  const sda3Ext4: BlockDevice = {
    name: 'sda3',
    path: '/dev/sda3',
    sizeBytes: 250e9,
    type: 'part',
    fstype: 'ext4',
    mountpoint: null,
    model: 'Ubuntu Server Disk',
    label: '',
  };
  const otherLvm: BlockDevice = {
    name: 'nvme0n1p4',
    path: '/dev/nvme0n1p4',
    sizeBytes: 500e9,
    type: 'part',
    fstype: 'LVM2_member',
    mountpoint: null,
    model: 'NVMe',
    label: '',
  };

  assert.equal(getBlockDeviceHiddenReason(sda3Unmounted), 'System');
  assert.equal(getBlockDeviceHiddenReason(sda3Ext4), 'System');
  assert.equal(getBlockDeviceHiddenReason(otherLvm), 'LVM');
});
