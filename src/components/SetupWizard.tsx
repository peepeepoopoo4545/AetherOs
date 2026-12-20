import {
  Activity,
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
  Sliders,
  Sparkles,
  Store,
  Terminal,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  completeInitialSetup,
  fetchGpuDriverStatus,
  fetchSetupEnvironment,
} from '../services/serverOsClient';
import { CURRENT_APP_VERSION } from '../data/changelog';
import { MATERIAL_ACCENTS } from '../theme/materialYou';
import { UI_STYLE_GROUPS, UI_STYLES } from '../theme/uiStyles';
import {
  GpuDriverStatus,
  MaterialAccentKey,
  SetupCompleteResponse,
  SetupEnvironmentInfo,
  UiStyleKey,
} from '../types/serverOs';
import {
  extractCloudflareTunnelToken,
  validateAppsBaseDir,
  validateHostname,
} from '../utils/systemHelpers';
import { formatBytes } from '../utils/telemetryFormat';
import { GpuDriverCard } from './GpuDriverCard';

interface SetupWizardProps {
  isOpen: boolean;
  isPreview?: boolean;
  accentKey: MaterialAccentKey;
  uiStyle: UiStyleKey;
  animationsEnabled: boolean;
  onChangeAccent: (key: MaterialAccentKey) => void;
  onChangeUiStyle: (key: UiStyleKey) => void;
  onChangeAnimationsEnabled: (enabled: boolean) => void;
  onCompleted: (result: SetupCompleteResponse) => Promise<void> | void;
  onClosePreview?: () => void;
}

const STEPS = [
  { id: 1, label: 'Welcome', icon: Sparkles },
  { id: 2, label: 'UI & Theme', icon: Palette },
  { id: 3, label: 'Account', icon: Lock },
  { id: 4, label: 'Storage & GPU', icon: HardDrive },
  { id: 5, label: 'Launch', icon: Cloud },
] as const;

type WizardStep = 1 | 2 | 3 | 4 | 5;

const INTRO_GUIDE_ITEMS = [
  {
    icon: Activity,
    title: 'Overview & Telemetry',
    description:
      'Monitor live CPU, RAM, storage, network speed, and GPU usage at a glance, then filter your apps by Running, Stopped, or GPU.',
  },
  {
    icon: Store,
    title: 'App Store & Docker Stacks',
    description:
      'Deploy self-hosted apps like Jellyfin, Immich, Nextcloud, and LocalAI in one click—or pull any custom image from Docker Hub.',
  },
  {
    icon: Cpu,
    title: 'GPU Driver & Passthrough',
    description:
      'AetherOS detects your graphics card, helps install Ubuntu drivers when needed, and toggles hardware acceleration per app.',
  },
  {
    icon: FolderOpen,
    title: 'Files, Drives & Shares',
    description:
      'Browse server folders, mount attached drives, upload configs, and expose LAN folders over Samba without touching the shell.',
  },
  {
    icon: Terminal,
    title: 'Terminal & Live Logs',
    description:
      'Inspect container logs, restart services, adjust ports or resource limits, and open an interactive host or container terminal.',
  },
  {
    icon: Sliders,
    title: 'Settings & Remote Access',
    description:
      'Switch UI layouts anytime, back up app data, manage UFW firewall rules, update AetherOS, or connect a Cloudflare Tunnel.',
  },
] as const;

