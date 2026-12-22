import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertDeviceSafeToWipe,
  buildFormatCommandPlan,
  getFirstPartitionPath,
  getParentDiskPath,
  sanitizeVolumeLabel,
  validateFormatDevicePath,
  validateFormatFilesystem,
} from '../../backend/driveFormat.js';

test('validateFormatDevicePath accepts physical disks/partitions and rejects loop, mapper, /dev/sda3, and traversal', () => {
  assert.equal(validateFormatDevicePath('/dev/sdc'), '/dev/sdc');
  assert.equal(validateFormatDevicePath('/dev/sdc1'), '/dev/sdc1');
  assert.equal(validateFormatDevicePath('/dev/nvme1n1'), '/dev/nvme1n1');
  assert.equal(validateFormatDevicePath('/dev/nvme1n1p1'), '/dev/nvme1n1p1');
  assert.equal(validateFormatDevicePath('/dev/sdb2'), '/dev/sdb2');

  assert.throws(() => validateFormatDevicePath('/dev/sda3'), /sda3/i);
  assert.throws(() => validateFormatDevicePath('/dev/loop1'), /unsupported|protected/i);
  assert.throws(() => validateFormatDevicePath('/dev/mapper/ubuntu--vg-ubuntu--lv'), /unsupported|protected/i);
  assert.throws(() => validateFormatDevicePath('/dev/sr0'), /unsupported|protected/i);
  assert.throws(() => validateFormatDevicePath('/dev/sdc; rm -rf /'), /unsupported|protected/i);
});

test('getParentDiskPath and getFirstPartitionPath handle SATA and NVMe naming', () => {
  assert.equal(getParentDiskPath('/dev/sdc1'), '/dev/sdc');
  assert.equal(getParentDiskPath('/dev/nvme1n1p2'), '/dev/nvme1n1');
  assert.equal(getFirstPartitionPath('/dev/sdc'), '/dev/sdc1');
  assert.equal(getFirstPartitionPath('/dev/nvme1n1'), '/dev/nvme1n1p1');
});

test('sanitizeVolumeLabel respects filesystem label length limits and strips unsafe chars', () => {
  assert.equal(sanitizeVolumeLabel('Media Pool!! 2026', 'ext4'), 'Media-Pool-2026');
  assert.equal(sanitizeVolumeLabel('super-long-xfs-volume-name', 'xfs').length, 12);
  assert.equal(sanitizeVolumeLabel('///', 'btrfs'), 'data');
  assert.throws(() => validateFormatFilesystem('zfs'), /unsupported filesystem/i);
});

test('assertDeviceSafeToWipe blocks any disk containing OS root, boot, swap, LVM2_member, or /dev/sda3', () => {
  const osTree = [
    {
      name: 'sda',
      path: '/dev/sda',
      type: 'disk',
      fstype: '',
      children: [
        { name: 'sda1', path: '/dev/sda1', type: 'part', fstype: 'vfat', mountpoint: '/boot/efi' },
        { name: 'sda2', path: '/dev/sda2', type: 'part', fstype: 'ext4', mountpoint: '/boot' },
        { name: 'sda3', path: '/dev/sda3', type: 'part', fstype: 'LVM2_member', mountpoint: null },
      ],
    },
    {
      name: 'sdc',
      path: '/dev/sdc',
      type: 'disk',
      fstype: '',
      children: [
        { name: 'sdc1', path: '/dev/sdc1', type: 'part', fstype: 'btrfs', mountpoint: '/media/scratch' },
      ],
    },
  ];

  assert.throws(
    () => assertDeviceSafeToWipe({ requestedDevice: '/dev/sda', repartitionDisk: true, lsblkNodes: osTree }),
    /boot|sda3|lvm|protected/i,
  );
  assert.throws(
    () => assertDeviceSafeToWipe({ requestedDevice: '/dev/sda1', repartitionDisk: false, lsblkNodes: osTree }),
    /protected|boot/i,
  );
  assert.throws(
    () => assertDeviceSafeToWipe({ requestedDevice: '/dev/sda2', repartitionDisk: true, lsblkNodes: osTree }),
    /boot|sda3|lvm|protected/i,
  );

  const safeCheck = assertDeviceSafeToWipe({
    requestedDevice: '/dev/sdc1',
    repartitionDisk: true,
    lsblkNodes: osTree,
  });
  assert.equal(safeCheck.effectiveWholeDisk, true);
  assert.equal(safeCheck.effectiveTarget, '/dev/sdc');
  assert.equal(safeCheck.targetPartition, '/dev/sdc1');
  assert.deepEqual(safeCheck.mountPointsToUnmount, ['/media/scratch']);
});

test('buildFormatCommandPlan produces safe execFile argument arrays for whole-disk GPT wipe and single-partition wipe', () => {
  const wholePlan = buildFormatCommandPlan({
    effectiveTarget: '/dev/nvme1n1',
    targetPartition: '/dev/nvme1n1p1',
    effectiveWholeDisk: true,
    filesystem: 'ext4',
    label: 'media-pool',
    mountPointsToUnmount: ['/media/old'],
  });
  assert.equal(wholePlan.mountPoint, '/mnt/media-pool');
  assert.deepEqual(
    wholePlan.steps.map((s) => s.cmd),
    ['umount', 'wipefs', 'parted', 'udevadm', 'mkfs.ext4', 'mount'],
  );

  const partPlan = buildFormatCommandPlan({
    effectiveTarget: '/dev/sdc1',
    targetPartition: '/dev/sdc1',
    effectiveWholeDisk: false,
    filesystem: 'xfs',
    label: 'scratch-data-extra',
    mountPointsToUnmount: [],
  });
  assert.equal(partPlan.label, 'scratch-data');
  assert.equal(partPlan.mountPoint, '/mnt/scratch-data');
  assert.deepEqual(
    partPlan.steps.map((s) => s.cmd),
    ['wipefs', 'mkfs.xfs', 'mount'],
  );
});
