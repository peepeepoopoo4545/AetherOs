import {
  Archive,
  Bell,
  CheckCircle2,
  Cloud,
  Cpu,
  Download,
  GitBranch,
  Globe,
  HardDrive,
  KeyRound,
  Lock,
  Palette,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { CURRENT_APP_VERSION } from '../data/changelog';
import {
  changeAdminPassword,
  connectCloudflareTunnel,
  createAppBackup,
  deleteAppBackup,
  disconnectCloudflareTunnel,
  downloadAppBackup,
  fetchBackups,
  fetchGpuDriverStatus,
  fetchNetworkAndFirewall,
  fetchSystemSettings,
  fetchTunnelStatus,
  IS_MOCK_MODE,
  mutateUfwRule,
  pruneDockerSystem,
  restoreAppBackup,
  saveBackupDir,
  saveGeneralSettings,
  saveGpuDefaults,
  saveSecuritySettings,
  saveUpdateSettings,
  triggerSystemAction,
} from '../services/serverOsClient';
import { MATERIAL_ACCENTS } from '../theme/materialYou';
import { UI_STYLE_GROUPS } from '../theme/uiStyles';
import {
  BackupEntry,
  CloudflareTunnelStatus,
  GpuDriverStatus,
  InstalledApp,
  MaterialAccentKey,
  NetworkFirewallData,
  SystemSettingsData,
  SystemStats,
  SystemVersionInfo,
  UiStyleKey,
} from '../types/serverOs';
import { formatBytes } from '../utils/telemetryFormat';
import { ConfirmActionModal } from './ConfirmActionModal';
import { GpuDriverCard } from './GpuDriverCard';
import { MobileAlertsCard } from './MobileAlertsCard';
import { MobileDevicesCard } from './MobileDevicesCard';

export type SettingsTabKey =
  | 'general'
  | 'security'
  | 'notifications'
  | 'network'
  | 'tunnel'
  | 'gpu'
  | 'backups'
  | 'updates';

interface SystemSettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTabKey;
  stats: SystemStats;
  apps: InstalledApp[];
  accentKey: MaterialAccentKey;
  uiStyle: UiStyleKey;
  animationsEnabled: boolean;
  versionInfo: SystemVersionInfo | null;
  onChangeAccent: (key: MaterialAccentKey) => void;
  onChangeUiStyle: (key: UiStyleKey) => void;
  onChangeAnimationsEnabled: (enabled: boolean) => void;
  onClose: () => void;
  onSettingsUpdated: (settings: SystemSettingsData) => void;
  onCheckUpdates: (repoOverride?: string) => Promise<void>;
  onStartSystemUpdate: () => void;
  onRequestPowerAction: (action: 'reboot' | 'shutdown') => void;
  onAppsNeedRefresh: () => Promise<void>;
  onLockSession: () => void;
  onPreviewSetupWizard?: () => void;
  appVersion?: string;
  onOpenWhatsNew?: () => void;
}

const NAV_TABS: { key: SettingsTabKey; label: string; icon: typeof Sliders }[] = [
  { key: 'general', label: 'General & Appearance', icon: Palette },
  { key: 'security', label: 'Security & Pairing', icon: Shield },
  { key: 'notifications', label: 'Mobile Alerts', icon: Bell },
  { key: 'network', label: 'Network & Firewall', icon: Globe },
  { key: 'tunnel', label: 'Cloudflare Tunnel', icon: Cloud },
  { key: 'gpu', label: 'Hardware & GPU', icon: Cpu },
  { key: 'backups', label: 'Backups & Restore', icon: Archive },
  { key: 'updates', label: 'Updates & Power', icon: RefreshCw },
];

