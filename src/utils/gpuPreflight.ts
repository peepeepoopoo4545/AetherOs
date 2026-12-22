const BOOT_KERNEL_ENTRY_RE = /^(initrd\.img|vmlinuz)-([0-9][0-9A-Za-z.+-]*)$/;

export interface EnvironmentDetectionResult {
  isContainerOrWsl: boolean;
  environmentType: 'host' | 'container' | 'wsl';
  reason: string;
}

export interface OrphanedBootKernel {
  version: string;
  files: string[];
}

export interface AptGpuFailureAnalysis {
  isDracutOrInitramfs: boolean;
  isDpkgBroken: boolean;
  summary: string;
  command: string;
  stderrExcerpt: string;
  suggestRepair: boolean;
}

export function detectContainerOrWsl(params: {
  detectVirtOutput?: string;
  hasDockerEnv?: boolean;
  hasContainerEnv?: boolean;
  procOsRelease?: string;
} = {}): EnvironmentDetectionResult {
  const virt = String(params.detectVirtOutput || '').trim().toLowerCase();
  const osRelease = String(params.procOsRelease || '').toLowerCase();

  if (osRelease.includes('microsoft') || osRelease.includes('wsl')) {
    return {
      isContainerOrWsl: true,
      environmentType: 'wsl',
      reason:
        'AetherOS detected a WSL environment. Kernel GPU drivers must be installed on the Windows host rather than inside WSL.',
    };
  }

  if (params.hasDockerEnv || params.hasContainerEnv || (virt && virt !== 'none')) {
    const envLabel = virt && virt !== 'none' ? virt : params.hasDockerEnv ? 'docker' : 'container';
    return {
      isContainerOrWsl: true,
      environmentType: 'container',
      reason: `AetherOS is running inside a container (${envLabel}). Containers share the host kernel GPU driver, so installing nvidia-driver-* or running dracut/initramfs inside this container is skipped.`,
    };
  }

  return {
    isContainerOrWsl: false,
    environmentType: 'host',
    reason: '',
  };
}

export function findOrphanedBootKernelVersions(params: {
  bootEntries?: string[];
  moduleDirs?: string[];
  runningKernel?: string;
} = {}): OrphanedBootKernel[] {
  const modSet = new Set(
    (Array.isArray(params.moduleDirs) ? params.moduleDirs : [])
      .map((d) => String(d || '').trim())
      .filter(Boolean),
  );
  const running = String(params.runningKernel || '').trim();
  const orphanedByVersion = new Map<string, string[]>();

  for (const rawEntry of Array.isArray(params.bootEntries) ? params.bootEntries : []) {
    const entry = String(rawEntry || '').trim();
    const match = BOOT_KERNEL_ENTRY_RE.exec(entry);
    if (!match) continue;
    const version = match[2];
    if (!version || version === running) continue;
    if (modSet.has(version)) continue;
    const files = orphanedByVersion.get(version) || [];
    files.push(entry);
    orphanedByVersion.set(version, files);
  }

  return [...orphanedByVersion.entries()].map(([version, files]) => ({
    version,
    files: files.sort(),
  }));
}

export function deriveNvidiaUtilsPackage(driverPkg: string): string | null {
  const match = String(driverPkg || '')
    .trim()
    .toLowerCase()
    .match(/^nvidia-driver-(\d{3}(?:-[a-z0-9]+)?)$/);
  if (!match) return null;
  const branch = match[1].replace(/-open$/, '');
  return `nvidia-utils-${branch}`;
}

export function analyzeAptGpuInstallFailure(
  output: string,
  command = 'apt-get install',
): AptGpuFailureAnalysis {
  const text = String(output || '');
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter(Boolean);
  const excerptLines = lines.slice(-24);
  const stderrExcerpt = excerptLines.join('\n').slice(-2400);

  const missingModuleMatch = text.match(
    /(?:realpath:\s*(\/lib\/modules\/[^\s:]+):\s*No such file or directory|Cannot find module directory[^\n]*)/i,
  );
  const isDracutOrInitramfs =
    /\bdracut\b/i.test(text) ||
    /\binitramfs-tools\b/i.test(text) ||
    /\bupdate-initramfs:\s*failed\b/i.test(text) ||
    Boolean(missingModuleMatch);
  const isDpkgBroken =
    /Sub-process \/usr\/bin\/dpkg returned an error code/i.test(text) ||
    /dpkg was interrupted/i.test(text) ||
    /error processing package/i.test(text) ||
    /unmet dependencies/i.test(text);

  let summary = `GPU driver installation failed while running "${command}".`;
  if (missingModuleMatch) {
    const missingPath = missingModuleMatch[1] || 'a kernel version directory under /lib/modules';
    summary = `initramfs/dracut failed because kernel module directory ${missingPath} is missing. This usually happens when an orphaned /boot/initrd.img-* file remains after a partial kernel removal or when running inside a container without host kernel modules. Use "Repair Broken Packages" to clean up dpkg and retry.`;
  } else if (isDracutOrInitramfs) {
    summary =
      'The driver package installed, but dracut/initramfs-tools failed while rebuilding the boot image. Run "Repair Broken Packages" to finish dpkg configuration safely.';
  } else if (isDpkgBroken) {
    summary =
      'dpkg reported interrupted or broken package configuration. Run "Repair Broken Packages" (dpkg --configure -a && apt-get install -f -y) before retrying.';
  }

  return {
    isDracutOrInitramfs,
    isDpkgBroken,
    summary,
    command,
    stderrExcerpt,
    suggestRepair: true,
  };
}
