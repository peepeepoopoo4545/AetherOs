import { useEffect, useState } from 'react';
import {
  ExternalLink,
  Eye,
  EyeOff,
  Play,
  RefreshCw,
  RotateCw,
  Square,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { InstalledApp } from '../types/serverOs';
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
}: ContainerDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('logs');
  const [logs, setLogs] = useState<string[]>([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [uninstallModalOpen, setUninstallModalOpen] = useState(false);
  const [revealedEnvKeys, setRevealedEnvKeys] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setUninstallModalOpen(false);
    setFeedback(null);
    if (!app) {
      setLogs([]);
      return;
    }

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
    const timer = window.setInterval(loadLogs, 3500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [app?.id, app?.logs.length, onFetchLogs]);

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
        className="fixed inset-0 z-50 flex justify-end bg-black/75"
      >
        <button
          type="button"
          aria-label="Close container drawer backdrop"
          onClick={onClose}
          className="flex-1 cursor-default"
        />

        <aside className="flex h-full w-full max-w-2xl flex-col rounded-l-3xl border-l border-[var(--md-outline-variant)] bg-[#1E1F25] shadow-2xl">
          {/* Drawer Header */}
          <div className="flex items-start justify-between gap-4 border-b border-[var(--md-outline-variant)] px-5 py-4 sm:px-6">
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
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {app.webUrl && isRunning && (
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
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#282A30] text-[var(--md-on-surface-variant)] hover:bg-[#33353C] hover:text-[var(--md-on-surface)]"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Lifecycle Controls + GPU Passthrough Toggle */}
          <div className="space-y-4 border-b border-[var(--md-outline-variant)] px-5 py-4 sm:px-6">
            {/* GPU Passthrough Row */}
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318] px-4 py-3">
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
                  app.gpuEnabled ? '' : 'bg-[#282A30] border border-[var(--md-outline-variant)]'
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
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#282A30] px-4 text-xs font-medium text-[var(--md-on-surface)] transition-colors hover:bg-[#33353C] disabled:opacity-40 whitespace-nowrap"
                >
                  <Square size={13} aria-hidden="true" />
                  <span>{busyAction === 'stop' ? 'Stopping...' : 'Stop'}</span>
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleAction('restart')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#282A30] px-4 text-xs font-medium text-[var(--md-on-surface)] transition-colors hover:bg-[#33353C] disabled:opacity-40 whitespace-nowrap"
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

            {feedback && (
              <p className="text-xs font-medium" style={{ color: 'var(--md-primary)' }} role="status">
                {feedback}
              </p>
            )}
          </div>

          {/* Inspection Tabs */}
          <div className="flex items-center gap-1.5 border-b border-[var(--md-outline-variant)] px-5 py-2.5 sm:px-6">
            {(
              [
                ['logs', 'Logs'],
                ['config', 'Ports & Env'],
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
                      : 'text-[var(--md-on-surface-variant)] hover:bg-[#282A30] hover:text-[var(--md-on-surface)]'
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
                      const fresh = await onFetchLogs(app.id);
                      setLogs(fresh);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#282A30] px-3 py-1.5 text-xs font-medium text-[var(--md-on-surface)] hover:bg-[#33353C]"
                  >
                    <RefreshCw size={12} aria-hidden="true" />
                    <span>Refresh</span>
                  </button>
                </div>
                <div className="flex-1 overflow-auto rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318] p-4 font-mono text-[11px] leading-relaxed text-[var(--md-on-surface-variant)]">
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
                <div>
                  <h3 className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                    Port Mappings
                  </h3>
                  <div className="mt-2 overflow-hidden rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--md-outline-variant)] bg-[#1A1B20] text-[var(--md-on-surface-variant)]">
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
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                    Environment Variables
                  </h3>
                  <div className="mt-2 overflow-hidden rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--md-outline-variant)] bg-[#1A1B20] text-[var(--md-on-surface-variant)]">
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
                            const revealed = Boolean(revealedEnvKeys[item.key]);
                            const displayVal =
                              item.sensitive && !revealed ? '••••••••••••' : item.value;
                            return (
                              <tr key={item.key} className="text-[var(--md-on-surface)]">
                                <td className="px-4 py-2.5 text-[var(--md-on-surface-variant)]">
                                  {item.key}
                                </td>
                                <td className="px-4 py-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="break-all">{displayVal}</span>
                                    {item.sensitive && (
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
                <pre className="overflow-auto rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318] p-4 font-mono text-[11px] leading-relaxed text-[var(--md-on-surface)]">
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
