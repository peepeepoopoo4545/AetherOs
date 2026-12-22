import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeAptGpuInstallFailure,
  deriveNvidiaUtilsPackage,
  detectContainerOrWsl,
  findOrphanedBootKernelVersions,
} from './gpuPreflight';

test('detectContainerOrWsl distinguishes bare-metal host, containers, and WSL', () => {
  assert.equal(
    detectContainerOrWsl({ detectVirtOutput: 'none', procOsRelease: '6.8.0-45-generic' }).isContainerOrWsl,
    false,
  );
  const dockerRes = detectContainerOrWsl({ hasDockerEnv: true, procOsRelease: '6.8.0-45-generic' });
  assert.equal(dockerRes.isContainerOrWsl, true);
  assert.equal(dockerRes.environmentType, 'container');

  const lxcRes = detectContainerOrWsl({ detectVirtOutput: 'lxc', procOsRelease: '6.8.0-45-generic' });
  assert.equal(lxcRes.isContainerOrWsl, true);
  assert.equal(lxcRes.environmentType, 'container');

  const wslRes = detectContainerOrWsl({ procOsRelease: '5.15.153.1-microsoft-standard-WSL2' });
  assert.equal(wslRes.isContainerOrWsl, true);
  assert.equal(wslRes.environmentType, 'wsl');
});

test('findOrphanedBootKernelVersions ignores running kernel and versions with /lib/modules present', () => {
  const orphans = findOrphanedBootKernelVersions({
    bootEntries: [
      'initrd.img-7.0.0-30-generic',
      'vmlinuz-7.0.0-30-generic',
      'initrd.img-6.8.0-45-generic',
      'initrd.img-7.0.0-31-generic',
      'efi',
      'grub',
    ],
    moduleDirs: ['6.8.0-45-generic'],
    runningKernel: '7.0.0-31-generic',
  });
  assert.deepEqual(orphans, [
    {
      version: '7.0.0-30-generic',
      files: ['initrd.img-7.0.0-30-generic', 'vmlinuz-7.0.0-30-generic'],
    },
  ]);
});

test('deriveNvidiaUtilsPackage maps driver branches to user-space utils package', () => {
  assert.equal(deriveNvidiaUtilsPackage('nvidia-driver-580'), 'nvidia-utils-580');
  assert.equal(deriveNvidiaUtilsPackage('nvidia-driver-550-open'), 'nvidia-utils-550');
  assert.equal(deriveNvidiaUtilsPackage('nvidia-driver-535-server'), 'nvidia-utils-535-server');
  assert.equal(deriveNvidiaUtilsPackage('mesa-va-drivers'), null);
});

test('analyzeAptGpuInstallFailure identifies dracut missing module directory errors and dpkg interruption', () => {
  const dracutLog = [
    'Processing triggers for dracut (110-11)...',
    'update-initramfs: Generating /boot/initrd.img-7.0.0-30-generic',
    'realpath: /lib/modules/7.0.0-30-generic: No such file or directory',
    'dracut[F]: Cannot find module directory',
    'E: Sub-process /usr/bin/dpkg returned an error code (1)',
  ].join('\n');
  const analysis = analyzeAptGpuInstallFailure(dracutLog, 'apt-get install -y nvidia-driver-580');
  assert.equal(analysis.isDracutOrInitramfs, true);
  assert.equal(analysis.isDpkgBroken, true);
  assert.equal(analysis.suggestRepair, true);
  assert.ok(analysis.summary.includes('/lib/modules/7.0.0-30-generic'));
  assert.equal(analysis.command, 'apt-get install -y nvidia-driver-580');
  assert.ok(analysis.stderrExcerpt.includes('dracut[F]'));
});