export function SystemSettingsModal({
  isOpen,
  initialTab = 'general',
  stats,
  apps,
  accentKey,
  uiStyle,
  animationsEnabled,
  versionInfo,
  onChangeAccent,
  onChangeUiStyle,
  onChangeAnimationsEnabled,
  onClose,
  onSettingsUpdated,
  onCheckUpdates,
  onStartSystemUpdate,
  onRequestPowerAction,
  onAppsNeedRefresh,
  onLockSession,
  onPreviewSetupWizard,
  appVersion,
  onOpenWhatsNew,
}: SystemSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabKey>(initialTab);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Settings data
  const [settings, setSettings] = useState<SystemSettingsData | null>(null);
  const [hostnameInput, setHostnameInput] = useState(stats.hostname);
  const [timezoneInput, setTimezoneInput] = useState('UTC');
  const [portInput, setPortInput] = useState(8080);
  const [requiresRestartHint, setRequiresRestartHint] = useState(false);

  // Security
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [autoLockMinutes, setAutoLockMinutes] = useState(0);

  // Network & Firewall
  const [netData, setNetData] = useState<NetworkFirewallData | null>(null);
  const [customUfwPort, setCustomUfwPort] = useState('');

  // Cloudflare Tunnel
  const [tunnel, setTunnel] = useState<CloudflareTunnelStatus | null>(null);
  const [cfToken, setCfToken] = useState('');

  // Hardware & GPU
  const [defaultGpuForNewApps, setDefaultGpuForNewApps] = useState(true);
  const [pruneResult, setPruneResult] = useState<string | null>(null);
  const [gpuDriverStatus, setGpuDriverStatus] = useState<GpuDriverStatus | null>(null);
  const [gpuDriverLoading, setGpuDriverLoading] = useState(false);

  // Backups
  const [backupDir, setBackupDir] = useState('/opt/server-os/backups');
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [selectedBackupSlug, setSelectedBackupSlug] = useState(apps[0]?.slug || 'jellyfin');

  // Updates
  const [githubRepo, setGithubRepo] = useState('');
  const [githubBranch, setGithubBranch] = useState('main');

  // Destructive action confirmations
  const [confirmPruneOpen, setConfirmPruneOpen] = useState(false);
  const [restoreTargetFilename, setRestoreTargetFilename] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (apps.length === 0) return;
    if (!apps.some((a) => a.slug === selectedBackupSlug)) {
      setSelectedBackupSlug(apps[0].slug);
    }
  }, [apps, selectedBackupSlug]);

  const loadAllForTab = useCallback(async () => {
    setLoading(true);
    try {
      const s = await fetchSystemSettings();
      setSettings(s);
      setHostnameInput(s.general.hostname);
      setTimezoneInput(s.general.timezone);
      setPortInput(s.general.port);
      setAutoLockMinutes(s.security.autoLockMinutes);
      setDefaultGpuForNewApps(s.gpuDefaults.defaultGpuForNewApps);
      setBackupDir(s.backups.backupDir);
      setGithubRepo(s.updates.githubRepo);
      setGithubBranch(s.updates.githubBranch || 'main');
      onSettingsUpdated(s);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load system settings.',
      });
    } finally {
      setLoading(false);
    }
  }, [onSettingsUpdated]);

  useEffect(() => {
    if (!isOpen) return;
    setBanner(null);
    loadAllForTab();
  }, [isOpen, loadAllForTab]);

  useEffect(() => {
    if (!isOpen) return;
    if (activeTab === 'network') {
      fetchNetworkAndFirewall()
        .then(setNetData)
        .catch((err) => {
          setBanner({
            type: 'err',
            text: err instanceof Error ? err.message : 'Failed to load network settings.',
          });
        });
    } else if (activeTab === 'tunnel') {
      fetchTunnelStatus()
        .then(setTunnel)
        .catch((err) => {
          setBanner({
            type: 'err',
            text: err instanceof Error ? err.message : 'Failed to load Cloudflare Tunnel status.',
          });
        });
    } else if (activeTab === 'gpu') {
      setGpuDriverLoading(true);
      fetchGpuDriverStatus()
        .then(setGpuDriverStatus)
        .catch((err) => {
          setBanner({
            type: 'err',
            text: err instanceof Error ? err.message : 'Failed to inspect GPU drivers.',
          });
        })
        .finally(() => setGpuDriverLoading(false));
    } else if (activeTab === 'backups') {
      fetchBackups()
        .then((res) => {
          setBackupDir(res.backupDir);
          setBackups(res.backups);
        })
        .catch((err) => {
          setBanner({
            type: 'err',
            text: err instanceof Error ? err.message : 'Failed to load backups.',
          });
        });
    }
  }, [isOpen, activeTab]);

  if (!isOpen) return null;

  const notifyOk = (text: string) => setBanner({ type: 'ok', text });
  const notifyErr = (err: unknown) =>
    setBanner({
      type: 'err',
      text: err instanceof Error ? err.message : 'Operation failed.',
    });

  const handleSaveGeneral = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await saveGeneralSettings({
        hostname: hostnameInput,
        timezone: timezoneInput,
        port: Number(portInput),
        accentKey,
        uiStyle,
        animationsEnabled,
      });
      setRequiresRestartHint(res.requiresRestart);
      if (settings) {
        const next: SystemSettingsData = {
          ...settings,
          general: {
            ...settings.general,
            hostname: hostnameInput.trim() || settings.general.hostname,
            timezone: timezoneInput.trim() || settings.general.timezone,
            port: Number(portInput) || settings.general.port,
            accentKey,
            uiStyle,
            animationsEnabled,
          },
        };
        setSettings(next);
        onSettingsUpdated(next);
      }
      notifyOk(
        res.requiresRestart
          ? `Saved! Web UI port updated to ${res.port} — restart AetherOS service to bind the new port.`
          : 'General & appearance settings saved.',
      );
    } catch (err) {
      notifyErr(err);
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPw !== confirmPw) {
      notifyErr(new Error('New password and confirmation do not match.'));
      return;
    }
    setLoading(true);
    try {
      const msg = await changeAdminPassword(currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      notifyOk(msg);
    } catch (err) {
      notifyErr(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAutoLock = async (mins: number) => {
    setAutoLockMinutes(mins);
    try {
      await saveSecuritySettings(mins);
      if (settings) {
        const next: SystemSettingsData = {
          ...settings,
          security: {
            ...settings.security,
            autoLockMinutes: mins,
          },
        };
        setSettings(next);
        onSettingsUpdated(next);
      }
      notifyOk(mins === 0 ? 'Auto-lock disabled.' : `Auto-lock timer set to ${mins} minutes.`);
    } catch (err) {
      notifyErr(err);
    }
  };

  const handleUfwAction = async (params: {
    action: 'enable' | 'disable' | 'allow' | 'delete';
    portSpec?: string;
    ruleNum?: number;
  }) => {
    setLoading(true);
    try {
      const nextUfw = await mutateUfwRule(params);
      setNetData((prev) => (prev ? { ...prev, ufw: nextUfw } : prev));
      setCustomUfwPort('');
      notifyOk(`Firewall updated (${params.action}).`);
    } catch (err) {
      notifyErr(err);
    } finally {
      setLoading(false);
    }
  };

  const handleConnectTunnel = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const status = await connectCloudflareTunnel(cfToken);
      setTunnel(status);
      setCfToken('');
      notifyOk('Cloudflare Tunnel container started and connected.');
    } catch (err) {
      notifyErr(err);
      fetchTunnelStatus().then(setTunnel).catch(() => {});
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshTunnel = async () => {
    setLoading(true);
    try {
      const status = await fetchTunnelStatus();
      setTunnel(status);
    } catch (err) {
      notifyErr(err);
    } finally {
      setLoading(false);
    }
  };

  const handleDisconnectTunnel = async () => {
    setLoading(true);
    try {
      const status = await disconnectCloudflareTunnel();
      setTunnel(status);
      notifyOk('Cloudflare Tunnel disconnected and container removed.');
    } catch (err) {
      notifyErr(err);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleDefaultGpu = async (enabled: boolean) => {
    setDefaultGpuForNewApps(enabled);
    try {
      await saveGpuDefaults(enabled);
      if (settings) {
        const next: SystemSettingsData = {
          ...settings,
          gpuDefaults: {
            ...settings.gpuDefaults,
            defaultGpuForNewApps: enabled,
          },
        };
        setSettings(next);
        onSettingsUpdated(next);
      }
      notifyOk(`Default GPU acceleration for new installs set to ${enabled ? 'ON' : 'OFF'}.`);
    } catch (err) {
      notifyErr(err);
    }
  };

  const handlePruneDocker = async () => {
    setLoading(true);
    try {
      const res = await pruneDockerSystem();
      setPruneResult(`Reclaimed: ${res.reclaimed}`);
      notifyOk(`Docker system prune completed (${res.reclaimed}).`);
    } catch (err) {
      notifyErr(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveBackupDir = async () => {
    setLoading(true);
    try {
      const saved = await saveBackupDir(backupDir);
      setBackupDir(saved);
      const list = await fetchBackups();
      setBackups(list.backups);
      notifyOk(`Backup directory set to ${saved}`);
    } catch (err) {
      notifyErr(err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateBackup = async () => {
    if (!selectedBackupSlug) return;
    setLoading(true);
    try {
      const entry = await createAppBackup(selectedBackupSlug);
      setBackups((prev) => [entry, ...prev]);
      notifyOk(`Created backup archive: ${entry.filename}`);
    } catch (err) {
      notifyErr(err);
    } finally {
      setLoading(false);
    }
  };

  const handleRestoreBackup = async (filename: string) => {
    setLoading(true);
    try {
      const slug = await restoreAppBackup(filename);
      await onAppsNeedRefresh();
      notifyOk(`Restored ${slug} from ${filename}`);
    } catch (err) {
      notifyErr(err);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteBackup = async (filename: string) => {
    setLoading(true);
    try {
      await deleteAppBackup(filename);
      setBackups((prev) => prev.filter((b) => b.filename !== filename));
      notifyOk(`Deleted backup archive ${filename}`);
    } catch (err) {
      notifyErr(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveRepoAndCheck = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const saved = await saveUpdateSettings(githubRepo, githubBranch);
      await onCheckUpdates(saved.githubRepo);
      notifyOk('Saved GitHub repository and checked latest release commit.');
    } catch (err) {
      notifyErr(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#05080f]/52 p-0 backdrop-blur-md sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="System Settings"
    >
      <div className="flex h-[100dvh] w-full max-w-5xl flex-col overflow-hidden rounded-none pb-[env(safe-area-inset-bottom)] liquid-glass-sheet sm:h-[90vh] sm:rounded-3xl sm:pb-0">
        {/* Top Header */}
        <div className="flex items-center justify-between border-b border-white/[0.14] bg-white/[0.065] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
              <Sliders className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[#E4E2E6]">System Settings</h2>
              <p className="text-xs text-[#9E9FA8]">
                {stats.hostname} · {stats.osName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close System Settings"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.11] text-[#C4C6D0] hover:bg-white/[0.19] hover:text-[#E4E2E6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body Split */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Sidebar Navigation */}
          <nav
            aria-label="Settings Categories"
            className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-white/[0.14] bg-white/[0.045] p-3 md:w-64 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r"
          >
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-full px-4 py-2.5 text-left text-xs font-medium transition md:rounded-2xl ${
                    active
                      ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                      : 'text-[#C4C6D0] hover:bg-white/[0.14]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">{tab.label}</span>
                  {tab.key === 'updates' && versionInfo?.updateAvailable && (
                    <span className="ml-auto h-2 w-2 rounded-full bg-[var(--md-primary)]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Content Panel */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6">
            {banner && (
              <div
                role="status"
                className={`mb-5 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
                  banner.type === 'ok'
                    ? 'border-[#A6D5B0]/30 bg-[#1B3324] text-[#C2F1CB]'
                    : 'border-[#FFB4AB]/30 bg-[#3A2326] text-[#FFDAD6]'
                }`}
              >
                <span>{banner.text}</span>
                <button
                  type="button"
                  onClick={() => setBanner(null)}
                  className="text-current opacity-75 hover:opacity-100"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div key={activeTab} className="ui-tab-panel-in">
            {/* TAB 1: GENERAL & APPEARANCE */}
            {activeTab === 'general' && (
              <form onSubmit={handleSaveGeneral} className="space-y-6">
                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                    Server Identity & Web UI Port
                  </h3>
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                        Hostname
                      </label>
                      <input
                        type="text"
                        required
                        value={hostnameInput}
                        onChange={(e) => setHostnameInput(e.target.value)}
                        className="w-full rounded-xl border border-white/[0.14] bg-white/[0.11] px-3.5 py-2.5 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                        Timezone
                      </label>
                      <select
                        value={timezoneInput}
                        onChange={(e) => setTimezoneInput(e.target.value)}
                        className="w-full rounded-xl border border-white/[0.14] bg-white/[0.11] px-3.5 py-2.5 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                      >
                        {(settings?.general.timezones || [timezoneInput]).map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                        AetherOS Port (.env)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        required
                        value={portInput}
                        onChange={(e) => setPortInput(Number(e.target.value))}
                        className="w-full rounded-xl border border-white/[0.14] bg-white/[0.11] px-3.5 py-2.5 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                      />
                    </div>
                  </div>
                  {requiresRestartHint && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--md-primary)]/30 bg-white/[0.11] px-4 py-3 text-xs text-[#E4E2E6]">
                      <span>Service restart required for the updated Web UI port to take effect.</span>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await triggerSystemAction('restart-service');
                          notifyOk(res.message);
                          setRequiresRestartHint(false);
                        }}
                        className="rounded-full bg-[var(--md-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--md-on-primary)]"
                      >
                        Restart AetherOS Service
                      </button>
                    </div>
                  )}
                </div>

                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                    UI Style & Workspace Layout
                  </h3>
                  <p className="mt-1 text-xs text-[#9E9FA8]">
                    Choose anything from quiet, minimal index views to full-featured monitoring consoles with sidebars, rings, sorting, and inline container controls.
                  </p>

                  <div className="mt-5 space-y-6">
                    {UI_STYLE_GROUPS.map((group) => (
                      <div key={group.category} className="space-y-2.5">
                        <div className="border-b border-white/[0.08] pb-1.5">
                          <h4 className="text-xs font-semibold text-[#F2F4FA]">{group.title}</h4>
                          <p className="text-[11px] text-[#9E9FA8]">{group.subtitle}</p>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {group.styles.map((style) => {
                            const active = uiStyle === style.key;
                            const kind = style.preview.kind;
                            return (
                              <button
                                key={style.key}
                                type="button"
                                onClick={() => onChangeUiStyle(style.key)}
                                data-testid={`ui-style-option-${style.key}`}
                                aria-pressed={active}
                                className={`group flex flex-col gap-3 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                                  active
                                    ? 'border-[var(--md-primary)] bg-white/[0.12]'
                                    : 'border-white/[0.14] bg-white/[0.045] hover:border-white/[0.24] hover:bg-white/[0.08]'
                                }`}
                              >
                                {/* Mini Layout Wireframe Preview */}
                                <div
                                  className="relative h-20 w-full overflow-hidden rounded-xl border border-white/10 p-2"
                                  style={{ background: style.preview.canvas }}
                                  aria-hidden="true"
                                >
                                  {style.preview.glow !== 'none' && (
                                    <div
                                      className="pointer-events-none absolute inset-0"
                                      style={{ background: style.preview.glow }}
                                    />
                                  )}

                                  {kind === 'minimal-list' ? (
                                    <div className="relative flex h-full flex-col justify-center gap-1.5 px-1">
                                      {[0, 1, 2, 3].map((row) => (
                                        <div
                                          key={row}
                                          className="flex items-center justify-between border-b border-white/12 pb-1"
                                        >
                                          <div className="h-1.5 w-16 rounded-sm bg-white/45" />
                                          <div className="h-1.5 w-8 rounded-sm bg-white/20" />
                                        </div>
                                      ))}
                                    </div>
                                  ) : kind === 'minimal-grid' ? (
                                    <div className="relative flex h-full flex-col gap-1.5">
                                      <div
                                        className="h-2.5 w-full"
                                        style={{
                                          background: style.preview.bar,
                                          border: `1px solid ${style.preview.border}`,
                                          borderRadius: style.preview.radius,
                                        }}
                                      />
                                      <div className="grid flex-1 grid-cols-3 gap-1.5">
                                        {[0, 1, 2].map((cell) => (
                                          <div
                                            key={cell}
                                            style={{
                                              background: style.preview.card,
                                              border: `1px solid ${style.preview.border}`,
                                              borderRadius: style.preview.radius,
                                            }}
                                          />
                                        ))}
                                      </div>
                                    </div>
                                  ) : kind === 'bento' ? (
                                    <div className="relative flex h-full flex-col gap-1.5">
                                      <div className="grid flex-1 grid-cols-3 gap-1.5">
                                        <div
                                          className="flex items-end gap-0.5 p-1.5"
                                          style={{
                                            background: style.preview.card,
                                            border: `1px solid ${style.preview.border}`,
                                            borderRadius: style.preview.radius,
                                          }}
                                        >
                                          <span className="h-2 flex-1 rounded-sm bg-white/30" />
                                          <span className="h-4 flex-1 rounded-sm bg-white/45" />
                                          <span className="h-3 flex-1 rounded-sm bg-white/35" />
                                          <span className="h-5 flex-1 rounded-sm bg-white/55" />
                                        </div>
                                        <div
                                          className="flex items-center justify-around p-1"
                                          style={{
                                            background: style.preview.card,
                                            border: `1px solid ${style.preview.border}`,
                                            borderRadius: style.preview.radius,
                                          }}
                                        >
                                          <span className="h-4 w-4 rounded-full border-2 border-white/45" />
                                          <span className="h-4 w-4 rounded-full border-2 border-white/30" />
                                        </div>
                                        <div
                                          className="grid grid-cols-2 gap-1 p-1.5"
                                          style={{
                                            background: style.preview.card,
                                            border: `1px solid ${style.preview.border}`,
                                            borderRadius: style.preview.radius,
                                          }}
                                        >
                                          <span className="rounded-sm bg-white/20" />
                                          <span className="rounded-sm bg-white/20" />
                                          <span className="rounded-sm bg-white/20" />
                                          <span className="rounded-sm bg-white/20" />
                                        </div>
                                      </div>
                                      <div className="grid h-4 grid-cols-4 gap-1.5">
                                        {[0, 1, 2, 3].map((cell) => (
                                          <div
                                            key={cell}
                                            style={{
                                              background: style.preview.card,
                                              border: `1px solid ${style.preview.border}`,
                                              borderRadius: '4px',
                                            }}
                                          />
                                        ))}
                                      </div>
                                    </div>
                                  ) : kind === 'command' ? (
                                    <div className="relative flex h-full gap-1.5">
                                      <div
                                        className="flex w-10 flex-col gap-1 p-1"
                                        style={{
                                          background: style.preview.bar,
                                          border: `1px solid ${style.preview.border}`,
                                          borderRadius: style.preview.radius,
                                        }}
                                      >
                                        <span className="h-1.5 w-full rounded-sm bg-white/45" />
                                        <span className="h-1.5 w-3/4 rounded-sm bg-white/25" />
                                        <span className="h-1.5 w-full rounded-sm bg-white/25" />
                                        <span className="h-1.5 w-2/3 rounded-sm bg-white/20" />
                                      </div>
                                      <div className="flex flex-1 flex-col gap-1.5">
                                        <div className="grid h-4 grid-cols-4 gap-1">
                                          {[0, 1, 2, 3].map((c) => (
                                            <span
                                              key={c}
                                              style={{
                                                background: style.preview.card,
                                                border: `1px solid ${style.preview.border}`,
                                                borderRadius: '3px',
                                              }}
                                            />
                                          ))}
                                        </div>
                                        <div className="grid flex-1 grid-cols-2 gap-1">
                                          <span
                                            style={{
                                              background: style.preview.card,
                                              border: `1px solid ${style.preview.border}`,
                                              borderRadius: style.preview.radius,
                                            }}
                                          />
                                          <span
                                            style={{
                                              background: style.preview.card,
                                              border: `1px solid ${style.preview.border}`,
                                              borderRadius: style.preview.radius,
                                            }}
                                          />
                                        </div>
                                      </div>
                                    </div>
                                  ) : kind === 'matrix' ? (
                                    <div className="relative flex h-full gap-1.5">
                                      <div className="flex flex-1 flex-col gap-1">
                                        <div className="grid h-3 grid-cols-4 gap-1">
                                          {[0, 1, 2, 3].map((c) => (
                                            <span
                                              key={c}
                                              style={{
                                                background: style.preview.card,
                                                border: `1px solid ${style.preview.border}`,
                                                borderRadius: '2px',
                                              }}
                                            />
                                          ))}
                                        </div>
                                        <div
                                          className="flex flex-1 flex-col justify-between p-1.5"
                                          style={{
                                            background: style.preview.card,
                                            border: `1px solid ${style.preview.border}`,
                                            borderRadius: '2px',
                                          }}
                                        >
                                          {[0, 1, 2].map((r) => (
                                            <div key={r} className="grid grid-cols-4 gap-1">
                                              <span className="h-1.5 bg-white/40" />
                                              <span className="h-1.5 bg-white/25" />
                                              <span className="h-1.5 bg-white/25" />
                                              <span className="h-1.5 bg-white/35" />
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                      <div
                                        className="w-9"
                                        style={{
                                          background: style.preview.bar,
                                          border: `1px solid ${style.preview.border}`,
                                          borderRadius: '2px',
                                        }}
                                      />
                                    </div>
                                  ) : kind === 'desktop' ? (
                                    <div className="relative flex h-full flex-col justify-between gap-1">
                                      <div
                                        className="flex h-2 w-full items-center justify-between rounded-full px-1.5"
                                        style={{ background: style.preview.bar, border: `1px solid ${style.preview.border}` }}
                                      >
                                        <span className="h-1 w-6 rounded-full bg-white/60" />
                                        <span className="h-1 w-8 rounded-full bg-white/35" />
                                      </div>
                                      <div className="relative flex flex-1 items-center gap-1.5">
                                        <div
                                          className="flex h-full w-1/3 flex-col justify-center gap-1 p-1"
                                          style={{
                                            background: style.preview.card,
                                            border: `1px solid ${style.preview.border}`,
                                            borderRadius: '6px',
                                          }}
                                        >
                                          <span className="h-3 w-3 rounded-full border-2 border-white/55" />
                                          <span className="h-1 w-full rounded bg-white/35" />
                                        </div>
                                        <div
                                          className="flex h-full flex-1 flex-col gap-1 p-1 shadow-lg"
                                          style={{
                                            background: 'rgba(15, 21, 35, 0.86)',
                                            border: `1px solid ${style.preview.border}`,
                                            borderRadius: '6px',
                                          }}
                                        >
                                          <div className="flex items-center justify-between">
                                            <span className="h-1 w-8 rounded bg-white/55" />
                                            <span className="flex gap-0.5">
                                              <span className="h-1 w-1 rounded-full bg-white/40" />
                                              <span className="h-1 w-1 rounded-full bg-white/40" />
                                            </span>
                                          </div>
                                          <div className="flex-1 rounded bg-white/10" />
                                        </div>
                                      </div>
                                      <div
                                        className="mx-auto flex h-2 w-1/2 items-center justify-center gap-1 rounded-full px-1.5"
                                        style={{ background: style.preview.bar, border: `1px solid ${style.preview.border}` }}
                                      >
                                        <span className="h-1 w-1 rounded-full bg-white/75" />
                                        <span className="h-1 w-1 rounded-full bg-white/55" />
                                        <span className="h-1 w-1 rounded-full bg-white/75" />
                                        <span className="h-1 w-1 rounded-full bg-white/55" />
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="relative flex h-full flex-col gap-1.5">
                                      <div
                                        className="h-3 w-full"
                                        style={{
                                          background: style.preview.bar,
                                          border: `1px solid ${style.preview.border}`,
                                          borderRadius: style.preview.radius,
                                        }}
                                      />
                                      <div className="grid flex-1 grid-cols-3 gap-1.5">
                                        {[0, 1, 2].map((cell) => (
                                          <div
                                            key={cell}
                                            style={{
                                              background: style.preview.card,
                                              border: `1px solid ${style.preview.border}`,
                                              borderRadius: style.preview.radius,
                                            }}
                                          />
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>

                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-[#F2F4FA]">{style.label}</p>
                                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#A8B0C2]">
                                      {style.description}
                                    </p>
                                    <p className="mt-1 text-[10px] text-[#8E98AE]">
                                      {style.highlights}
                                    </p>
                                  </div>
                                  {active && (
                                    <span className="shrink-0 text-[11px] font-semibold text-[var(--md-primary)]">
                                      Active
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                    Dynamic Accent Color
                  </h3>
                  <p className="mt-1 text-xs text-[#9E9FA8]">
                    Synced across all surfaces, switches, controls, and server sessions.
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {Object.values(MATERIAL_ACCENTS).map((palette) => {
                      const active = accentKey === palette.key;
                      return (
                        <button
                          key={palette.key}
                          type="button"
                          onClick={() => onChangeAccent(palette.key)}
                          className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${
                            active
                              ? 'border-[var(--md-primary)] bg-white/[0.11]'
                              : 'border-white/[0.14] bg-white/[0.055] hover:bg-[#24262D]'
                          }`}
                        >
                          <span
                            className="h-6 w-6 shrink-0 rounded-full border border-white/20"
                            style={{ backgroundColor: palette.swatch }}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#E4E2E6]">{palette.label}</p>
                            {active && (
                              <p className="text-[10px] text-[var(--md-primary)]">Active</p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                        UI &amp; Click Animations
                      </h3>
                      <p className="mt-1 text-xs text-[#9E9FA8]">
                        Smooth panel transitions, card reveals, tactile press feedback, and liquid ripples on every button click. Automatically respects system reduced-motion settings.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={animationsEnabled}
                      aria-label="Toggle UI and click animations"
                      onClick={() => onChangeAnimationsEnabled(!animationsEnabled)}
                      className={`relative h-8 w-14 shrink-0 cursor-pointer rounded-full border transition ${
                        animationsEnabled
                          ? 'border-[var(--md-primary)] bg-[var(--md-primary)]'
                          : 'border-[#5C5E67] bg-white/[0.11]'
                      }`}
                    >
                      <span
                        className={`block h-6 w-6 rounded-full transition-transform ${
                          animationsEnabled
                            ? 'translate-x-7 bg-[var(--md-on-primary)]'
                            : 'translate-x-1 bg-[#9E9FA8]'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {IS_MOCK_MODE && onPreviewSetupWizard && (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                        First-Time Setup Wizard
                      </h3>
                      <p className="mt-1 text-xs text-[#9E9FA8]">
                        Preview the 4-step onboarding experience shown on fresh Ubuntu Server installations.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onPreviewSetupWizard();
                      }}
                      className="inline-flex items-center gap-2 rounded-full bg-[var(--md-secondary-container)] px-5 py-2.5 text-xs font-semibold text-[var(--md-on-secondary-container)] transition hover:opacity-90"
                    >
                      <Sparkles className="h-4 w-4" />
                      Preview Setup Wizard
                    </button>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center gap-2 rounded-full bg-[var(--md-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--md-on-primary)] transition hover:opacity-90 disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />
                    Save General Settings
                  </button>
                </div>
              </form>
            )}

            {/* TAB 2: SECURITY & ACCOUNT */}
            {activeTab === 'security' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleChangePassword}
                  className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5"
                >
                  <div className="flex items-center gap-2.5">
                    <KeyRound className="h-4 w-4 text-[var(--md-primary)]" />
                    <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                      Change Admin Password
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-[#9E9FA8]">
                    Updating the password rotates SESSION_SECRET in .env and invalidates all other sessions.
                  </p>
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                        Current Password
                      </label>
                      <input
                        type="password"
                        value={currentPw}
                        onChange={(e) => setCurrentPw(e.target.value)}
                        placeholder="Current admin password"
                        className="w-full rounded-xl border border-white/[0.14] bg-white/[0.11] px-3.5 py-2.5 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                        New Password (min 8 chars)
                      </label>
                      <input
                        type="password"
                        minLength={8}
                        required
                        value={newPw}
                        onChange={(e) => setNewPw(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-white/[0.14] bg-white/[0.11] px-3.5 py-2.5 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                        Confirm New Password
                      </label>
                      <input
                        type="password"
                        minLength={8}
                        required
                        value={confirmPw}
                        onChange={(e) => setConfirmPw(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-white/[0.14] bg-white/[0.11] px-3.5 py-2.5 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="mt-4 flex justify-end">
                    <button
                      type="submit"
                      disabled={loading}
                      className="rounded-full bg-[var(--md-primary)] px-5 py-2 text-xs font-semibold text-[var(--md-on-primary)]"
                    >
                      Update Password & Rotate Sessions
                    </button>
                  </div>
                </form>

                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                        Session Lock & Auto-Lock Timeout
                      </h3>
                      <p className="mt-1 text-xs text-[#9E9FA8]">
                        Automatically lock the dashboard after a period of inactivity.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onLockSession}
                      className="inline-flex items-center gap-2 rounded-full bg-white/[0.11] px-4 py-2 text-xs font-medium text-[#E4E2E6] hover:bg-white/[0.19]"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Lock Session Now
                    </button>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {[
                      { label: 'Disabled', mins: 0 },
                      { label: '5 minutes', mins: 5 },
                      { label: '15 minutes', mins: 15 },
                      { label: '30 minutes', mins: 30 },
                      { label: '60 minutes', mins: 60 },
                    ].map((opt) => (
                      <button
                        key={opt.mins}
                        type="button"
                        onClick={() => handleSaveAutoLock(opt.mins)}
                        className={`rounded-full px-4 py-2 text-xs font-medium transition ${
                          autoLockMinutes === opt.mins
                            ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                            : 'bg-white/[0.11] text-[#C4C6D0] hover:bg-white/[0.19]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <MobileDevicesCard onBanner={(type, text) => setBanner({ type, text })} />
              </div>
            )}

            {/* TAB 2B: MOBILE ALERTS */}
            {activeTab === 'notifications' && (
              <MobileAlertsCard onBanner={(type, text) => setBanner({ type, text })} />
            )}

            {/* TAB 3: NETWORK & FIREWALL */}
            {activeTab === 'network' && (
              <div className="space-y-6">
                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                      Network Interfaces & DNS
                    </h3>
                    <span className="font-mono text-xs text-[#9E9FA8]">
                      DNS: {(netData?.dnsServers || []).join(', ') || '1.1.1.1'}
                    </span>
                  </div>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {(netData?.interfaces || []).map((nic) => (
                      <div
                        key={nic.iface}
                        className="rounded-2xl border border-white/[0.14] bg-white/[0.055] p-4"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-sm font-semibold text-[#E4E2E6]">
                            {nic.iface}
                          </span>
                          <span className="rounded-full bg-[#21422C] px-2.5 py-0.5 text-[10px] font-medium text-[#A6D5B0]">
                            {nic.operstate} {nic.speed ? `· ${nic.speed} Mbps` : ''}
                          </span>
                        </div>
                        <div className="mt-2 space-y-1 font-mono text-xs text-[#C4C6D0]">
                          <div>IPv4: {nic.ip4 || '—'}</div>
                          <div className="truncate">IPv6: {nic.ip6 || '—'}</div>
                          <div>MAC: {nic.mac || '—'}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                        UFW Host Firewall
                      </h3>
                      <p className="mt-0.5 text-xs text-[#9E9FA8]">
                        Manage inbound port rules directly on Ubuntu UFW.
                      </p>
                    </div>
                    {netData?.ufw.available ? (
                      <button
                        type="button"
                        onClick={() =>
                          handleUfwAction({
                            action: netData.ufw.active ? 'disable' : 'enable',
                          })
                        }
                        className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                          netData.ufw.active
                            ? 'bg-[#21422C] text-[#A6D5B0]'
                            : 'bg-[#3A2326] text-[#FFDAD6]'
                        }`}
                      >
                        {netData.ufw.active ? 'UFW Active — Click to Disable' : 'UFW Inactive — Enable'}
                      </button>
                    ) : (
                      <span className="rounded-full bg-white/[0.11] px-3 py-1 text-xs text-[#9E9FA8]">
                        UFW Not Installed
                      </span>
                    )}
                  </div>

                  {/* Quick Allow Presets */}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[#9E9FA8]">One-click allow:</span>
                    {['8080', '8096', '8443', '25565'].map((port) => (
                      <button
                        key={port}
                        type="button"
                        onClick={() => handleUfwAction({ action: 'allow', portSpec: port })}
                        className="rounded-full bg-white/[0.11] px-3 py-1.5 font-mono text-xs text-[#E4E2E6] hover:bg-white/[0.19]"
                      >
                        + {port}
                      </button>
                    ))}
                    <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
                      <input
                        type="text"
                        value={customUfwPort}
                        onChange={(e) => setCustomUfwPort(e.target.value)}
                        placeholder="e.g. 9000/tcp"
                        className="min-w-0 flex-1 rounded-xl border border-white/[0.14] bg-white/[0.11] px-3 py-1.5 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none sm:w-32 sm:flex-none"
                      />
                      <button
                        type="button"
                        disabled={!customUfwPort.trim()}
                        onClick={() =>
                          handleUfwAction({ action: 'allow', portSpec: customUfwPort })
                        }
                        className="shrink-0 whitespace-nowrap rounded-full bg-[var(--md-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--md-on-primary)] disabled:opacity-40"
                      >
                        Allow Port
                      </button>
                    </div>
                  </div>

                  {/* Rules Table */}
                  <div className="mt-4 space-y-2">
                    {(netData?.ufw.rules || []).map((rule) => (
                      <div
                        key={rule.num}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.14] bg-white/[0.055] px-4 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-3 font-mono">
                          <span className="text-[#9E9FA8]">#{rule.num}</span>
                          <span className="font-semibold text-[#E4E2E6]">{rule.to}</span>
                          <span className="rounded-full bg-[#21422C] px-2 py-0.5 text-[10px] text-[#A6D5B0]">
                            {rule.action}
                          </span>
                          <span className="text-[#9E9FA8]">{rule.from}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleUfwAction({ action: 'delete', ruleNum: rule.num })}
                          aria-label={`Delete UFW rule ${rule.num}`}
                          className="rounded-full bg-[#3A2326] p-1.5 text-[#FFB4AB] hover:bg-[#4D2D31]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: CLOUDFLARE TUNNEL */}
            {activeTab === 'tunnel' && (
              <div className="space-y-6">
                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                        Remote Access — Cloudflare Zero Trust Tunnel
                      </h3>
                      <p className="mt-1 text-xs text-[#9E9FA8]">
                        Runs a dedicated <span className="font-mono text-[#E4E2E6]">aetheros-cloudflared</span> container in host network mode so you can reach AetherOS and Docker apps without opening router ports.
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3.5 py-1 text-xs font-semibold ${
                        tunnel?.status === 'connected'
                          ? 'bg-[#21422C] text-[#A6D5B0]'
                          : 'bg-white/[0.11] text-[#9E9FA8]'
                      }`}
                    >
                      {tunnel?.status === 'connected' ? 'Connected' : 'Disconnected'}
                    </span>
                  </div>

                  <form onSubmit={handleConnectTunnel} className="mt-5 space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                        Cloudflare Tunnel Token or Install Command
                      </label>
                      <input
                        type="password"
                        value={cfToken}
                        onChange={(e) => setCfToken(e.target.value)}
                        placeholder="eyJhIjoi... or sudo cloudflared service install eyJ..."
                        className="w-full rounded-xl border border-white/[0.14] bg-white/[0.11] px-3.5 py-2.5 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                      />
                      <p className="mt-1.5 text-[11px] text-[#9E9FA8]">
                        Paste either the connector token (<span className="font-mono">eyJ...</span>) or the full <span className="font-mono">cloudflared</span> / <span className="font-mono">docker run</span> snippet from Cloudflare Zero Trust — the token is extracted automatically and passed via environment variable.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {tunnel?.status === 'connected' && (
                        <button
                          type="button"
                          onClick={handleDisconnectTunnel}
                          disabled={loading}
                          className="rounded-full bg-[#3A2326] px-5 py-2 text-xs font-semibold text-[#FFDAD6] hover:bg-[#4D2D31]"
                        >
                          Disconnect & Remove Tunnel
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={loading || !cfToken.trim()}
                        className="rounded-full bg-[var(--md-primary)] px-5 py-2 text-xs font-semibold text-[var(--md-on-primary)] disabled:opacity-40"
                      >
                        {tunnel?.status === 'connected' ? 'Update Token & Reconnect' : 'Connect Tunnel'}
                      </button>
                    </div>
                  </form>
                </div>

                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
                      cloudflared Container Logs
                    </h4>
                    <div className="flex items-center gap-3">
                      {tunnel?.uptime && (
                        <span className="font-mono text-[11px] text-[#9E9FA8]">{tunnel.uptime}</span>
                      )}
                      <button
                        type="button"
                        onClick={handleRefreshTunnel}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] px-3 py-1 text-[11px] font-medium text-[#C4C6D0] hover:bg-white/[0.14] disabled:opacity-40"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Refresh Status
                      </button>
                    </div>
                  </div>
                  <div className="max-h-48 overflow-y-auto rounded-2xl border border-white/[0.14] bg-black/30 p-3 font-mono text-[11px] text-[#C4C6D0]">
                    {tunnel?.logs.length ? (
                      tunnel.logs.map((line, i) => <div key={i}>{line}</div>)
                    ) : (
                      <span className="text-[#7E808A]">
                        Tunnel is disconnected. Connect with a token to stream live cloudflared logs.
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: HARDWARE & GPU DEFAULTS */}
            {activeTab === 'gpu' && (
              <div className="space-y-6">
                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                    Detected Compute Hardware
                  </h3>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl border border-white/[0.14] bg-white/[0.055] p-4">
                      <p className="text-[11px] uppercase tracking-wider text-[#9E9FA8]">CPU</p>
                      <p className="mt-1 text-sm font-semibold text-[#E4E2E6]">{stats.cpu.model}</p>
                      <p className="mt-1 text-xs text-[#C4C6D0]">{stats.cpu.cores} logical cores</p>
                    </div>
                    <div className="rounded-2xl border border-white/[0.14] bg-white/[0.055] p-4">
                      <p className="text-[11px] uppercase tracking-wider text-[#9E9FA8]">Memory</p>
                      <p className="mt-1 text-sm font-semibold text-[#E4E2E6]">
                        {stats.memory.totalGb} GB RAM
                      </p>
                      <p className="mt-1 text-xs text-[#C4C6D0]">
                        {stats.memory.usedGb} GB active ({stats.memory.percent}%)
                      </p>
                    </div>
                    <div className="rounded-2xl border border-white/[0.14] bg-white/[0.055] p-4">
                      <p className="text-[11px] uppercase tracking-wider text-[#9E9FA8]">GPU</p>
                      <p className="mt-1 text-sm font-semibold text-[#E4E2E6]">{stats.gpu.model}</p>
                      <p className="mt-1 text-xs text-[#C4C6D0]">
                        Driver {stats.gpu.driverVersion} · {stats.gpu.vramTotalMb} MB VRAM
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <div className="mb-3">
                    <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                      GPU Driver Setup
                    </h3>
                    <p className="mt-1 text-xs text-[#9E9FA8]">
                      Automatically detects your graphics card on Ubuntu and lets you install compatible drivers and the Docker GPU runtime in one click.
                    </p>
                  </div>
                  <GpuDriverCard
                    status={gpuDriverStatus}
                    loading={gpuDriverLoading}
                    setupMode={false}
                    onStatusUpdated={setGpuDriverStatus}
                    onRefresh={async () => {
                      setGpuDriverLoading(true);
                      try {
                        const fresh = await fetchGpuDriverStatus();
                        setGpuDriverStatus(fresh);
                      } catch (err) {
                        setBanner({
                          type: 'err',
                          text:
                            err instanceof Error ? err.message : 'Failed to inspect GPU drivers.',
                        });
                      } finally {
                        setGpuDriverLoading(false);
                      }
                    }}
                    onRebootRequested={() => onRequestPowerAction('reboot')}
                  />
                </div>

                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                        Default GPU Acceleration for New App Installs
                      </h3>
                      <p className="mt-1 text-xs text-[#9E9FA8]">
                        When enabled, newly opened App Store & Docker Hub installs pre-enable host GPU passthrough.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={defaultGpuForNewApps}
                      onClick={() => handleToggleDefaultGpu(!defaultGpuForNewApps)}
                      className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors ${
                        defaultGpuForNewApps ? 'bg-[var(--md-primary)]' : 'bg-white/[0.17]'
                      }`}
                    >
                      <span
                        className={`inline-block h-6 w-6 rounded-full transition-transform ${
                          defaultGpuForNewApps
                            ? 'translate-x-7 bg-[var(--md-on-primary)]'
                            : 'translate-x-1 bg-[#C4C6D0]'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                        Docker Cache & Image Maintenance
                      </h3>
                      <p className="mt-1 text-xs text-[#9E9FA8]">
                        Remove dangling images, stopped orphan containers, and unused build cache (`docker system prune -f`).
                      </p>
                      {pruneResult && (
                        <p className="mt-2 font-mono text-xs text-[#A6D5B0]">{pruneResult}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => setConfirmPruneOpen(true)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--md-primary-container)] px-5 py-2.5 text-xs font-semibold text-[var(--md-on-primary-container)] cursor-pointer"
                    >
                      <Sparkles className="h-4 w-4" />
                      Prune Unused Images & Cache
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 6: BACKUPS & RESTORE */}
            {activeTab === 'backups' && (
              <div className="space-y-6">
                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                    Backup Storage & Snapshot Creator
                  </h3>
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                        Backup Directory
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={backupDir}
                          onChange={(e) => setBackupDir(e.target.value)}
                          className="min-w-0 flex-1 rounded-xl border border-white/[0.14] bg-white/[0.11] px-3.5 py-2 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleSaveBackupDir}
                          className="shrink-0 whitespace-nowrap rounded-full bg-white/[0.11] px-4 py-2 text-xs font-medium text-[#E4E2E6] hover:bg-white/[0.19]"
                        >
                          Save Path
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                        Backup Installed App (.tar.gz)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <select
                          value={selectedBackupSlug}
                          onChange={(e) => setSelectedBackupSlug(e.target.value)}
                          className="min-w-0 flex-1 rounded-xl border border-white/[0.14] bg-white/[0.11] px-3.5 py-2 text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                        >
                          {apps.map((app) => (
                            <option key={app.id} value={app.slug}>
                              {app.name} ({app.slug})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={loading || apps.length === 0}
                          onClick={handleCreateBackup}
                          className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-[var(--md-primary)] px-4 py-2 text-xs font-semibold text-[var(--md-on-primary)] disabled:opacity-40"
                        >
                          <HardDrive className="h-3.5 w-3.5" />
                          Backup Now
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
                    Available Backup Archives ({backups.length})
                  </h4>
                  {backups.length === 0 ? (
                    <p className="text-xs text-[#9E9FA8]">No `.tar.gz` archives found in {backupDir}.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {backups.map((b) => (
                        <div
                          key={b.filename}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.14] bg-white/[0.055] px-4 py-3"
                        >
                          <div>
                            <p className="font-mono text-xs font-semibold text-[#E4E2E6]">
                              {b.filename}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#9E9FA8]">
                              App: {b.appSlug} · {formatBytes(b.sizeBytes)} ·{' '}
                              {new Date(b.createdAt).toLocaleString()}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                try {
                                  Promise.resolve(downloadAppBackup(b.filename)).catch(notifyErr);
                                } catch (err) {
                                  notifyErr(err);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-full bg-white/[0.11] px-3 py-1.5 text-[11px] text-[#E4E2E6] hover:bg-white/[0.19]"
                            >
                              <Download className="h-3 w-3" />
                              Download
                            </button>
                            <button
                              type="button"
                              disabled={loading}
                              onClick={() => setRestoreTargetFilename(b.filename)}
                              className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-[var(--md-primary-container)] px-3.5 py-1.5 text-[11px] font-medium text-[var(--md-on-primary-container)] cursor-pointer"
                            >
                              <Upload className="h-3 w-3" />
                              Restore
                            </button>
                            <button
                              type="button"
                              disabled={loading}
                              onClick={() => handleDeleteBackup(b.filename)}
                              aria-label={`Delete backup ${b.filename}`}
                              className="rounded-full bg-[#3A2326] p-1.5 text-[#FFB4AB] hover:bg-[#4D2D31]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 7: UPDATES & POWER */}
            {activeTab === 'updates' && (
              <div className="space-y-6">
                {versionInfo?.updateAvailable && (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--md-primary)]/40 bg-[var(--md-primary-container)]/35 p-5">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--md-primary)]">
                        <Sparkles className="h-4 w-4" />
                        Update Available on GitHub
                      </div>
                      <p className="mt-1 text-sm font-medium text-[#E4E2E6]">
                        {versionInfo.latestMessage}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-[#C4C6D0]">
                        {versionInfo.currentCommit.slice(0, 7)} → {versionInfo.latestCommit.slice(0, 7)}
                        {versionInfo.latestDate
                          ? ` · ${new Date(versionInfo.latestDate).toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onStartSystemUpdate}
                      className="inline-flex items-center gap-2 rounded-full bg-[var(--md-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--md-on-primary)] transition hover:opacity-90"
                    >
                      <RefreshCw className="h-4 w-4" />
                      Update Now
                    </button>
                  </div>
                )}

                <form
                  onSubmit={handleSaveRepoAndCheck}
                  className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <GitBranch className="h-4 w-4 text-[var(--md-primary)]" />
                      <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                        GitHub Auto-Update Source
                      </h3>
                    </div>
                    {!versionInfo?.updateAvailable && versionInfo?.configured && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#21422C] px-3 py-1 text-[11px] font-medium text-[#A6D5B0]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Up to Date
                      </span>
                    )}
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                        GitHub Repository (owner/repo)
                      </label>
                      <input
                        type="text"
                        value={githubRepo}
                        onChange={(e) => setGithubRepo(e.target.value)}
                        placeholder="owner/aetheros"
                        className="w-full rounded-xl border border-white/[0.14] bg-white/[0.11] px-3.5 py-2.5 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                        Branch
                      </label>
                      <input
                        type="text"
                        value={githubBranch}
                        onChange={(e) => setGithubBranch(e.target.value)}
                        placeholder="main"
                        className="w-full rounded-xl border border-white/[0.14] bg-white/[0.11] px-3.5 py-2.5 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#9E9FA8]">
                      <span className="rounded-md bg-white/[0.08] px-2 py-0.5 text-[#E4E2E6]">
                        v{appVersion || versionInfo?.appVersion || CURRENT_APP_VERSION}
                      </span>
                      <span>
                        Commit: {versionInfo?.currentCommit?.slice(0, 12) || 'unknown'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {onOpenWhatsNew && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenWhatsNew();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-4 py-2 text-xs font-medium text-[#E4E2E6] hover:bg-white/[0.16] cursor-pointer"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-[var(--md-primary)]" />
                          View Release Notes
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={loading}
                        className="inline-flex items-center gap-2 rounded-full bg-white/[0.11] px-4 py-2 text-xs font-medium text-[#E4E2E6] hover:bg-white/[0.19] cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Save & Check for Updates
                      </button>
                    </div>
                  </div>
                </form>

                <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
                  <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                    Service & Host Power Controls
                  </h3>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await triggerSystemAction('restart-service');
                        notifyOk(res.message);
                      }}
                      className="inline-flex items-center gap-2 rounded-full bg-white/[0.11] px-4 py-2.5 text-xs font-medium text-[#E4E2E6] hover:bg-white/[0.19]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restart AetherOS Service
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestPowerAction('reboot')}
                      className="inline-flex items-center gap-2 rounded-full bg-white/[0.11] px-4 py-2.5 text-xs font-medium text-[#E4E2E6] hover:bg-white/[0.19]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reboot Host
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestPowerAction('shutdown')}
                      className="inline-flex items-center gap-2 rounded-full bg-[#3A2326] px-4 py-2.5 text-xs font-medium text-[#FFDAD6] hover:bg-[#4D2D31]"
                    >
                      <Power className="h-3.5 w-3.5" />
                      Shutdown Host
                    </button>
                  </div>
                </div>
              </div>
            )}
            </div>
          </div>
        </div>
      </div>

      <ConfirmActionModal
        isOpen={confirmPruneOpen}
        title="Prune Unused Docker Data?"
        subtitle="docker system prune -f"
        description="This permanently removes dangling images, stopped orphan containers, unused networks, and Docker build cache to reclaim disk space. Running containers are not affected."
        confirmLabel="Prune Now"
        tone="warning"
        busy={loading}
        onCancel={() => setConfirmPruneOpen(false)}
        onConfirm={async () => {
          setConfirmPruneOpen(false);
          await handlePruneDocker();
        }}
      />

      <ConfirmActionModal
        isOpen={Boolean(restoreTargetFilename)}
        title="Restore App Backup?"
        subtitle={restoreTargetFilename || 'Backup Archive'}
        description="Restoring overwrites the app's current stack files and persistent appdata folder with the contents of this archive. Make sure you have a recent backup if you want to keep current changes."
        confirmLabel="Restore Backup"
        tone="warning"
        busy={loading}
        onCancel={() => setRestoreTargetFilename(null)}
        onConfirm={async () => {
          const name = restoreTargetFilename;
          setRestoreTargetFilename(null);
          if (name) await handleRestoreBackup(name);
        }}
      />
    </div>
  );
}
