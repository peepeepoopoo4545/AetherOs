import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Cloud,
  Cpu,
  Eye,
  EyeOff,
  FolderOpen,
  HardDrive,
  Lock,
  Palette,
  Rocket,
  Server,
  Sparkles,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  completeInitialSetup,
  fetchSetupEnvironment,
} from '../services/serverOsClient';
import { MATERIAL_ACCENTS } from '../theme/materialYou';
import {
  MaterialAccentKey,
  SetupCompleteResponse,
  SetupEnvironmentInfo,
} from '../types/serverOs';
import {
  extractCloudflareTunnelToken,
  validateAppsBaseDir,
  validateHostname,
} from '../utils/systemHelpers';
import { formatBytes } from '../utils/telemetryFormat';

interface SetupWizardProps {
  isOpen: boolean;
  isPreview?: boolean;
  accentKey: MaterialAccentKey;
  onChangeAccent: (key: MaterialAccentKey) => void;
  onCompleted: (result: SetupCompleteResponse) => Promise<void> | void;
  onClosePreview?: () => void;
}

const STEPS = [
  { id: 1, label: 'Theme', icon: Palette },
  { id: 2, label: 'Account', icon: Lock },
  { id: 3, label: 'Storage & GPU', icon: HardDrive },
  { id: 4, label: 'Remote Access', icon: Cloud },
] as const;

type WizardStep = 1 | 2 | 3 | 4;

