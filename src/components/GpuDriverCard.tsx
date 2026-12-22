import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Loader2,
  RefreshCw,
  RotateCw,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  GpuInstallError,
  installGpuDriversStream,
  repairGpuDriversStream,
} from '../services/serverOsClient';
import { GpuDriverStatus } from '../types/serverOs';

interface GpuDriverCardProps {
  status: GpuDriverStatus | null;
  loading?: boolean;
  setupMode?: boolean;
  onStatusUpdated: (next: GpuDriverStatus) => void;
  onRefresh?: () => Promise<void> | void;
  onRebootRequested?: () => void;
}

export function GpuDriverCard({
  status,
  loading = false,
  setupMode = false,
  onStatusUpdated,
  onRefresh,
  onRebootRequested,
}: GpuDriverCardProps) {
  const [selectedPkg, setSelectedPkg] = useState(status?.recommendedPackage || '');
  const [installing, setInstalling] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [errorCommand, setErrorCommand] = useState<string | null>(null);
  const [errorStderr, setErrorStderr] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(false);
  const [installDoneMsg, setInstallDoneMsg] = useState<string | null>(null);
  const [needsRebootBanner, setNeedsRebootBanner] = useState(false);

  useEffect(() => {
    if (status?.recommendedPackage) {
      setSelectedPkg((prev) =>
        prev && status.availablePackages.includes(prev) ? prev : status.recommendedPackage,
      );
    } else if (status?.availablePackages.length) {
      setSelectedPkg((prev) =>
        prev && status.availablePackages.includes(prev) ? prev : status.availablePackages[0],
      );
    }
    if (status?.requiresReboot) {
      setNeedsRebootBanner(true);
    }
  }, [status]);

  const busy = installing || repairing;

  const handleInstall = async (options?: { installUtilsOnly?: boolean }) => {
    if (!status || busy) return;
    setError(null);
    setErrorCommand(null);
    setErrorStderr(null);
    setSkipped(false);
    setInstallDoneMsg(null);
    setInstalling(true);
    setLogs([`Starting driver setup for ${status.model}...`]);

    try {
      const targetPkg = selectedPkg || status.recommendedPackage;
      const result = await installGpuDriversStream({
        packageName: targetPkg || undefined,
        setupMode,
        installUtilsOnly: options?.installUtilsOnly,
        onProgress: (ev) => {
          if (ev.message) {
            setLogs((prev) => [...prev.slice(-30), ev.message]);
          }
          if (ev.requiresReboot) {
            setNeedsRebootBanner(true);
          }
        },
      });
      setInstallDoneMsg(result.message);
      setNeedsRebootBanner(Boolean(result.requiresReboot));
      if (!result.skippedContainer) {
        onStatusUpdated({
          ...status,
          driverInstalled: true,
          containerToolkitInstalled:
            status.vendor === 'nvidia' ? true : status.containerToolkitInstalled,
          needsInstall: false,
          requiresReboot: Boolean(result.requiresReboot),
          driverVersion:
            status.driverVersion ||
            (targetPkg ? targetPkg.replace(/^nvidia-driver-/, '') : 'Installed'),
          message: result.message,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Driver installation failed.';
      setError(msg);
      if (err instanceof GpuInstallError) {
        setErrorCommand(err.failedCommand || null);
        setErrorStderr(err.stderrExcerpt || null);
      }
      setLogs((prev) => [...prev.slice(-30), `Error: ${msg}`]);
    } finally {
      setInstalling(false);
    }
  };

  const handleRepairPackages = async () => {
    if (busy) return;
    setError(null);
    setErrorCommand(null);
    setErrorStderr(null);
    setInstallDoneMsg(null);
    setRepairing(true);
    setLogs(['Running package repair (dpkg --configure -a & apt-get install -f -y)...']);

    try {
      const result = await repairGpuDriversStream({
        setupMode,
        onProgress: (ev) => {
          if (ev.message) {
            setLogs((prev) => [...prev.slice(-30), ev.message]);
          }
        },
      });
      setInstallDoneMsg(result.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Package repair failed.';
      setError(msg);
      if (err instanceof GpuInstallError) {
        setErrorCommand(err.failedCommand || null);
        setErrorStderr(err.stderrExcerpt || null);
      }
      setLogs((prev) => [...prev.slice(-30), `Error: ${msg}`]);
    } finally {
      setRepairing(false);
    }
  };

  if (loading && !status) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-white/[0.14] bg-white/[0.06] p-4 text-xs text-[#C4C6D0]">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--md-primary)]" />
        <span>Checking GPU hardware and Ubuntu driver status…</span>
      </div>
    );
  }

  if (!status || !status.detected) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.12] bg-white/[0.05] p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.08] text-[#9E9FA8]">
            <Cpu className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[#E4E2E6]">No Dedicated GPU Detected</p>
            <p className="mt-0.5 text-xs text-[#9E9FA8]">
              {status?.message ||
                'Running in CPU-only mode. Driver installation is not required.'}
            </p>
          </div>
        </div>
        {onRefresh && (
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] px-3.5 py-1.5 text-xs font-medium text-[#C4C6D0] hover:bg-white/[0.12]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-check
          </button>
        )}
      </div>
    );
  }

  const showPrompt = status.needsInstall && !installing && !installDoneMsg && !skipped;
  const vendorLabel = status.vendor.toUpperCase();

  return (
    <div
      className={`rounded-2xl border p-4 transition-colors sm:p-5 ${
        status.needsInstall && !installDoneMsg && !skipped
          ? 'border-[var(--md-primary)]/45 bg-[var(--md-primary-container)]/18'
          : 'border-white/[0.14] bg-white/[0.06]'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              status.needsInstall && !installDoneMsg
                ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                : 'bg-[#213328] text-[#A6D5B0]'
            }`}
          >
            {status.needsInstall && !installDoneMsg ? (
              <Sparkles className="h-5 w-5" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-[#E4E2E6]">{status.model}</p>
              <span className="rounded-md border border-white/[0.14] bg-white/[0.07] px-2 py-0.5 font-mono text-[10px] font-medium text-[#C4C6D0]">
                {vendorLabel}
                {status.pciId ? ` · ${status.pciId}` : ''}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#9E9FA8]">
              <span>
                Driver:{' '}
                <strong className={status.driverInstalled ? 'text-[#A6D5B0]' : 'text-[#FFDAD6]'}>
                  {status.driverInstalled
                    ? status.driverVersion || 'Installed'
                    : 'Not installed'}
                </strong>
              </span>
              {status.vendor === 'nvidia' && (
                <span>
                  Container Toolkit:{' '}
                  <strong
                    className={
                      status.containerToolkitInstalled ? 'text-[#A6D5B0]' : 'text-[#F4D58D]'
                    }
                  >
                    {status.containerToolkitInstalled ? 'Ready' : 'Missing'}
                  </strong>
                </span>
              )}
            </div>
          </div>
        </div>

        {onRefresh && !installing && (
          <button
            type="button"
            onClick={() => {
              setSkipped(false);
              setError(null);
              void onRefresh();
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] px-3 py-1.5 text-[11px] font-medium text-[#C4C6D0] hover:bg-white/[0.12]"
          >
            <RefreshCw className="h-3 w-3" />
            Re-check
          </button>
        )}
      </div>

      {/* Container / WSL environment notice */}
      {status.environmentType && status.environmentType !== 'host' && (
        <div
          data-testid="gpu-env-notice"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#F4D58D]/35 bg-[#332B19]/60 px-3.5 py-2.5 text-xs text-[#FCE7B2]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F4D58D]" />
          <div className="space-y-1">
            <p className="font-semibold">
              {status.environmentType === 'wsl'
                ? 'WSL Environment Detected'
                : 'Container Environment Detected'}
            </p>
            <p className="leading-relaxed opacity-90">
              {status.environmentReason ||
                'Kernel GPU drivers are managed by the host OS. Full kernel driver installation and initramfs/dracut rebuilds are skipped automatically.'}
            </p>
          </div>
        </div>
      )}

      {/* Missing kernel modules warning on bare metal */}
      {status.environmentType === 'host' && status.kernelModulesPresent === false && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FFB4AB]/35 bg-[#3A2326]/80 px-3.5 py-2.5 text-xs text-[#FFDAD6]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB4AB]" />
          <span>
            Kernel module directory for the running kernel is missing. AetherOS will attempt to install matching kernel headers and modules first before running driver setup.
          </span>
        </div>
      )}

      {/* Prompt asking user if they want to install drivers for detected card */}
      {showPrompt && (
        <div className="mt-4 space-y-3 border-t border-white/[0.12] pt-4">
          {status.environmentType && status.environmentType !== 'host' ? (
            <p className="text-xs leading-relaxed text-[#E4E2E6]">
              Because AetherOS is running in{' '}
              <strong className="font-semibold">{status.environmentType}</strong>, install drivers on the host machine. If you need user-space CLI utilities (like{' '}
              <span className="font-mono">nvidia-smi</span>), you can optionally install utilities only without modifying kernel modules.
            </p>
          ) : (
            <p className="text-xs leading-relaxed text-[#E4E2E6]">
              We detected a <strong className="font-semibold">{status.model}</strong> without{' '}
              {status.driverInstalled
                ? 'the full GPU container runtime configured.'
                : 'active Ubuntu drivers installed.'}{' '}
              Would you like AetherOS to install{' '}
              <span className="font-mono text-[var(--md-primary)]">
                {selectedPkg || status.recommendedPackage}
              </span>
              {status.vendor === 'nvidia' && !status.containerToolkitInstalled
                ? ' and the NVIDIA Container Toolkit'
                : ''}{' '}
              for you?
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            {status.availablePackages.length > 1 && (
              <select
                aria-label="Select GPU driver package"
                value={selectedPkg}
                onChange={(e) => setSelectedPkg(e.target.value)}
                className="min-w-[190px] rounded-xl border border-white/[0.16] bg-[#0d111a] px-3 py-2 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
              >
                {status.availablePackages.map((pkg) => (
                  <option key={pkg} value={pkg}>
                    {pkg}
                    {pkg === status.recommendedPackage ? ' (recommended)' : ''}
                  </option>
                ))}
              </select>
            )}

            {status.environmentType && status.environmentType !== 'host' ? (
              status.vendor === 'nvidia' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleInstall({ installUtilsOnly: true })}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--md-primary)] px-4 py-2 text-xs font-semibold text-[var(--md-on-primary)] transition hover:opacity-90 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Install Utilities Only
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleInstall()}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--md-primary)] px-4 py-2 text-xs font-semibold text-[var(--md-on-primary)] transition hover:opacity-90 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Install Drivers Now
              </button>
            )}

            <button
              type="button"
              data-testid="gpu-repair-packages-btn"
              disabled={busy}
              onClick={() => void handleRepairPackages()}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.16] bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-[#E4E2E6] transition hover:bg-white/[0.14] disabled:opacity-50"
            >
              <Wrench className="h-3.5 w-3.5" />
              Repair Broken Packages
            </button>

            {setupMode && (
              <button
                type="button"
                onClick={() => setSkipped(true)}
                className="rounded-full border border-white/[0.14] px-4 py-2 text-xs font-medium text-[#C4C6D0] transition hover:bg-white/[0.12]"
              >
                Skip for now
              </button>
            )}
          </div>
        </div>
      )}

      {/* Skipped notice in Setup Wizard */}
      {skipped && status.needsInstall && !installing && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.1] pt-3 text-xs text-[#9E9FA8]">
          <span>
            Driver setup skipped. You can install drivers anytime under{' '}
            <strong className="text-[#C4C6D0]">Settings → Hardware &amp; GPU</strong>.
          </span>
          <button
            type="button"
            onClick={() => setSkipped(false)}
            className="font-medium text-[var(--md-primary)] hover:underline"
          >
            Show install option
          </button>
        </div>
      )}

      {/* Streaming progress log */}
      {(busy || logs.length > 0) && (
        <div className="mt-4 overflow-hidden rounded-xl border border-white/[0.12] bg-[#090c12]">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-3 py-2 text-[11px] text-[#9E9FA8]">
            <span className="inline-flex items-center gap-1.5">
              {busy ? (
                <Loader2 className="h-3 w-3 animate-spin text-[var(--md-primary)]" />
              ) : (
                <Terminal className="h-3 w-3" />
              )}
              {repairing
                ? 'Repairing broken packages…'
                : installing
                  ? 'Installing drivers…'
                  : 'Driver install log'}
            </span>
          </div>
          <div className="max-h-40 space-y-1 overflow-y-auto p-3 font-mono text-[11px] text-[#C4C6D0]">
            {logs.map((line, idx) => (
              <div key={idx} className={line.startsWith('Error:') ? 'text-[#FFB4AB]' : ''}>
                {line}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Error banner with structured stderr excerpt + recovery actions */}
      {error && (
        <div
          role="alert"
          className="mt-3 space-y-2.5 rounded-xl border border-[#FFB4AB]/35 bg-[#3A2326] px-3.5 py-3 text-xs text-[#FFDAD6]"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <span className="leading-relaxed">{error}</span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRepairPackages()}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.16] px-3 py-1 text-[11px] font-semibold hover:bg-white/[0.24] disabled:opacity-50"
              >
                <Wrench className="h-3 w-3" />
                Repair Broken Packages
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleInstall()}
                className="rounded-full bg-white/[0.12] px-3 py-1 text-[11px] font-medium hover:bg-white/[0.2] disabled:opacity-50"
              >
                Retry
              </button>
            </div>
          </div>
          {errorCommand && (
            <div className="rounded-lg bg-black/30 px-2.5 py-1.5 font-mono text-[11px] text-[#FFDAD6]/90">
              Command: {errorCommand}
            </div>
          )}
          {errorStderr && (
            <pre className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-lg bg-black/35 px-2.5 py-2 font-mono text-[10px] leading-relaxed text-[#FFB4AB]">
              {errorStderr}
            </pre>
          )}
        </div>
      )}

      {/* Reboot recommended banner */}
      {needsRebootBanner && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F4D58D]/35 bg-[#332B19]/70 px-3.5 py-2.5 text-xs text-[#FCE7B2]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#F4D58D]" />
            <span>
              {installDoneMsg ||
                'Reboot recommended so Ubuntu activates the newly installed GPU kernel driver.'}
            </span>
          </div>
          {onRebootRequested && !setupMode && (
            <button
              type="button"
              onClick={onRebootRequested}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#F4D58D] px-3 py-1 text-[11px] font-semibold text-[#2A2008] hover:opacity-90"
            >
              <RotateCw className="h-3 w-3" />
              Reboot Now
            </button>
          )}
        </div>
      )}

      {/* Ready state */}
      {!status.needsInstall && !needsRebootBanner && !installing && (
        <p className="mt-3 border-t border-white/[0.1] pt-3 text-xs text-[#A6D5B0]">
          {installDoneMsg ||
            status.message ||
            `${status.model} is ready for Docker GPU passthrough.`}
        </p>
      )}
    </div>
  );
}
