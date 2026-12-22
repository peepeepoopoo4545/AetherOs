import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPersistedInFstab,
  isUnmountedDirOnRootDisk,
  mergeLsblkWithProcMounts,
  parseFstabEntries,
  parseProcMounts,
  upsertFstabUuidEntry,
  validateFsUuid,
} from './storagePersist';

test('parseProcMounts decodes escaped spaces and preserves device, mountpoint, and fstype', () => {
  const sample = [
    '/dev/sda3 / ext4 rw,relatime 0 0',
    '/dev/sdb1 /mnt/Media\\040Drive ext4 rw,noatime 0 0',
    'tmpfs /run tmpfs rw,nosuid 0 0',
  ].join('\n');
  const mounts = parseProcMounts(sample);
  assert.equal(mounts.length, 3);
  assert.deepEqual(mounts[1], {
    device: '/dev/sdb1',
    mountpoint: '/mnt/Media Drive',
    fstype: 'ext4',
    options: 'rw,noatime',
  });
});

test('mergeLsblkWithProcMounts merges live kernel mounts and never drops active /dev mounts', () => {
  const lsblk = [
    {
      name: 'sdb',
      path: '/dev/sdb',
      type: 'disk',
      size: 1000204886016,
      children: [
        {
          name: 'sdb1',
          path: '/dev/sdb1',
          type: 'part',
          uuid: '12345678-1234-4123-8123-123456789abc',
          fstype: 'ext4',
          size: 1000203091968,
          fsavail: 850000000000,
          'fsuse%': '15%',
          mountpoint: null,
          mountpoints: [],
        },
      ],
    },
  ];
  const procMounts = [
    { device: '/dev/sdb1', mountpoint: '/mnt/1tb-hdd', fstype: 'ext4', options: 'rw' },
    { device: '/dev/sdc1', mountpoint: '/mnt/extra', fstype: 'xfs', options: 'rw' },
  ];
  const merged = mergeLsblkWithProcMounts(lsblk, procMounts);
  const sdb1 = merged.find((d) => d.path === '/dev/sdb1');
  assert.ok(sdb1);
  assert.equal(sdb1.mountpoint, '/mnt/1tb-hdd');
  assert.deepEqual(sdb1.mountpoints, ['/mnt/1tb-hdd']);
  assert.equal(sdb1.uuid, '12345678-1234-4123-8123-123456789abc');
  assert.equal(sdb1.fsavailBytes, 850000000000);
  assert.equal(sdb1.usePercent, 15);

  const sdc1 = merged.find((d) => d.path === '/dev/sdc1');
  assert.ok(sdc1);
  assert.equal(sdc1.mountpoint, '/mnt/extra');
  assert.equal(sdc1.fstype, 'xfs');
});

test('validateFsUuid accepts standard UUIDs and short FAT/exFAT serials while rejecting unsafe input', () => {
  assert.equal(validateFsUuid('12345678-1234-4123-8123-123456789abc'), '12345678-1234-4123-8123-123456789abc');
  assert.equal(validateFsUuid('A1B2-C3D4'), 'A1B2-C3D4');
  assert.equal(validateFsUuid(''), null);
  assert.equal(validateFsUuid('uuid;rm -rf /'), null);
});

test('upsertFstabUuidEntry writes idempotent UUID lines with nofail and timeout', () => {
  const initial = [
    '# /etc/fstab',
    'UUID=root-uuid-1111 / ext4 errors=remount-ro 0 1',
    'UUID=11112222-3333-4444-5555-666677778888 /mnt/old ext4 defaults 0 2',
  ].join('\n');
  const updated = upsertFstabUuidEntry(initial, {
    uuid: '11112222-3333-4444-5555-666677778888',
    mountPoint: '/mnt/1tb-hdd',
    fstype: 'ext4',
  });
  const entries = parseFstabEntries(updated);
  assert.equal(entries.length, 2);
  assert.equal(
    entries[1].spec,
    'UUID=11112222-3333-4444-5555-666677778888',
  );
  assert.equal(entries[1].mountpoint, '/mnt/1tb-hdd');
  assert.equal(entries[1].options, 'defaults,nofail,x-systemd.device-timeout=10s');
  assert.equal(
    isPersistedInFstab(entries, {
      uuid: '11112222-3333-4444-5555-666677778888',
      mountpoint: '/mnt/1tb-hdd',
    }),
    true,
  );
  assert.throws(() =>
    upsertFstabUuidEntry(initial, {
      uuid: '11112222-3333-4444-5555-666677778888',
      mountPoint: '/etc',
      fstype: 'ext4',
    }),
  );
});

test('isUnmountedDirOnRootDisk catches unmounted /mnt/* folders on root disk and allows mounted drives', () => {
  const procMounts = [
    { device: '/dev/sda3', mountpoint: '/', fstype: 'ext4', options: 'rw' },
    { device: '/dev/sdb1', mountpoint: '/mnt/1tb-hdd', fstype: 'ext4', options: 'rw' },
  ];
  assert.equal(
    isUnmountedDirOnRootDisk({ targetPath: '/mnt/ghost', rootDev: 2051, targetDev: 2051, procMounts }),
    true,
  );
  assert.equal(
    isUnmountedDirOnRootDisk({ targetPath: '/mnt/1tb-hdd', rootDev: 2051, targetDev: 2065, procMounts }),
    false,
  );
  assert.equal(
    isUnmountedDirOnRootDisk({ targetPath: '/mnt/1tb-hdd/media', rootDev: 2051, targetDev: 2065, procMounts }),
    false,
  );
  assert.equal(
    isUnmountedDirOnRootDisk({ targetPath: '/home/user/share', rootDev: 2051, targetDev: 2051, procMounts }),
    false,
  );
});