export function SetupWizard({
  isOpen,
  isPreview = false,
  accentKey,
  onChangeAccent,
  onCompleted,
  onClosePreview,
}: SetupWizardProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [loadingEnv, setLoadingEnv] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [envInfo, setEnvInfo] = useState<SetupEnvironmentInfo | null>(null);

  // Step 2: Admin Account
  const [hostname, setHostname] = useState('aether-node-01');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);

  // Step 3: Storage & GPU
  const [appsBaseDir, setAppsBaseDir] = useState('/opt/server-os/apps');
  const [customPathMode, setCustomPathMode] = useState(false);
  const [defaultGpu, setDefaultGpu] = useState(true);

  // Step 4: Remote Access
  const [cloudflareToken, setCloudflareToken] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setStep(1);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setCloudflareToken('');
    setCustomPathMode(false);
    setLoadingEnv(true);

    fetchSetupEnvironment()
      .then((info) => {
        if (!active) return;
        setEnvInfo(info);
        setHostname(info.hostname || 'aether-node-01');
        setAppsBaseDir(info.appsBaseDir || '/opt/server-os/apps');
        setDefaultGpu(Boolean(info.gpu?.available));
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to inspect server hardware during setup.',
        );
      })
      .finally(() => {
        if (active) setLoadingEnv(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  const storageOptions = useMemo(() => {
    const base = [
      {
        path: '/opt/server-os/apps',
        title: 'Default OS Volume',
        subtitle: 'Standard system install path',
        meta: 'Recommended default',
      },
    ];
    for (const drive of envInfo?.mountedDrives || []) {
      const candidate = `${drive.mount.replace(/\/+$/, '')}/apps`;
      if (candidate !== '/opt/server-os/apps') {
        base.push({
          path: candidate,
          title: drive.mount,
          subtitle: `${drive.fs} · ${drive.type.toUpperCase()}`,
          meta: `${formatBytes(drive.availableBytes)} free of ${formatBytes(drive.sizeBytes)}`,
        });
      }
    }
    return base;
  }, [envInfo]);

  if (!isOpen) return null;

  const passwordLongEnough = password.length >= 8;
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  const handleNext = () => {
    setError(null);

    if (step === 2) {
      try {
        validateHostname(hostname);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Invalid hostname.');
        return;
      }
      if (!passwordLongEnough) {
        setError('Admin password must be at least 8 characters long.');
        return;
      }
      if (!passwordsMatch) {
        setError('Password confirmation does not match.');
        return;
      }
    }

    if (step === 3) {
      try {
        setAppsBaseDir(validateAppsBaseDir(appsBaseDir));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Invalid app data directory.');
        return;
      }
    }

    if (step < 4) {
      setStep((prev) => (prev + 1) as WizardStep);
    }
  };

  const handleBack = () => {
    setError(null);
    if (step > 1) {
      setStep((prev) => (prev - 1) as WizardStep);
    }
  };

  const finishSetup = async (skipTunnel: boolean) => {
    setError(null);
    let safeHost: string;
    let safeDir: string;
    try {
      safeHost = validateHostname(hostname);
      safeDir = validateAppsBaseDir(appsBaseDir);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please check your setup values.');
      return;
    }

    if (!passwordLongEnough || !passwordsMatch) {
      setError('Please enter and confirm an admin password of at least 8 characters.');
      setStep(2);
      return;
    }

    const tokenToUse = skipTunnel ? '' : cloudflareToken.trim();
    if (tokenToUse) {
      try {
        extractCloudflareTunnelToken(tokenToUse);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Invalid Cloudflare Tunnel token.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const result = await completeInitialSetup({
        hostname: safeHost,
        password,
        accentKey,
        appsBaseDir: safeDir,
        defaultGpuForNewApps: defaultGpu,
        cloudflareToken: tokenToUse || undefined,
      });
      await onCompleted(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to complete initial setup.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (step < 4) {
      handleNext();
    } else {
      finishSetup(false);
    }
  };

  const activePalette = MATERIAL_ACCENTS[accentKey] || MATERIAL_ACCENTS.lavender;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-wizard-title"
      className="fixed inset-0 z-50 flex min-h-screen flex-col items-center justify-center overflow-y-auto bg-[#121318] px-4 py-8 text-[var(--md-on-surface)]"
    >
      {/* Subtle Dynamic Material You Ambient Surface Tint */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-40 left-1/2 h-[520px] w-[720px] -translate-x-1/2 rounded-full blur-[120px] transition-colors duration-500"
          style={{ backgroundColor: `${activePalette.primary}18` }}
        />
        <div
          className="absolute -bottom-32 right-0 h-[360px] w-[480px] rounded-full blur-[120px] transition-colors duration-500"
          style={{ backgroundColor: `${activePalette.tertiary}12` }}
        />
      </div>

      <div className="relative z-10 w-full max-w-3xl">
        {/* Top Brand & Preview Exit Bar */}
        <div className="mb-5 flex items-center justify-between gap-4 px-1">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
              <Server className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-base font-semibold tracking-tight text-[#E4E2E6]">
                AetherOS
              </p>
              <p className="text-[11px] text-[#9E9FA8]">
                {isPreview ? 'Setup Wizard Preview' : 'Initial Server Configuration'}
              </p>
            </div>
          </div>

          {isPreview && onClosePreview && (
            <button
              type="button"
              onClick={onClosePreview}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--md-outline-variant)] bg-[#1E1F25] px-4 py-1.5 text-xs font-medium text-[#C4C6D0] transition hover:bg-[#282A30] hover:text-[#E4E2E6]"
            >
              <X className="h-3.5 w-3.5" />
              Exit Preview
            </button>
          )}
        </div>

        {/* Main Elevated Material 3 Surface Card */}
        <div className="overflow-hidden rounded-[28px] border border-[var(--md-outline-variant)] bg-[#1A1B20]">
          {/* Stepper Rail */}
          <div className="border-b border-[var(--md-outline-variant)] bg-[#16171C] px-5 py-4 sm:px-7">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {STEPS.map((item) => {
                const Icon = item.icon;
                const active = step === item.id;
                const completed = step > item.id;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center gap-2.5 rounded-full px-3 py-2 text-xs font-medium transition ${
                      active
                        ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                        : completed
                          ? 'bg-[#213328] text-[#A6D5B0]'
                          : 'bg-[#1E1F25] text-[#8E9099]'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                        active
                          ? 'bg-[var(--md-primary)] text-[var(--md-on-primary)]'
                          : completed
                            ? 'bg-[#A6D5B0] text-[#0F381E]'
                            : 'bg-[#282A30] text-[#9E9FA8]'
                      }`}
                    >
                      {completed ? <Check className="h-3 w-3" /> : item.id}
                    </span>
                    <Icon className="hidden h-3.5 w-3.5 shrink-0 sm:block" />
                    <span className="truncate">{item.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleFormSubmit} className="p-6 sm:p-8">
            {error && (
              <div
                role="alert"
                className="mb-6 rounded-2xl border border-[#FFB4AB]/30 bg-[#3A2326] px-4 py-3 text-xs text-[#FFDAD6]"
              >
                {error}
              </div>
            )}

            {/* STEP 1 — WELCOME & THEME */}
            {step === 1 && (
              <div className="space-y-6">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-secondary-container)] px-3 py-1 text-[11px] font-medium text-[var(--md-on-secondary-container)]">
                    <Sparkles className="h-3 w-3" />
                    Step 1 of 4
                  </span>
                  <h1
                    id="setup-wizard-title"
                    className="mt-3 font-display text-2xl font-semibold tracking-tight text-[#E4E2E6] sm:text-3xl"
                  >
                    Welcome to AetherOS
                  </h1>
                  <p className="mt-2 max-w-xl text-sm text-[#9E9FA8]">
                    Let&apos;s personalize your server workspace, create your admin password, select where Docker app data lives, and optionally enable remote access.
                  </p>
                </div>

                <div>
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
                    Choose Material You Accent
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {Object.values(MATERIAL_ACCENTS).map((palette) => {
                      const active = accentKey === palette.key;
                      return (
                        <button
                          key={palette.key}
                          type="button"
                          onClick={() => onChangeAccent(palette.key)}
                          className={`flex items-center justify-between gap-3 rounded-3xl border p-4 text-left transition ${
                            active
                              ? 'border-[var(--md-primary)] bg-[#262830]'
                              : 'border-[var(--md-outline-variant)] bg-[#1E1F25] hover:bg-[#24262D]'
                          }`}
                        >
                          <div className="flex items-center gap-3.5">
                            <span
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/15"
                              style={{ backgroundColor: palette.swatch }}
                            >
                              {active && (
                                <Check
                                  className="h-5 w-5"
                                  style={{ color: palette.onPrimary }}
                                />
                              )}
                            </span>
                            <div>
                              <p className="text-sm font-semibold text-[#E4E2E6]">
                                {palette.label}
                              </p>
                              <p className="text-xs text-[#9E9FA8]">
                                {active ? 'Active theme palette' : 'Click to preview live'}
                              </p>
                            </div>
                          </div>
                          <span
                            className="h-3 w-8 rounded-full"
                            style={{ backgroundColor: palette.primaryContainer }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Compact Live Theme Surface Preview */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--md-outline-variant)] bg-[#1E1F25] px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--md-primary)]" />
                    <span className="text-xs text-[#C4C6D0]">
                      Theme preview: <strong className="text-[#E4E2E6]">{activePalette.label}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[var(--md-secondary-container)] px-3 py-1 text-[11px] font-medium text-[var(--md-on-secondary-container)]">
                      GPU Ready
                    </span>
                    <span className="rounded-full bg-[var(--md-primary)] px-3 py-1 text-[11px] font-semibold text-[var(--md-on-primary)]">
                      Primary Action
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2 — ADMIN ACCOUNT */}
            {step === 2 && (
              <div className="space-y-6">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-secondary-container)] px-3 py-1 text-[11px] font-medium text-[var(--md-on-secondary-container)]">
                    <Lock className="h-3 w-3" />
                    Step 2 of 4
                  </span>
                  <h1
                    id="setup-wizard-title"
                    className="mt-3 font-display text-2xl font-semibold tracking-tight text-[#E4E2E6]"
                  >
                    Server Identity &amp; Admin Account
                  </h1>
                  <p className="mt-1.5 text-sm text-[#9E9FA8]">
                    Give your node a memorable hostname and protect it with a strong administrator password.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="setup-hostname"
                      className="mb-1.5 block text-xs font-medium text-[#C4C6D0]"
                    >
                      Server Hostname
                    </label>
                    <input
                      id="setup-hostname"
                      type="text"
                      required
                      value={hostname}
                      onChange={(e) => {
                        setHostname(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="aether-node-01"
                      className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[#282A30] px-4 py-3 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                    />
                    <p className="mt-1.5 text-[11px] text-[#9E9FA8]">
                      1–63 letters, numbers, or hyphens. Applied via <span className="font-mono">hostnamectl</span> on Ubuntu.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="setup-password"
                        className="mb-1.5 block text-xs font-medium text-[#C4C6D0]"
                      >
                        Admin Password
                      </label>
                      <div className="relative">
                        <input
                          id="setup-password"
                          type={showPasswords ? 'text' : 'password'}
                          required
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="Minimum 8 characters"
                          className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[#282A30] px-4 py-3 pr-11 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPasswords((prev) => !prev)}
                          aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9E9FA8] hover:text-[#E4E2E6]"
                        >
                          {showPasswords ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="setup-confirm-password"
                        className="mb-1.5 block text-xs font-medium text-[#C4C6D0]"
                      >
                        Confirm Admin Password
                      </label>
                      <input
                        id="setup-confirm-password"
                        type={showPasswords ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="Re-enter password"
                        className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[#282A30] px-4 py-3 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-1">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${
                        passwordLongEnough
                          ? 'bg-[#213328] text-[#A6D5B0]'
                          : 'bg-[#282A30] text-[#9E9FA8]'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      At least 8 characters
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${
                        passwordsMatch
                          ? 'bg-[#213328] text-[#A6D5B0]'
                          : 'bg-[#282A30] text-[#9E9FA8]'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Passwords match
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3 — STORAGE & GPU */}
            {step === 3 && (
              <div className="space-y-6">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-secondary-container)] px-3 py-1 text-[11px] font-medium text-[var(--md-on-secondary-container)]">
                    <Cpu className="h-3 w-3" />
                    Step 3 of 4
                  </span>
                  <h1
                    id="setup-wizard-title"
                    className="mt-3 font-display text-2xl font-semibold tracking-tight text-[#E4E2E6]"
                  >
                    Storage &amp; GPU Defaults
                  </h1>
                  <p className="mt-1.5 text-sm text-[#9E9FA8]">
                    Review detected hardware and choose where AetherOS stores Docker Compose stacks and persistent app volumes.
                  </p>
                </div>

                {/* Detected Hardware Summary */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-4">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#9E9FA8]">
                      Processor
                    </p>
                    <p className="mt-1.5 text-sm font-semibold text-[#E4E2E6]">
                      {loadingEnv ? 'Detecting…' : envInfo?.cpu.model || 'Server CPU'}
                    </p>
                    <p className="mt-0.5 text-xs text-[#9E9FA8]">
                      {envInfo ? `${envInfo.cpu.cores} logical cores` : 'Checking topology'}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-4">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#9E9FA8]">
                      Memory
                    </p>
                    <p className="mt-1.5 text-sm font-semibold text-[#E4E2E6]">
                      {loadingEnv ? 'Detecting…' : `${envInfo?.memory.totalGb ?? 0} GB RAM`}
                    </p>
                    <p className="mt-0.5 text-xs text-[#9E9FA8]">Available for containers</p>
                  </div>
                  <div className="rounded-2xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-4">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#9E9FA8]">
                      GPU Acceleration
                    </p>
                    <p className="mt-1.5 text-sm font-semibold text-[#E4E2E6]">
                      {loadingEnv
                        ? 'Detecting…'
                        : envInfo?.gpu.available
                          ? envInfo.gpu.model
                          : 'No GPU Detected'}
                    </p>
                    <p className="mt-0.5 text-xs text-[#9E9FA8]">
                      {envInfo?.gpu.available
                        ? envInfo.gpu.vramTotalMb > 0
                          ? `${Math.round(envInfo.gpu.vramTotalMb / 1024)} GB VRAM · ${envInfo.gpu.vendor.toUpperCase()}`
                          : envInfo.gpu.driverVersion
                        : 'CPU-only mode'}
                    </p>
                  </div>
                </div>

                {/* App Data Directory Picker */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
                      Default App Data Directory
                    </label>
                    <button
                      type="button"
                      onClick={() => setCustomPathMode((prev) => !prev)}
                      className="text-xs font-medium text-[var(--md-primary)] hover:underline"
                    >
                      {customPathMode ? 'Choose detected drive' : 'Enter custom path'}
                    </button>
                  </div>

                  {!customPathMode ? (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {storageOptions.map((opt) => {
                        const selected = appsBaseDir === opt.path;
                        return (
                          <button
                            key={opt.path}
                            type="button"
                            onClick={() => setAppsBaseDir(opt.path)}
                            className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                              selected
                                ? 'border-[var(--md-primary)] bg-[#262830]'
                                : 'border-[var(--md-outline-variant)] bg-[#1E1F25] hover:bg-[#24262D]'
                            }`}
                          >
                            <FolderOpen
                              className={`mt-0.5 h-4 w-4 shrink-0 ${
                                selected ? 'text-[var(--md-primary)]' : 'text-[#9E9FA8]'
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-mono text-xs font-semibold text-[#E4E2E6]">
                                {opt.path}
                              </p>
                              <p className="mt-0.5 text-xs text-[#C4C6D0]">{opt.title}</p>
                              <p className="mt-0.5 text-[11px] text-[#9E9FA8]">{opt.meta}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div>
                      <input
                        type="text"
                        value={appsBaseDir}
                        onChange={(e) => {
                          setAppsBaseDir(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="/mnt/pool/apps"
                        className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[#282A30] px-4 py-3 font-mono text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                      />
                      <p className="mt-1.5 text-[11px] text-[#9E9FA8]">
                        Saved to <span className="font-mono">APPS_BASE_DIR</span> in <span className="font-mono">/opt/server-os/.env</span>. System folders like <span className="font-mono">/etc</span> or <span className="font-mono">/var</span> are blocked.
                      </p>
                    </div>
                  )}
                </div>

                {/* Default GPU Acceleration Toggle */}
                <div className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-4">
                  <div>
                    <p className="text-sm font-semibold text-[#E4E2E6]">
                      Default GPU Acceleration for New Apps
                    </p>
                    <p className="mt-0.5 text-xs text-[#9E9FA8]">
                      Automatically pre-enable NVIDIA / <span className="font-mono">/dev/dri</span> passthrough when installing media and AI containers.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={defaultGpu}
                    aria-label="Toggle Default GPU Acceleration"
                    onClick={() => setDefaultGpu((prev) => !prev)}
                    className={`relative h-8 w-14 shrink-0 rounded-full border transition ${
                      defaultGpu
                        ? 'border-[var(--md-primary)] bg-[var(--md-primary)]'
                        : 'border-[#5C5E67] bg-[#282A30]'
                    }`}
                  >
                    <span
                      className={`block h-6 w-6 rounded-full transition-transform ${
                        defaultGpu
                          ? 'translate-x-7 bg-[var(--md-on-primary)]'
                          : 'translate-x-1 bg-[#9E9FA8]'
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4 — REMOTE ACCESS & LAUNCH */}
            {step === 4 && (
              <div className="space-y-6">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-secondary-container)] px-3 py-1 text-[11px] font-medium text-[var(--md-on-secondary-container)]">
                    <Rocket className="h-3 w-3" />
                    Step 4 of 4
                  </span>
                  <h1
                    id="setup-wizard-title"
                    className="mt-3 font-display text-2xl font-semibold tracking-tight text-[#E4E2E6]"
                  >
                    Remote Access &amp; Launch
                  </h1>
                  <p className="mt-1.5 text-sm text-[#9E9FA8]">
                    Optionally connect a Cloudflare Zero Trust Tunnel so you can reach AetherOS from anywhere without opening router ports.
                  </p>
                </div>

                <div className="rounded-3xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-5">
                  <label
                    htmlFor="setup-cf-token"
                    className="mb-1.5 block text-xs font-medium text-[#C4C6D0]"
                  >
                    Cloudflare Tunnel Token or Install Command (Optional)
                  </label>
                  <input
                    id="setup-cf-token"
                    type="password"
                    value={cloudflareToken}
                    onChange={(e) => setCloudflareToken(e.target.value)}
                    placeholder="eyJhIjoi... or sudo cloudflared service install eyJ..."
                    className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[#282A30] px-4 py-3 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                  />
                  <p className="mt-2 text-[11px] text-[#9E9FA8]">
                    Paste either the connector token or the full <span className="font-mono">cloudflared</span> / <span className="font-mono">docker run</span> snippet. You can also configure or skip this later in System Settings.
                  </p>
                </div>

                {/* Configuration Review */}
                <div className="rounded-3xl border border-[var(--md-outline-variant)] bg-[#16171C] p-5">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
                    Ready to Apply
                  </p>
                  <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-[#1E1F25] px-3.5 py-2.5">
                      <span className="text-[#9E9FA8]">Theme</span>
                      <span className="font-medium text-[#E4E2E6]">{activePalette.label}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-[#1E1F25] px-3.5 py-2.5">
                      <span className="text-[#9E9FA8]">Hostname</span>
                      <span className="font-mono font-medium text-[#E4E2E6]">{hostname}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-[#1E1F25] px-3.5 py-2.5">
                      <span className="text-[#9E9FA8]">App Data</span>
                      <span className="truncate font-mono font-medium text-[#E4E2E6]">
                        {appsBaseDir}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-[#1E1F25] px-3.5 py-2.5">
                      <span className="text-[#9E9FA8]">GPU Default</span>
                      <span className="font-medium text-[#E4E2E6]">
                        {defaultGpu ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Footer Navigation Actions */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--md-outline-variant)] pt-6">
              <div>
                {step > 1 && (
                  <button
                    type="button"
                    onClick={handleBack}
                    disabled={submitting}
                    className="inline-flex items-center gap-2 rounded-full border border-[var(--md-outline-variant)] px-5 py-2.5 text-xs font-medium text-[#C4C6D0] transition hover:bg-[#282A30] disabled:opacity-40"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {step === 4 && (
                  <button
                    type="button"
                    onClick={() => finishSetup(true)}
                    disabled={submitting}
                    className="rounded-full border border-[var(--md-outline-variant)] px-5 py-2.5 text-xs font-medium text-[#C4C6D0] transition hover:bg-[#282A30] disabled:opacity-40"
                  >
                    Skip Tunnel &amp; Finish
                  </button>
                )}

                {step < 4 ? (
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 rounded-full bg-[var(--md-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--md-on-primary)] transition hover:opacity-90"
                  >
                    Continue
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 rounded-full bg-[var(--md-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--md-on-primary)] transition hover:opacity-90 disabled:opacity-50"
                  >
                    <Rocket className="h-3.5 w-3.5" />
                    {submitting ? 'Setting Up…' : 'Finish Setup'}
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
