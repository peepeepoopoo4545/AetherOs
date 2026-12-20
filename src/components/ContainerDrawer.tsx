import { useEffect, useState } from 'react';
import {
  Archive,
  ArrowUpCircle,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  Globe,
  Layers,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Square,
  Terminal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { AppOverride, InstalledApp, PortMapping, StreamProgressEvent } from '../types/serverOs';
import { AppIcon } from './AppIcon';
import { UninstallConfirmModal } from './UninstallConfirmModal';

interface ContainerDrawerProps {
  app: InstalledApp | null;
  isMockMode: boolean;
  onClose: () => void;
  onToggleGpu: (appId: string, gpuEnabled: boolean) => Promise<void>;
  onAction: (
    appId: string,
    action: 'start' | 'stop' | 'restart' | 'remove',
    options?: { deleteData?: boolean },
  ) => Promise<void>;
  onFetchLogs: (appId: string) => Promise<string[]>;
  onOpenWebUiPreview: (app: InstalledApp) => void;
  onSaveOverride: (appId: string, override: AppOverride) => Promise<void>;
  onSavePorts: (appId: string, ports: PortMapping[]) => Promise<void>;
  onSaveResources: (
    appId: string,
    limits: { memoryLimitMb: number | null; cpuLimit: number | null },
  ) => Promise<void>;
  onUpdateContainer: (
    appId: string,
    onProgress: (ev: StreamProgressEvent) => void,
  ) => Promise<void>;
  onBackupApp: (slug: string) => Promise<void>;
  onOpenContainerShell: (app: InstalledApp) => void;
}

type DrawerTab = 'logs' | 'config' | 'compose';

export function ContainerDrawer({
  app,
  isMockMode,
  onClose,
  onToggleGpu,
  onAction,
  onFetchLogs,
  onOpenWebUiPreview,
  onSaveOverride,
  onSavePorts,
  onSaveResources,
  onUpdateContainer,
  onBackupApp,
  onOpenContainerShell,
}: ContainerDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('logs');
  const [logs, setLogs] = useState<string[]>([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [uninstallModalOpen, setUninstallModalOpen] = useState(false);
  const [revealedEnvKeys, setRevealedEnvKeys] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  // Override & Resource cap controls
  const [overrideProtocol, setOverrideProtocol] = useState<'http' | 'https'>('http');
  const [overridePort, setOverridePort] = useState<string>('');
  const [overrideCustomUrl, setOverrideCustomUrl] = useState<string>('');
  const [draftPorts, setDraftPorts] = useState<PortMapping[]>([]);
  const [portsNotice, setPortsNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [memLimitMb, setMemLimitMb] = useState<number>(0);
  const [cpuLimitCores, setCpuLimitCores] = useState<number>(0);
  const [updateStreamMsg, setUpdateStreamMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!app) {
      setDraftPorts([]);
      return;
    }
    setDraftPorts(app.ports.map((p) => ({ ...p })));
  }, [app?.id, app?.ports]);

  useEffect(() => {
    setUninstallModalOpen(false);
    setFeedback(null);
    setPortsNotice(null);
    setUpdateStreamMsg(null);
    if (!app) {
      setLogs([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app?.id]);

  useEffect(() => {
    if (!app) return;
    setOverrideProtocol(app.override?.protocol || 'http');
    setOverridePort(
      app.override?.primaryPort
        ? String(app.override.primaryPort)
        : app.webPort
          ? String(app.webPort)
          : '',
    );
    setOverrideCustomUrl(app.override?.customUrl || '');
    setMemLimitMb(app.memoryLimitMb || 0);
    setCpuLimitCores(app.cpuLimit || 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    app?.id,
    app?.webPort,
    app?.override?.protocol,
    app?.override?.primaryPort,
    app?.override?.customUrl,
    app?.memoryLimitMb,
    app?.cpuLimit,
  ]);

  useEffect(() => {
    if (!app || activeTab !== 'logs') return;
    let cancelled = false;
    const loadLogs = async () => {
      try {
        const fetched = await onFetchLogs(app.id);
        if (!cancelled) setLogs(fetched);
      } catch {
        // Keep existing logs on transient poll failure
      }
    };
    loadLogs();
    if (app.status !== 'running') {
      return () => {
        cancelled = true;
      };
    }
    const timer = window.setInterval(loadLogs, 3500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [app?.id, app?.status, activeTab, onFetchLogs]);

  if (!app) return null;

  const isRunning = app.status === 'running';

  const handleAction = async (
    action: 'start' | 'stop' | 'restart' | 'remove',
    options?: { deleteData?: boolean },
  ) => {
    setBusyAction(action);
    setFeedback(null);
    try {
      await onAction(app.id, action, options);
      if (action === 'remove') {
        setUninstallModalOpen(false);
        onClose();
      } else {
        setFeedback(
          action === 'start'
            ? 'Container started.'
            : action === 'stop'
              ? 'Container stopped.'
              : 'Container restarted.',
        );
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleGpuSwitch = async () => {
    setBusyAction('gpu');
    setFeedback(null);
    try {
      const next = !app.gpuEnabled;
      await onToggleGpu(app.id, next);
      setFeedback(
        next
          ? 'Recreated container with GPU passthrough enabled.'
          : 'Recreated container with GPU passthrough disabled.',
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update GPU passthrough.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-app-title"
        className="fixed inset-0 z-50 flex justify-end bg-[#05080f]/52 backdrop-blur-md"
      >
        <button
          type="button"
          aria-label="Close container drawer backdrop"
          onClick={onClose}
          className="flex-1 cursor-default"
        />

        <aside className="flex h-full w-full max-w-2xl flex-col rounded-l-3xl liquid-glass-sheet">
          {/* Drawer Header */}
          <div className="flex items-start justify-between gap-4 border-b border-white/[0.14] px-5 py-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3.5">
              <AppIcon slug={app.slug} category={app.category} size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <h2
                    id="drawer-app-title"
                    className="truncate font-display text-lg font-semibold text-[var(--md-on-surface)]"
                  >
                    {app.name}
                  </h2>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--md-on-surface-variant)]">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isRunning ? 'bg-[#A6D5B0]' : 'bg-[#FFB4AB]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{isRunning ? 'Running' : 'Stopped'}</span>
                  </span>
                </div>
                <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--md-on-surface-variant)]">
                  {app.image} · ID {app.id.slice(0, 12)}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums text-[#C4C6D0]">
                  <span className="rounded-full bg-white/[0.11] px-2.5 py-0.5">
                    CPU {app.cpuPercent.toFixed(1)}%
                  </span>
                  <span className="rounded-full bg-white/[0.11] px-2.5 py-0.5">
                    RAM {app.memoryMb} MB
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {app.webUrl && /^https?:\/\//i.test(app.webUrl) && isRunning && (
                isMockMode ? (
                  <button
                    type="button"
                    onClick={() => onOpenWebUiPreview(app)}
                    style={{
                      backgroundColor: 'var(--md-primary-container)',
                      color: 'var(--md-on-primary-container)',
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold hover:opacity-90"
                  >
                    <span>Open UI</span>
                    <ExternalLink size={13} aria-hidden="true" />
                  </button>
                ) : (
                  <a
                    href={app.webUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      backgroundColor: 'var(--md-primary-container)',
                      color: 'var(--md-on-primary-container)',
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold hover:opacity-90"
                  >
                    <span>Open UI</span>
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                )
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close container management drawer"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.11] text-[var(--md-on-surface-variant)] hover:bg-white/[0.19] hover:text-[var(--md-on-surface)]"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Lifecycle Controls + GPU Passthrough Toggle */}
          <div className="space-y-4 border-b border-white/[0.14] px-5 py-4 sm:px-6">
            {/* GPU Passthrough Row */}
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.14] bg-black/30 px-4 py-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--md-on-surface)]">
                  <Zap
                    size={14}
                    style={{ color: app.gpuEnabled ? 'var(--md-primary)' : '#8E9099' }}
                    aria-hidden="true"
                  />
                  <span>GPU Passthrough</span>
                  <span className="font-mono text-[11px] font-normal text-[var(--md-on-surface-variant)]">
                    {app.gpuEnabled ? 'Active' : 'Disabled'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--md-on-surface-variant)]">
                  Updates docker-compose.yml and runs <span className="font-mono">docker compose up -d --force-recreate</span>
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={app.gpuEnabled}
                aria-label={`Toggle GPU Passthrough for ${app.name}`}
                disabled={busyAction !== null}
                onClick={handleGpuSwitch}
                style={
                  app.gpuEnabled
                    ? { backgroundColor: 'var(--md-primary)' }
                    : undefined
                }
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:opacity-50 ${
                  app.gpuEnabled ? '' : 'bg-white/[0.11] border border-white/[0.14]'
                }`}
              >
                <span
                  style={
                    app.gpuEnabled
                      ? { backgroundColor: 'var(--md-on-primary)' }
                      : undefined
                  }
                  className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                    app.gpuEnabled ? 'translate-x-6' : 'translate-x-1 bg-[#8E9099]'
                  }`}
                />
              </button>
            </div>

            {/* Container Power / Uninstall Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isRunning || busyAction !== null}
                  onClick={() => handleAction('start')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#243B2C] px-4 text-xs font-semibold text-[#C2F1CB] transition-opacity hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
                >
                  <Play size={13} aria-hidden="true" />
                  <span>{busyAction === 'start' ? 'Starting...' : 'Start'}</span>
                </button>

                <button
                  type="button"
                  disabled={!isRunning || busyAction !== null}
                  onClick={() => handleAction('stop')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[0.11] px-4 text-xs font-medium text-[var(--md-on-surface)] transition-colors hover:bg-white/[0.19] disabled:opacity-40 whitespace-nowrap"
                >
                  <Square size={13} aria-hidden="true" />
                  <span>{busyAction === 'stop' ? 'Stopping...' : 'Stop'}</span>
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleAction('restart')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[0.11] px-4 text-xs font-medium text-[var(--md-on-surface)] transition-colors hover:bg-white/[0.19] disabled:opacity-40 whitespace-nowrap"
                >
                  <RotateCw size={13} aria-hidden="true" />
                  <span>{busyAction === 'restart' ? 'Restarting...' : 'Restart'}</span>
                </button>
              </div>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => setUninstallModalOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#3A2326] px-4 text-xs font-semibold text-[#FFDAD6] transition-colors hover:bg-[#4D2D31] disabled:opacity-40 whitespace-nowrap"
              >
                <Trash2 size={13} aria-hidden="true" />
                <span>Uninstall</span>
              </button>
            </div>

            {/* Maintenance Row: Update Container, Backup Now, Container Shell */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={async () => {
                  setBusyAction('update');
                  setFeedback(null);
                  setUpdateStreamMsg('Starting image update...');
                  try {
                    await onUpdateContainer(app.id, (ev) => setUpdateStreamMsg(ev.message));
                    setFeedback('Container updated to latest image.');
                  } catch (err) {
                    setFeedback(err instanceof Error ? err.message : 'Container update failed.');
                  } finally {
                    setBusyAction(null);
                  }
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.11] px-3.5 text-xs font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19] disabled:opacity-40"
              >
                <ArrowUpCircle size={13} aria-hidden="true" />
                <span>{busyAction === 'update' ? 'Updating...' : 'Update Container'}</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={async () => {
                  setBusyAction('backup');
                  setFeedback(null);
                  try {
                    await onBackupApp(app.slug);
                    setFeedback(`Created .tar.gz backup archive for ${app.slug}.`);
                  } catch (err) {
                    setFeedback(err instanceof Error ? err.message : 'Backup failed.');
                  } finally {
                    setBusyAction(null);
                  }
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.11] px-3.5 text-xs font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19] disabled:opacity-40"
              >
                <Archive size={13} aria-hidden="true" />
                <span>{busyAction === 'backup' ? 'Backing up...' : 'Backup Now'}</span>
              </button>

              <button
                type="button"
                disabled={!isRunning}
                onClick={() => onOpenContainerShell(app)}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.11] px-3.5 text-xs font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19] disabled:opacity-40"
              >
                <Terminal size={13} aria-hidden="true" />
                <span>Container Shell</span>
              </button>
            </div>

            {updateStreamMsg && (
              <p className="rounded-xl bg-black/30 px-3 py-2 font-mono text-[11px] text-[#C4C6D0]">
                {updateStreamMsg}
              </p>
            )}

            {feedback && (
              <p className="text-xs font-medium" style={{ color: 'var(--md-primary)' }} role="status">
                {feedback}
              </p>
            )}
          </div>

          {/* Inspection Tabs */}
          <div className="flex items-center gap-1.5 border-b border-white/[0.14] px-5 py-2.5 sm:px-6">
            {(
              [
                ['logs', 'Logs'],
                ['config', 'Ports & Config'],
                ['compose', 'Compose YAML'],
              ] as const
            ).map(([tabKey, label]) => {
              const active = activeTab === tabKey;
              return (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setActiveTab(tabKey)}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--md-primary-container)',
                          color: 'var(--md-on-primary-container)',
                        }
                      : undefined
                  }
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? ''
                      : 'text-[var(--md-on-surface-variant)] hover:bg-white/[0.14] hover:text-[var(--md-on-surface)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6">
            {activeTab === 'logs' && (
              <div className="flex h-full flex-col space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[var(--md-on-surface-variant)]">
                    Recent stdout / stderr stream ({logs.length} lines)
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const fresh = await onFetchLogs(app.id);
                        setLogs(fresh);
                        setFeedback(null);
                      } catch (err) {
                        setFeedback(err instanceof Error ? err.message : 'Failed to refresh container logs.');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.11] px-3 py-1.5 text-xs font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19]"
                  >
                    <RefreshCw size={12} aria-hidden="true" />
                    <span>Refresh</span>
                  </button>
                </div>
                <div className="flex-1 overflow-auto rounded-2xl border border-white/[0.14] bg-black/30 p-4 font-mono text-[11px] leading-relaxed text-[var(--md-on-surface-variant)]">
                  {logs.length === 0 ? (
                    <p className="text-[#8E9099]">No log lines available for this container yet.</p>
                  ) : (
                    logs.map((line, idx) => (
                      <div key={idx} className="whitespace-pre-wrap break-all py-0.5">
                        {line}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {activeTab === 'config' && (
              <div className="space-y-6">
                {app.stackContainers && app.stackContainers.length > 1 && (
                  <div className="rounded-2xl border border-white/[0.14] bg-black/30 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--md-on-surface)]">
                      <div className="flex items-center gap-2">
                        <Layers size={14} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                        <span>Stack Services ({app.stackContainers.length})</span>
                      </div>
                      <span className="font-mono text-[10px] font-normal text-[#9E9FA8]">
                        Managed together as {app.slug}
                      </span>
                    </div>
                    <div className="divide-y divide-white/[0.08] rounded-xl border border-white/[0.1] bg-white/[0.03]">
                      {app.stackContainers.map((svc) => {
                        const svcRunning = svc.status === 'running';
                        return (
                          <div
                            key={svc.id}
                            className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  svcRunning ? 'bg-[#A6D5B0]' : 'bg-[#FFB4AB]'
                                }`}
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <div className="truncate font-medium text-[#E4E2E6]">
                                  {svc.name}
                                </div>
                                <div className="truncate font-mono text-[10px] text-[#9E9FA8]">
                                  {svc.image}
                                </div>
                              </div>
                            </div>
                            <div className="shrink-0 font-mono text-[10px] tabular-nums text-[#C4C6D0]">
                              {svcRunning
                                ? `${svc.cpuPercent.toFixed(1)}% · ${svc.memoryMb} MB`
                                : svc.status}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Web UI Protocol & Primary Port Override */}
                <div className="rounded-2xl border border-white/[0.14] bg-black/30 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--md-on-surface)]">
                    <Globe size={14} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                    <span>Web UI Protocol &amp; Launch URL</span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] text-[#9E9FA8]">Protocol</label>
                      <select
                        value={overrideProtocol}
                        onChange={(e) =>
                          setOverrideProtocol(e.target.value === 'https' ? 'https' : 'http')
                        }
                        className="h-9 w-full rounded-xl border border-white/[0.14] bg-white/[0.065] px-3 text-xs text-[#E4E2E6]"
                      >
                        <option value="http">http://</option>
                        <option value="https">https://</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#9E9FA8]">Primary Port</label>
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        value={overridePort}
                        onChange={(e) => setOverridePort(e.target.value)}
                        placeholder="e.g., 8096"
                        className="h-9 w-full rounded-xl border border-white/[0.14] bg-white/[0.065] px-3 font-mono text-xs text-[#E4E2E6]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#9E9FA8]">
                        Custom URL (optional)
                      </label>
                      <input
                        type="url"
                        value={overrideCustomUrl}
                        onChange={(e) => setOverrideCustomUrl(e.target.value)}
                        placeholder="https://app.example.com"
                        className="h-9 w-full rounded-xl border border-white/[0.14] bg-white/[0.065] px-3 font-mono text-xs text-[#E4E2E6]"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={async () => {
                        setBusyAction('override');
                        setFeedback(null);
                        try {
                          await onSaveOverride(app.id, {
                            protocol: overrideProtocol,
                            primaryPort: overridePort ? Number(overridePort) : null,
                            customUrl: overrideCustomUrl.trim(),
                          });
                          setFeedback('Saved Web UI launch URL override.');
                        } catch (err) {
                          setFeedback(
                            err instanceof Error ? err.message : 'Failed to save URL override.',
                          );
                        } finally {
                          setBusyAction(null);
                        }
                      }}
                      className="rounded-full bg-[var(--md-primary-container)] px-4 py-1.5 text-xs font-medium text-[var(--md-on-primary-container)]"
                    >
                      Save Launch Override
                    </button>
                  </div>
                </div>

                {/* Resource Caps: CPU & RAM */}
                <div className="rounded-2xl border border-white/[0.14] bg-black/30 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--md-on-surface)]">
                    <Gauge size={14} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                    <span>Memory &amp; CPU Resource Limits</span>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <div className="mb-1 flex justify-between text-[11px] text-[#C4C6D0]">
                        <span>Memory Limit</span>
                        <span className="font-mono">
                          {memLimitMb > 0 ? `${memLimitMb} MB` : 'Unlimited'}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={16384}
                        step={256}
                        value={memLimitMb}
                        onChange={(e) => setMemLimitMb(Number(e.target.value))}
                        className="w-full accent-[var(--md-primary)]"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-[11px] text-[#C4C6D0]">
                        <span>CPU Core Limit</span>
                        <span className="font-mono">
                          {cpuLimitCores > 0 ? `${cpuLimitCores} cores` : 'Unlimited'}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={16}
                        step={0.5}
                        value={cpuLimitCores}
                        onChange={(e) => setCpuLimitCores(Number(e.target.value))}
                        className="w-full accent-[var(--md-primary)]"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={async () => {
                        setBusyAction('resources');
                        setFeedback(null);
                        try {
                          await onSaveResources(app.id, {
                            memoryLimitMb: memLimitMb > 0 ? memLimitMb : null,
                            cpuLimit: cpuLimitCores > 0 ? cpuLimitCores : null,
                          });
                          setFeedback('Applied live Docker CPU/RAM limits.');
                        } catch (err) {
                          setFeedback(
                            err instanceof Error ? err.message : 'Failed to apply resource caps.',
                          );
                        } finally {
                          setBusyAction(null);
                        }
                      }}
                      className="rounded-full bg-[var(--md-primary-container)] px-4 py-1.5 text-xs font-medium text-[var(--md-on-primary-container)]"
                    >
                      Apply Resource Caps
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                      Port Mappings
                    </h3>
                    {!isRunning && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraftPorts((prev) => [
                            ...prev,
                            { hostPort: 8088, containerPort: 80, protocol: 'tcp' },
                          ])
                        }
                        className="inline-flex h-7 items-center gap-1 rounded-full bg-white/[0.11] px-3 text-[11px] font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19]"
                      >
                        <Plus size={12} aria-hidden="true" />
                        <span>Add Port</span>
                      </button>
                    )}
                  </div>

                  {isRunning ? (
                    <>
                      <p className="text-[11px] text-[var(--md-on-surface-variant)]">
                        Stop this container to edit its port mappings.
                      </p>
                      <div className="overflow-hidden rounded-2xl border border-white/[0.14] bg-black/30">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-white/[0.14] bg-white/[0.055] text-[var(--md-on-surface-variant)]">
                            <tr>
                              <th className="px-4 py-2.5 font-medium">Host Port</th>
                              <th className="px-4 py-2.5 font-medium">Container Port</th>
                              <th className="px-4 py-2.5 font-medium">Protocol</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--md-outline-variant)] font-mono tabular-nums">
                            {app.ports.length === 0 ? (
                              <tr>
                                <td colSpan={3} className="px-4 py-3 text-[#8E9099]">
                                  No published host ports
                                </td>
                              </tr>
                            ) : (
                              app.ports.map((p, idx) => (
                                <tr key={idx} className="text-[var(--md-on-surface)]">
                                  <td className="px-4 py-2.5">{p.hostPort}</td>
                                  <td className="px-4 py-2.5">{p.containerPort}</td>
                                  <td className="px-4 py-2.5 uppercase text-[var(--md-on-surface-variant)]">
                                    {p.protocol}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-3 rounded-2xl border border-white/[0.14] bg-black/30 p-4">
                      <p className="text-[11px] text-[var(--md-on-surface-variant)]">
                        Updates <span className="font-mono">docker-compose.yml</span> and recreates the stopped container so the new bindings apply on next start.
                      </p>
                      {draftPorts.length === 0 ? (
                        <p className="text-xs text-[#8E9099]">No published host ports configured.</p>
                      ) : (
                        <div className="space-y-2">
                          <div className="grid grid-cols-12 gap-2 px-1 text-[10px] font-medium uppercase tracking-wide text-[#9E9FA8]">
                            <span className="col-span-4">Host Port</span>
                            <span className="col-span-4">Container Port</span>
                            <span className="col-span-3">Protocol</span>
                            <span className="col-span-1" />
                          </div>
                          {draftPorts.map((p, idx) => (
                            <div key={idx} className="grid grid-cols-12 items-center gap-2">
                              <input
                                type="number"
                                min={1}
                                max={65535}
                                value={p.hostPort}
                                onChange={(e) =>
                                  setDraftPorts((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, hostPort: Number(e.target.value) || 0 } : row,
                                    ),
                                  )
                                }
                                aria-label={`Edit host port ${idx + 1}`}
                                className="col-span-4 h-9 rounded-xl border border-white/[0.14] bg-white/[0.065] px-3 font-mono text-xs text-[#E4E2E6] [appearance:textfield] focus:border-[var(--md-primary)] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                              />
                              <input
                                type="number"
                                min={1}
                                max={65535}
                                value={p.containerPort}
                                onChange={(e) =>
                                  setDraftPorts((prev) =>
                                    prev.map((row, i) =>
                                      i === idx
                                        ? { ...row, containerPort: Number(e.target.value) || 0 }
                                        : row,
                                    ),
                                  )
                                }
                                aria-label={`Edit container port ${idx + 1}`}
                                className="col-span-4 h-9 rounded-xl border border-white/[0.14] bg-white/[0.065] px-3 font-mono text-xs text-[#E4E2E6] [appearance:textfield] focus:border-[var(--md-primary)] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                              />
                              <select
                                value={p.protocol}
                                onChange={(e) =>
                                  setDraftPorts((prev) =>
                                    prev.map((row, i) =>
                                      i === idx
                                        ? { ...row, protocol: e.target.value === 'udp' ? 'udp' : 'tcp' }
                                        : row,
                                    ),
                                  )
                                }
                                aria-label={`Edit protocol ${idx + 1}`}
                                className="col-span-3 h-9 rounded-xl border border-white/[0.14] bg-white/[0.065] px-2.5 text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                              >
                                <option value="tcp">TCP</option>
                                <option value="udp">UDP</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => setDraftPorts((prev) => prev.filter((_, i) => i !== idx))}
                                aria-label={`Remove port mapping ${idx + 1}`}
                                className="col-span-1 flex h-9 items-center justify-center rounded-xl text-[var(--md-on-surface-variant)] hover:bg-white/[0.14] hover:text-[#FFB4AB]"
                              >
                                <Trash2 size={14} aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          {portsNotice && (
                            <p
                              role="status"
                              className={`text-xs font-medium ${
                                portsNotice.isError ? 'text-[#FFB4AB]' : ''
                              }`}
                              style={portsNotice.isError ? undefined : { color: 'var(--md-primary)' }}
                            >
                              {portsNotice.text}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={async () => {
                            setBusyAction('ports');
                            setFeedback(null);
                            setPortsNotice(null);
                            try {
                              await onSavePorts(app.id, draftPorts);
                              const msg = 'Updated port mappings and recreated stopped container.';
                              setFeedback(msg);
                              setPortsNotice({ text: msg });
                            } catch (err) {
                              const msg =
                                err instanceof Error ? err.message : 'Failed to update port mappings.';
                              setFeedback(msg);
                              setPortsNotice({ text: msg, isError: true });
                            } finally {
                              setBusyAction(null);
                            }
                          }}
                          className="shrink-0 rounded-full bg-[var(--md-primary-container)] px-4 py-1.5 text-xs font-medium text-[var(--md-on-primary-container)] disabled:opacity-50"
                        >
                          {busyAction === 'ports' ? 'Saving Ports...' : 'Save Ports'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                    Environment Variables
                  </h3>
                  <div className="mt-2 overflow-hidden rounded-2xl border border-white/[0.14] bg-black/30">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/[0.14] bg-white/[0.055] text-[var(--md-on-surface-variant)]">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Key</th>
                          <th className="px-4 py-2.5 font-medium">Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--md-outline-variant)] font-mono">
                        {app.env.length === 0 ? (
                          <tr>
                            <td colSpan={2} className="px-4 py-3 text-[#8E9099]">
                              No environment variables configured
                            </td>
                          </tr>
                        ) : (
                          app.env.map((item) => {
                            const isRedacted = Boolean(item.redacted || (item.sensitive && !item.value));
                            const revealed = Boolean(revealedEnvKeys[item.key]);
                            const displayVal = isRedacted
                              ? 'Redacted on server'
                              : item.sensitive && !revealed
                                ? '••••••••••••'
                                : item.value;
                            return (
                              <tr key={item.key} className="text-[var(--md-on-surface)]">
                                <td className="px-4 py-2.5 text-[var(--md-on-surface-variant)]">
                                  {item.key}
                                </td>
                                <td className="px-4 py-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className={`break-all ${isRedacted ? 'italic text-[#9E9FA8]' : ''}`}>
                                      {displayVal}
                                    </span>
                                    {item.sensitive && !isRedacted && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setRevealedEnvKeys((prev) => ({
                                            ...prev,
                                            [item.key]: !prev[item.key],
                                          }))
                                        }
                                        aria-label={`Toggle visibility for ${item.key}`}
                                        className="text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)] shrink-0"
                                      >
                                        {revealed ? <EyeOff size={13} /> : <Eye size={13} />}
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'compose' && (
              <div className="space-y-2">
                <p className="font-mono text-[11px] text-[var(--md-on-surface-variant)]">
                  {app.composePath || `/opt/server-os/apps/${app.slug}/docker-compose.yml`}
                </p>
                <pre className="overflow-auto rounded-2xl border border-white/[0.14] bg-black/30 p-4 font-mono text-[11px] leading-relaxed text-[var(--md-on-surface)]">
                  {app.composeYaml || '# Compose configuration managed externally'}
                </pre>
              </div>
            )}
          </div>
        </aside>
      </div>

      <UninstallConfirmModal
        app={uninstallModalOpen ? app : null}
        isSubmitting={busyAction === 'remove'}
        onClose={() => setUninstallModalOpen(false)}
        onConfirm={async (deleteData) => {
          await handleAction('remove', { deleteData });
        }}
      />
    </>
  );
}