export function SetupWizard({
  isOpen,
  isPreview = false,
  accentKey,
  uiStyle,
  animationsEnabled,
  onChangeAccent,
  onChangeUiStyle,
  onChangeAnimationsEnabled,
  onCompleted,
  onClosePreview,
}: SetupWizardProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [loadingEnv, setLoadingEnv] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [envInfo, setEnvInfo] = useState<SetupEnvironmentInfo | null>(null);
  const [gpuDrivers, setGpuDrivers] = useState<GpuDriverStatus | null>(null);

  // Step 3: Admin Account
  const [hostname, setHostname] = useState('aether-node-01');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);

  // Step 4: Storage & GPU
  const [appsBaseDir, setAppsBaseDir] = useState('/opt/server-os/apps');
  const [customPathMode, setCustomPathMode] = useState(false);
  const [defaultGpu, setDefaultGpu] = useState(true);

  // Step 5: Remote Access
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
        setDefaultGpu(Boolean(info.gpu?.available || info.gpuDrivers?.detected));
        if (info.gpuDrivers) {
          setGpuDrivers(info.gpuDrivers);
        }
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

  const handleRefreshDrivers = async () => {
    try {
      const fresh = await fetchGpuDriverStatus();
      setGpuDrivers(fresh);
    } catch {
      // Ignore refresh errors during initial preview/setup
    }
  };

  const handleNext = () => {
    setError(null);

    if (step === 3) {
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

    if (step === 4) {
      try {
        setAppsBaseDir(validateAppsBaseDir(appsBaseDir));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Invalid app data directory.');
        return;
      }
    }

    if (step < 5) {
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
      setStep(3);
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
        uiStyle,
        animationsEnabled,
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
    if (step < 5) {
      handleNext();
    } else {
      finishSetup(false);
    }
  };

  const activePalette = MATERIAL_ACCENTS[accentKey] || MATERIAL_ACCENTS.lavender;
  const activeUiStyle = UI_STYLES[uiStyle] || UI_STYLES['liquid-glass'];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-wizard-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-[#070a10] text-[var(--md-on-surface)]"
    >
      {/* Subtle Dynamic Ambient Surface Tint */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-40 left-1/2 h-[520px] w-[720px] -translate-x-1/2 rounded-full blur-[120px] transition-colors duration-500"
          style={{ backgroundColor: `${activePalette.primary}22` }}
        />
        <div
          className="absolute -bottom-32 right-0 h-[360px] w-[480px] rounded-full blur-[120px] transition-colors duration-500"
          style={{ backgroundColor: `${activePalette.tertiary}18` }}
        />
      </div>

      <div className="relative z-10 flex min-h-full flex-col items-center justify-center px-4 py-5">
        <div className="w-full max-w-4xl">
          {/* Top Brand & Preview Exit Bar */}
          <div className="mb-3.5 flex items-center justify-between gap-4 px-1">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
                <Server className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-display text-base font-semibold tracking-tight text-[#E4E2E6]">
                    AetherOS
                  </p>
                  <span className="rounded-md bg-[var(--md-primary-container)]/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--md-on-primary-container)]">
                    V{CURRENT_APP_VERSION}
                  </span>
                </div>
                <p className="text-[11px] text-[#9E9FA8]">
                  {isPreview ? 'Setup Wizard Preview' : 'Initial Server Configuration'}
                </p>
              </div>
            </div>

            {isPreview && onClosePreview && (
              <button
                type="button"
                onClick={onClosePreview}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.065] px-4 py-1.5 text-xs font-medium text-[#C4C6D0] transition hover:bg-white/[0.14] hover:text-[#E4E2E6]"
              >
                <X className="h-3.5 w-3.5" />
                Exit Preview
              </button>
            )}
          </div>

          {/* Main Elevated Wizard Surface Card */}
          <div className="overflow-hidden rounded-[28px] border border-white/[0.16] bg-[#121620]/95 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.85)] backdrop-blur-2xl">
            {/* Stepper Rail */}
            <div className="border-b border-white/[0.12] bg-[#0d111a]/80 px-4 py-3 sm:px-6">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {STEPS.map((item) => {
                  const Icon = item.icon;
                  const active = step === item.id;
                  const completed = step > item.id;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                        active
                          ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                          : completed
                            ? 'bg-[#213328] text-[#A6D5B0]'
                            : 'bg-white/[0.065] text-[#8E9099]'
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                          active
                            ? 'bg-[var(--md-primary)] text-[var(--md-on-primary)]'
                            : completed
                              ? 'bg-[#A6D5B0] text-[#0F381E]'
                              : 'bg-white/[0.11] text-[#9E9FA8]'
                        }`}
                      >
                        {completed ? <Check className="h-3 w-3" /> : item.id}
                      </span>
                      <Icon className="hidden h-3.5 w-3.5 shrink-0 md:block" />
                      <span className="truncate">{item.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <form onSubmit={handleFormSubmit} className="p-5 sm:p-6">
              {error && (
                <div
                  role="alert"
                  className="mb-6 rounded-2xl border border-[#FFB4AB]/30 bg-[#3A2326] px-4 py-3 text-xs text-[#FFDAD6]"
                >
                  {error}
                </div>
              )}

              {/* STEP 1 — ANIMATED WELCOME HERO & INTRO TO AETHEROS */}
              {step === 1 && (
                <div key={1} className="ui-step-in space-y-5">
                  <div className="relative overflow-hidden rounded-3xl border border-white/[0.12] bg-gradient-to-br from-white/[0.07] via-white/[0.03] to-transparent p-5 sm:p-6">
                    <div
                      aria-hidden="true"
                      className="ui-ambient-bloom pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full blur-[64px]"
                      style={{ backgroundColor: `${activePalette.primary}45` }}
                    />
                    <div className="relative space-y-2.5">
                      <span className="ui-wizard-welcome-item inline-flex items-center gap-1.5 rounded-full bg-[var(--md-secondary-container)] px-3 py-1 text-[11px] font-medium text-[var(--md-on-secondary-container)]">
                        <Sparkles className="h-3 w-3" />
                        Welcome · Step 1 of 5
                      </span>
                      <h1
                        id="setup-wizard-title"
                        className="ui-wizard-welcome-item font-display text-2xl font-semibold tracking-tight text-[#F4F5FA] sm:text-3xl"
                      >
                        Welcome to AetherOS V{CURRENT_APP_VERSION} — Your Personal Server Workspace
                      </h1>
                      <p className="ui-wizard-welcome-item max-w-2xl text-sm leading-relaxed text-[#B2B6C4]">
                        Manage self-hosted apps, storage drives, GPU passthrough, and switch seamlessly between classic dashboards and the new <strong className="text-white">Aether Desktop (OS Mode)</strong>—all in one click.
                      </p>
                    </div>
                  </div>

                  {/* Quick-start guide grid */}
                  <div className="ui-wizard-welcome-item">
                    <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
                      Everything Included in One Place
                    </p>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {INTRO_GUIDE_ITEMS.map((item) => {
                        const Icon = item.icon;
                        return (
                          <div
                            key={item.title}
                            className="rounded-2xl border border-white/[0.12] bg-white/[0.045] p-3.5 transition hover:border-white/[0.2] hover:bg-white/[0.075]"
                          >
                            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--md-primary-container)]/75 text-[var(--md-on-primary-container)]">
                              <Icon className="h-4 w-4" />
                            </div>
                            <p className="mt-2.5 text-sm font-semibold text-[#E4E2E6]">
                              {item.title}
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-[#9E9FA8]">
                              {item.description}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="ui-wizard-welcome-item flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.12] bg-white/[0.045] px-4 py-3 text-xs text-[#C4C6D0]">
                    <span>
                      Tip: Choose <strong className="text-[#E4E2E6]">Aether Desktop (OS Mode)</strong> in the next step for live wallpapers, widgets, floating windows, and <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">Ctrl+K</kbd> Spotlight.
                    </span>
                    {gpuDrivers?.detected && gpuDrivers.needsInstall && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-primary-container)] px-3 py-1 text-[11px] font-medium text-[var(--md-on-primary-container)]">
                        <Cpu className="h-3 w-3" />
                        Driver available for {gpuDrivers.model}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 2 — UI STYLE, ACCENT & ANIMATIONS */}
              {step === 2 && (
                <div key={2} className="ui-step-in space-y-6">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-secondary-container)] px-3 py-1 text-[11px] font-medium text-[var(--md-on-secondary-container)]">
                      <Palette className="h-3 w-3" />
                      Step 2 of 5
                    </span>
                    <h1
                      id="setup-wizard-title"
                      className="mt-3 font-display text-2xl font-semibold tracking-tight text-[#E4E2E6]"
                    >
                      Choose Your Workspace Style
                    </h1>
                    <p className="mt-1.5 text-sm text-[#9E9FA8]">
                      Pick a simple minimalist view, a balanced classic dashboard, or a dense feature-rich console. You can switch anytime in Settings.
                    </p>
                  </div>

                  {/* UI Style Groups */}
                  <div className="max-h-[310px] space-y-4 overflow-y-auto pr-1">
                    {UI_STYLE_GROUPS.map((group) => (
                      <div key={group.category} className="space-y-2">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#E4E2E6]">
                            {group.title}
                          </p>
                          <p className="text-[11px] text-[#9E9FA8]">{group.subtitle}</p>
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                          {group.styles.map((style) => {
                            const active = uiStyle === style.key;
                            return (
                              <button
                                key={style.key}
                                type="button"
                                onClick={() => onChangeUiStyle(style.key)}
                                className={`flex flex-col rounded-2xl border p-3 text-left transition ${
                                  active
                                    ? 'border-[var(--md-primary)] bg-[#262830]'
                                    : 'border-white/[0.12] bg-white/[0.05] hover:bg-[#22252f]'
                                }`}
                              >
                                <div
                                  className="relative mb-2.5 h-12 w-full overflow-hidden rounded-lg border"
                                  style={{
                                    background: style.preview.canvas,
                                    borderColor: style.preview.border,
                                  }}
                                >
                                  {style.preview.glow !== 'none' && (
                                    <div
                                      className="absolute inset-0"
                                      style={{ background: style.preview.glow }}
                                    />
                                  )}
                                  {style.preview.kind === 'desktop' ? (
                                    <div className="relative flex h-full flex-col justify-between p-1.5">
                                      <div
                                        className="h-1.5 w-full rounded-full"
                                        style={{ background: style.preview.bar }}
                                      />
                                      <div className="relative my-0.5 flex flex-1 items-center gap-1">
                                        <div
                                          className="h-6 w-1/3 rounded border"
                                          style={{
                                            background: style.preview.card,
                                            borderColor: style.preview.border,
                                          }}
                                        />
                                        <div
                                          className="h-7 flex-1 rounded border shadow-md"
                                          style={{
                                            background: 'rgba(18, 24, 38, 0.85)',
                                            borderColor: style.preview.border,
                                          }}
                                        />
                                      </div>
                                      <div className="mx-auto flex h-1.5 w-1/2 items-center justify-center gap-0.5 rounded-full bg-white/20">
                                        <span className="h-1 w-1 rounded-full bg-white/80" />
                                        <span className="h-1 w-1 rounded-full bg-white/60" />
                                        <span className="h-1 w-1 rounded-full bg-white/80" />
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="relative flex h-full flex-col justify-between p-1.5">
                                      <div
                                        className="h-2 w-2/3 rounded-sm"
                                        style={{ background: style.preview.bar }}
                                      />
                                      <div className="grid grid-cols-3 gap-1">
                                        <div
                                          className="h-4 rounded-sm border"
                                          style={{
                                            background: style.preview.card,
                                            borderColor: style.preview.border,
                                            borderRadius: style.preview.radius,
                                          }}
                                        />
                                        <div
                                          className="h-4 rounded-sm border"
                                          style={{
                                            background: style.preview.card,
                                            borderColor: style.preview.border,
                                            borderRadius: style.preview.radius,
                                          }}
                                        />
                                        <div
                                          className="h-4 rounded-sm border"
                                          style={{
                                            background: style.preview.card,
                                            borderColor: style.preview.border,
                                            borderRadius: style.preview.radius,
                                          }}
                                        />
                                      </div>
                                    </div>
                                  )}
                                  {active && (
                                    <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--md-primary)] text-[var(--md-on-primary)]">
                                      <Check className="h-2.5 w-2.5" />
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-semibold text-[#E4E2E6]">
                                    {style.label}
                                  </p>
                                  <span className="text-[10px] text-[#9E9FA8]">
                                    {style.tierLabel}
                                  </span>
                                </div>
                                <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#9E9FA8]">
                                  {style.description}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Accent Color & Animations row */}
                  <div className="grid grid-cols-1 gap-4 border-t border-white/[0.12] pt-5 lg:grid-cols-3">
                    <div className="lg:col-span-2">
                      <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
                        Accent Color
                      </p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {Object.values(MATERIAL_ACCENTS).map((palette) => {
                          const active = accentKey === palette.key;
                          return (
                            <button
                              key={palette.key}
                              type="button"
                              onClick={() => onChangeAccent(palette.key)}
                              className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition ${
                                active
                                  ? 'border-[var(--md-primary)] bg-[#262830]'
                                  : 'border-white/[0.12] bg-white/[0.05] hover:bg-[#22252f]'
                              }`}
                            >
                              <span
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-white/15"
                                style={{ backgroundColor: palette.swatch }}
                              >
                                {active && (
                                  <Check
                                    className="h-3.5 w-3.5"
                                    style={{ color: palette.onPrimary }}
                                  />
                                )}
                              </span>
                              <span className="truncate text-xs font-medium text-[#E4E2E6]">
                                {palette.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-col justify-end">
                      <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.12] bg-white/[0.05] px-4 py-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#E4E2E6]">
                            UI &amp; Click Animations
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#9E9FA8]">
                            {animationsEnabled ? 'Smooth motion & ripples' : 'Instant static UI'}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={animationsEnabled}
                          aria-label="Toggle UI and Click Animations"
                          onClick={() => onChangeAnimationsEnabled(!animationsEnabled)}
                          className={`relative h-7 w-12 shrink-0 rounded-full border transition ${
                            animationsEnabled
                              ? 'border-[var(--md-primary)] bg-[var(--md-primary)]'
                              : 'border-[#5C5E67] bg-white/[0.11]'
                          }`}
                        >
                          <span
                            className={`block h-5 w-5 rounded-full transition-transform ${
                              animationsEnabled
                                ? 'translate-x-6 bg-[var(--md-on-primary)]'
                                : 'translate-x-1 bg-[#9E9FA8]'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3 — ADMIN ACCOUNT */}
              {step === 3 && (
                <div key={3} className="ui-step-in space-y-6">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-secondary-container)] px-3 py-1 text-[11px] font-medium text-[var(--md-on-secondary-container)]">
                      <Lock className="h-3 w-3" />
                      Step 3 of 5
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
                        className="w-full rounded-2xl border border-white/[0.14] bg-white/[0.11] px-4 py-3 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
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
                            className="w-full rounded-2xl border border-white/[0.14] bg-white/[0.11] px-4 py-3 pr-11 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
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
                          className="w-full rounded-2xl border border-white/[0.14] bg-white/[0.11] px-4 py-3 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3 pt-1">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${
                          passwordLongEnough
                            ? 'bg-[#213328] text-[#A6D5B0]'
                            : 'bg-white/[0.11] text-[#9E9FA8]'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        At least 8 characters
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${
                          passwordsMatch
                            ? 'bg-[#213328] text-[#A6D5B0]'
                            : 'bg-white/[0.11] text-[#9E9FA8]'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Passwords match
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 4 — STORAGE & GPU (WITH DRIVER SETUP) */}
              {step === 4 && (
                <div key={4} className="ui-step-in space-y-6">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-secondary-container)] px-3 py-1 text-[11px] font-medium text-[var(--md-on-secondary-container)]">
                      <Cpu className="h-3 w-3" />
                      Step 4 of 5
                    </span>
                    <h1
                      id="setup-wizard-title"
                      className="mt-3 font-display text-2xl font-semibold tracking-tight text-[#E4E2E6]"
                    >
                      Storage &amp; GPU Setup
                    </h1>
                    <p className="mt-1.5 text-sm text-[#9E9FA8]">
                      Review detected hardware, install missing Ubuntu GPU drivers if needed, and choose where AetherOS stores Docker app data.
                    </p>
                  </div>

                  {/* Detected Hardware Summary */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl border border-white/[0.14] bg-white/[0.065] p-4">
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
                    <div className="rounded-2xl border border-white/[0.14] bg-white/[0.065] p-4">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-[#9E9FA8]">
                        Memory
                      </p>
                      <p className="mt-1.5 text-sm font-semibold text-[#E4E2E6]">
                        {loadingEnv ? 'Detecting…' : `${envInfo?.memory.totalGb ?? 0} GB RAM`}
                      </p>
                      <p className="mt-0.5 text-xs text-[#9E9FA8]">Available for containers</p>
                    </div>
                    <div className="rounded-2xl border border-white/[0.14] bg-white/[0.065] p-4">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-[#9E9FA8]">
                        GPU Hardware
                      </p>
                      <p className="mt-1.5 text-sm font-semibold text-[#E4E2E6]">
                        {loadingEnv
                          ? 'Detecting…'
                          : gpuDrivers?.detected
                            ? gpuDrivers.model
                            : envInfo?.gpu.available
                              ? envInfo.gpu.model
                              : 'No GPU Detected'}
                      </p>
                      <p className="mt-0.5 text-xs text-[#9E9FA8]">
                        {envInfo?.gpu.available
                          ? envInfo.gpu.vramTotalMb > 0
                            ? `${Math.round(envInfo.gpu.vramTotalMb / 1024)} GB VRAM · ${envInfo.gpu.vendor.toUpperCase()}`
                            : envInfo.gpu.driverVersion
                          : gpuDrivers?.detected
                            ? gpuDrivers.driverInstalled
                              ? 'Driver active'
                              : 'Driver setup available'
                            : 'CPU-only mode'}
                      </p>
                    </div>
                  </div>

                  {/* Interactive GPU Driver Detection & Guided Install Card */}
                  <GpuDriverCard
                    status={gpuDrivers}
                    loading={loadingEnv}
                    setupMode
                    onStatusUpdated={setGpuDrivers}
                    onRefresh={handleRefreshDrivers}
                  />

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
                                  : 'border-white/[0.14] bg-white/[0.065] hover:bg-[#24262D]'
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
                          className="w-full rounded-2xl border border-white/[0.14] bg-white/[0.11] px-4 py-3 font-mono text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                        />
                        <p className="mt-1.5 text-[11px] text-[#9E9FA8]">
                          Saved to <span className="font-mono">APPS_BASE_DIR</span> in <span className="font-mono">/opt/server-os/.env</span>. System folders like <span className="font-mono">/etc</span> or <span className="font-mono">/var</span> are blocked.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Default GPU Acceleration Toggle */}
                  <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.14] bg-white/[0.065] p-4">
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
                          : 'border-[#5C5E67] bg-white/[0.11]'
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

              {/* STEP 5 — REMOTE ACCESS & LAUNCH */}
              {step === 5 && (
                <div key={5} className="ui-step-in space-y-6">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-secondary-container)] px-3 py-1 text-[11px] font-medium text-[var(--md-on-secondary-container)]">
                      <Rocket className="h-3 w-3" />
                      Step 5 of 5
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

                  <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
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
                      className="w-full rounded-2xl border border-white/[0.14] bg-white/[0.11] px-4 py-3 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                    />
                    <p className="mt-2 text-[11px] text-[#9E9FA8]">
                      Paste either the connector token or the full <span className="font-mono">cloudflared</span> / <span className="font-mono">docker run</span> snippet. You can also configure or skip this later in System Settings.
                    </p>
                  </div>

                  {/* Configuration Review */}
                  <div className="rounded-3xl border border-white/[0.14] bg-white/[0.045] p-5">
                    <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
                      Ready to Apply
                    </p>
                    <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.065] px-3.5 py-2.5">
                        <span className="text-[#9E9FA8]">Workspace UI</span>
                        <span className="font-medium text-[#E4E2E6]">{activeUiStyle.label}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.065] px-3.5 py-2.5">
                        <span className="text-[#9E9FA8]">Accent &amp; Motion</span>
                        <span className="font-medium text-[#E4E2E6]">
                          {activePalette.label} · {animationsEnabled ? 'Animated' : 'Static'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.065] px-3.5 py-2.5">
                        <span className="text-[#9E9FA8]">Hostname</span>
                        <span className="font-mono font-medium text-[#E4E2E6]">{hostname}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.065] px-3.5 py-2.5">
                        <span className="text-[#9E9FA8]">App Data</span>
                        <span className="truncate font-mono font-medium text-[#E4E2E6]">
                          {appsBaseDir}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.065] px-3.5 py-2.5">
                        <span className="text-[#9E9FA8]">GPU Default</span>
                        <span className="font-medium text-[#E4E2E6]">
                          {defaultGpu ? 'Enabled' : 'Disabled'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.065] px-3.5 py-2.5">
                        <span className="text-[#9E9FA8]">GPU Drivers</span>
                        <span className="font-medium text-[#E4E2E6]">
                          {gpuDrivers?.detected
                            ? gpuDrivers.needsInstall
                              ? 'Setup available in Settings'
                              : gpuDrivers.requiresReboot
                                ? 'Installed (reboot soon)'
                                : 'Ready'
                            : 'CPU-only'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Footer Navigation Actions */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.14] pt-4">
                <div>
                  {step > 1 && (
                    <button
                      type="button"
                      onClick={handleBack}
                      disabled={submitting}
                      className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] px-5 py-2.5 text-xs font-medium text-[#C4C6D0] transition hover:bg-white/[0.14] disabled:opacity-40"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Back
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {step === 5 && (
                    <button
                      type="button"
                      onClick={() => finishSetup(true)}
                      disabled={submitting}
                      className="rounded-full border border-white/[0.14] px-5 py-2.5 text-xs font-medium text-[#C4C6D0] transition hover:bg-white/[0.14] disabled:opacity-40"
                    >
                      Skip Tunnel &amp; Finish
                    </button>
                  )}

                  {step < 5 ? (
                    <button
                      type="submit"
                      className="inline-flex items-center gap-2 rounded-full bg-[var(--md-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--md-on-primary)] transition hover:opacity-90"
                    >
                      {step === 1 ? 'Get Started' : 'Continue'}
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
    </div>
  );
}
