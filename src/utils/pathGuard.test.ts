import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeMountPoint,
  isCriticalSystemPath,
  isPathStrictlyInside,
  isSystemMountProtected,
  normalizePosixPath,
  validateBlockDevicePath,
  validateSingleFileName,
} from './pathGuard';

test('normalizePosixPath resolves traversal segments safely', () => {
  assert.equal(normalizePosixPath('/mnt/pool/../media/./movies'), '/mnt/media/movies');
  assert.throws(() => normalizePosixPath('relative/path'), /absolute/);
  assert.throws(() => normalizePosixPath('/mnt/pool\0bad'), /Invalid/);
});

test('isCriticalSystemPath protects root, OS subdirectories, and server internals while allowing user storage', () => {
  assert.equal(isCriticalSystemPath('/'), true);
  assert.equal(isCriticalSystemPath('/etc'), true);
  assert.equal(isCriticalSystemPath('/etc/passwd'), true);
  assert.equal(isCriticalSystemPath('/usr/bin'), true);
  assert.equal(isCriticalSystemPath('/opt/server-os'), true);
  assert.equal(isCriticalSystemPath('/opt/server-os/.env'), true);
  assert.equal(isCriticalSystemPath('/opt/server-os/.admin-hash'), true);
  assert.equal(isCriticalSystemPath('/opt/server-os/backend/server.js'), true);
  assert.equal(isCriticalSystemPath('/var/lib/docker'), true);
  assert.equal(isCriticalSystemPath('/root/.ssh'), true);
  assert.equal(isCriticalSystemPath('/run/docker.sock'), true);
  assert.equal(isCriticalSystemPath('/tmp/foo'), true);
  assert.equal(isCriticalSystemPath('/home/ubuntu/.ssh/id_rsa'), true);
  assert.equal(isCriticalSystemPath('/mnt'), true);

  assert.equal(isCriticalSystemPath('/mnt/pool/movies/clip.mkv'), false);
  assert.equal(isCriticalSystemPath('/opt/server-os/apps/jellyfin'), false);
  assert.equal(isCriticalSystemPath('/opt/server-os/backups/test.tar.gz'), false);
  assert.equal(isCriticalSystemPath('/opt/aetheros'), true);
  assert.equal(isCriticalSystemPath('/opt/aetheros/secret'), true);
  assert.equal(isCriticalSystemPath('/opt/aetheros/apps/jellyfin'), false);
  assert.equal(isCriticalSystemPath('/opt/aetheros/stacks/jellyfin'), false);
  assert.equal(isCriticalSystemPath('/opt/aetheros/appdata/jellyfin'), false);
  assert.equal(isCriticalSystemPath('/home/ubuntu/notes.txt'), false);
});

test('isPathStrictlyInside prevents escaping APPS_BASE_DIR on uninstall deleteData', () => {
  assert.equal(isPathStrictlyInside('/opt/server-os/apps/jellyfin', '/opt/server-os/apps'), true);
  assert.equal(isPathStrictlyInside('/opt/server-os/apps', '/opt/server-os/apps'), false);
  assert.equal(isPathStrictlyInside('/opt/server-os/apps/../etc', '/opt/server-os/apps'), false);
  assert.equal(isPathStrictlyInside('/mnt/pool', '/opt/server-os/apps'), false);
});

test('validateBlockDevicePath accepts partition devices and rejects shell/unsafe strings', () => {
  assert.equal(validateBlockDevicePath('/dev/sda1'), '/dev/sda1');
  assert.equal(validateBlockDevicePath('/dev/nvme0n1p1'), '/dev/nvme0n1p1');
  assert.equal(validateBlockDevicePath('/dev/mapper/vg0-data'), '/dev/mapper/vg0-data');
  assert.throws(() => validateBlockDevicePath('/dev/sda1; rm -rf /'), /Unsupported/);
  assert.throws(() => validateBlockDevicePath('/etc/passwd'), /Unsupported/);
});

test('buildSafeMountPoint & isSystemMountProtected behave safely', () => {
  assert.equal(buildSafeMountPoint('Media Archive!'), '/mnt/media-archive');
  assert.equal(buildSafeMountPoint('/dev/sdb1'), '/mnt/sdb1');
  assert.equal(isSystemMountProtected('/'), true);
  assert.equal(isSystemMountProtected('/boot/efi'), true);
  assert.equal(isSystemMountProtected('[SWAP]'), true);
  assert.equal(isSystemMountProtected(''), true);
  assert.equal(isSystemMountProtected('/mnt/usb-backup'), false);
});

test('validateSingleFileName rejects slashes and dot traversal', () => {
  assert.equal(validateSingleFileName('backups-2026'), 'backups-2026');
  assert.throws(() => validateSingleFileName('../etc'), /path separators/);
  assert.throws(() => validateSingleFileName('..'), /path separators/);
  assert.throws(() => validateSingleFileName('a/b'), /path separators/);
});
