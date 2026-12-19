import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Cpu,
  Download,
  FolderOpen,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Terminal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  AppCatalogTemplate,
  EnvVarItem,
  GpuMetrics,
  InstalledApp,
  PortMapping,
  StreamProgressEvent,
  VolumeMapping,
} from '../types/serverOs';
import {
  applyCustomizationsToCompose,
  findPortConflicts,
  HostUsedPort,
  listComposeServiceNames,
} from '../utils/composeCustomize';
import { AppIcon } from './AppIcon';

interface AppDetailModalProps {
  template: AppCatalogTemplate;
  installedApps: InstalledApp[];
  hostGpu: GpuMetrics;
  hostUsedPorts: HostUsedPort[];
  defaultGpuForNewApps: boolean;
  onClose: () => void;
  onInstall: (params: {
    template: AppCatalogTemplate;
    composeYaml: string;
    gpuEnabled: boolean;
    protocol?: 'http' | 'https';
    webPort?: number | null;
    ports?: PortMapping[];
    env?: EnvVarItem[];
    onProgress?: (ev: StreamProgressEvent) => void;
  }) => Promise<void>;
}

export function AppDetailModal({
  template,
  installedApps,
  hostGpu,
  hostUsedPorts,
  defaultGpuForNewApps,
  onClose,
  onInstall,
}: AppDetailModalProps) {
  const isInstalled = installedApps.some((a) => a.slug.toLowerCase() === template.slug.toLowerCase());
  const requiresGpu = Boolean(template.requiresGpu ?? template.defaultGpuEnabled);
  const hasHostGpu = Boolean(hostGpu.available || hostGpu.hasNvidia || hostGpu.hasDri);

  const [gpuEnabled, setGpuEnabled] = useState<boolean>(
    requiresGpu ? (hasHostGpu || defaultGpuForNewApps) : false,
  );
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [showRawYaml, setShowRawYaml] = useState(false);
  const [rawYamlOverride, setRawYamlOverride] = useState<string | null>(null);

  const [ports, setPorts] = useState<PortMapping[]>(() =>
    (template.ports || []).map((p) => ({ ...p })),
  );
  const [volumes, setVolumes] = useState<VolumeMapping[]>(() =>
    (template.volumes || []).map((v) => ({ ...v })),
  );
  const [env, setEnv] = useState<EnvVarItem[]>(() =>
    (template.env || []).map((e) => ({ ...e })),
  );

  const [installing, setInstalling] = useState(false);
  const [progressLines, setProgressLines] = useState<string[]>([]);
  const [installError, setInstallError] = useState<string | null>(null);
  const [installDone, setInstallDone] = useState(false);

  useEffect(() => {
    setGpuEnabled(requiresGpu ? (hasHostGpu || defaultGpuForNewApps) : false);
    setPorts((template.ports || []).map((p) => ({ ...p })));
    setVolumes((template.volumes || []).map((v) => ({ ...v })));
    setEnv((template.env || []).map((e) => ({ ...e })));
    setRawYamlOverride(null);
    setShowRawYaml(false);
    setCustomizeOpen(false);
    setProgressLines([]);
    setInstallError(null);
    setInstallDone(false);
  }, [template, requiresGpu, hasHostGpu, defaultGpuForNewApps]);

  const gpuCapabilities = useMemo(
    () => ({
      hasNvidia: hostGpu.hasNvidia,
      hasDri: hostGpu.hasDri,
    }),
    [hostGpu.hasNvidia, hostGpu.hasDri],
  );

  const generatedCompose = useMemo(() => {
    if (rawYamlOverride !== null) return rawYamlOverride;
    try {
      return applyCustomizationsToCompose({
        baseYaml: template.composeTemplate || template.composeYaml,
        ports,
        volumes,
        env,
        gpuEnabled,
        gpuCapabilities,
      });
    } catch {
      return template.composeTemplate || template.composeYaml;
    }
  }, [rawYamlOverride, template, ports, volumes, env, gpuEnabled, gpuCapabilities]);

  const portConflicts = useMemo(
    () => findPortConflicts(ports, installedApps, hostUsedPorts, template.slug),
    [ports, installedApps, hostUsedPorts, template.slug],
  );

  const services = useMemo(() => listComposeServiceNames(generatedCompose), [generatedCompose]);

  const primaryHostPort = ports[0]?.hostPort ?? template.defaultPort ?? template.webPort;

  const handleInstall = async () => {
    if (installing) return;
    setInstallError(null);
    setInstallDone(false);
    setInstalling(true);
    setProgressLines([`Starting deployment for ${template.name}...`]);
    try {
      await onInstall({
        template,
        composeYaml: generatedCompose,
        gpuEnabled,
        protocol: template.defaultProtocol,
        webPort: primaryHostPort || null,
        ports,
        env,
        onProgress: (ev) => {
          if (ev.message) {
            setProgressLines((prev) => [...prev.slice(-30), ev.message]);
          }
        },
      });
      setInstallDone(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Installation failed.';
      setInstallError(msg);
      setProgressLines((prev) => [...prev.slice(-30), `Error: ${msg}`]);
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-detail-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#04070e]/75 p-3 backdrop-blur-md sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget && !installing) onClose();
      }}
    >
      <div className="ui-step-in flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] border border-white/[0.18] bg-[#111520]/96 shadow-[0_32px_90px_-20px_rgba(0,0,0,0.9)] backdrop-blur-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.12] px-5 py-4 sm:px-6 sm:py-5">
          <div className="flex min-w-0 items-start gap-4">
            <AppIcon
              slug={template.slug}
              category={template.category}
              icon={template.icon}
              size="lg"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="app-detail-title"
                  className="font-display text-xl font-semibold tracking-tight text-[#E4E2E6]"
                >
                  {template.name}
                </h2>
                {isInstalled && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#213328] px-2.5 py-0.5 text-[11px] font-medium text-[#A6D5B0]">
                    <Check size={12} />
                    Installed
                  </span>
                )}
                {template.resourceBadge && (
                  <span className="rounded-full border border-white/[0.14] bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-medium text-[#C4C6D0]">
                    {template.resourceBadge}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-sm text-[#9E9FA8]">{template.tagline}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[#9E9FA8]">
                <span className="font-mono text-[#C4C6D0]">{template.image}</span>
                <span>·</span>
                <span>{template.category}</span>
                {services.length > 1 && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 text-[var(--md-primary)]">
                      <Layers size={11} />
                      {services.length} containers
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={installing}
            onClick={onClose}
            aria-label="Close app details"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.1] text-[#C4C6D0] hover:bg-white/[0.18] hover:text-[#E4E2E6] disabled:opacity-40"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          {/* Overview */}
          <p className="text-sm leading-relaxed text-[#C4C6D0]">{template.description}</p>

          {/* Key Metadata Strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/[0.12] bg-white/[0.05] p-3.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#9E9FA8]">
                Web Port
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-[#E4E2E6]">
                {primaryHostPort ? `${primaryHostPort} (${template.defaultProtocol === 'https' ? 'HTTPS' : 'HTTP'})` : 'Host Network'}
              </p>
            </div>
            <div className="rounded-2xl border border-white/[0.12] bg-white/[0.05] p-3.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#9E9FA8]">
                Stack Location
              </p>
              <p className="mt-1 truncate font-mono text-xs font-medium text-[#E4E2E6]">
                /opt/aetheros/stacks/{template.slug}
              </p>
            </div>
            <div className="rounded-2xl border border-white/[0.12] bg-white/[0.05] p-3.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#9E9FA8]">
                Services
              </p>
              <p className="mt-1 truncate text-xs font-medium text-[#E4E2E6]">
                {services.length > 0 ? services.join(', ') : template.slug}
              </p>
            </div>
          </div>

          {/* Storage Paths Summary */}
          {volumes.length > 0 && (
            <div className="rounded-2xl border border-white/[0.12] bg-white/[0.04] p-4">
              <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
                <FolderOpen size={13} />
                Default Storage Paths
              </p>
              <div className="space-y-1.5">
                {volumes.map((v, idx) => (
                  <div
                    key={`${v.containerPath}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/25 px-3 py-2 font-mono text-[11px]"
                  >
                    <span className="truncate text-[#E4E2E6]">{v.hostPath}</span>
                    <span className="text-[#8E9099]">
                      → {v.containerPath}
                      {v.readOnly ? ' (ro)' : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Hardware-Aware GPU Passthrough Toggle */}
          <div
            className={`rounded-2xl border p-4 transition-colors ${
              requiresGpu && hostGpu.hasNvidia
                ? 'border-[var(--md-primary)]/45 bg-[var(--md-primary-container)]/18'
                : 'border-white/[0.12] bg-white/[0.045]'
            }`}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Zap
                    size={15}
                    style={{ color: gpuEnabled ? 'var(--md-primary)' : '#8E9099' }}
                  />
                  <p className="text-sm font-semibold text-[#E4E2E6]">
                    GPU Hardware Passthrough
                  </p>
                  {requiresGpu && hostGpu.hasNvidia && (
                    <span className="rounded-full bg-[var(--md-primary-container)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--md-on-primary-container)]">
                      NVIDIA Recommended
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[#9E9FA8]">
                  {template.gpuBenefit}{' '}
                  {hostGpu.available ? (
                    <span className="text-[#C4C6D0]">
                      Detected: {hostGpu.model}
                      {hostGpu.hasNvidia ? ' (NVIDIA Container Toolkit flags injected)' : ' (/dev/dri)'}
                    </span>
                  ) : (
                    <span>CPU-only host detected — NVIDIA runtime flags will be skipped safely.</span>
                  )}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={gpuEnabled}
                aria-label="Toggle GPU Hardware Passthrough"
                onClick={() => {
                  setRawYamlOverride(null);
                  setGpuEnabled((prev) => !prev);
                }}
                style={gpuEnabled ? { backgroundColor: 'var(--md-primary)' } : undefined}
                className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full transition-colors ${
                  gpuEnabled ? '' : 'border border-white/[0.18] bg-white/[0.12]'
                }`}
              >
                <span
                  style={gpuEnabled ? { backgroundColor: 'var(--md-on-primary)' } : undefined}
                  className={`inline-block h-5 w-5 rounded-full transition-transform ${
                    gpuEnabled ? 'translate-x-7' : 'translate-x-1 bg-[#9E9FA8]'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Automatic Port Conflict Warning */}
          {portConflicts.length > 0 && (
            <div
              role="alert"
              className="rounded-2xl border border-[#F4D58D]/45 bg-[#332B19]/80 p-4 text-xs text-[#FCE7B2]"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[#F4D58D]" />
                <div className="space-y-1">
                  <p className="font-semibold text-[#FFE9B0]">
                    Port Conflict Detected
                  </p>
                  {portConflicts.map((c) => (
                    <p key={`${c.port}/${c.protocol}`}>
                      Host port <span className="font-mono font-semibold">{c.port}/{c.protocol}</span> is already in use by{' '}
                      <strong>{c.source}</strong> ({c.kind === 'container' ? 'installed container' : 'system service'}). Open{' '}
                      <strong>Advanced / Customize Before Install</strong> below to remap it.
                    </p>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Advanced / Customize Before Install Accordion */}
          <div className="overflow-hidden rounded-2xl border border-white/[0.14] bg-black/25">
            <button
              type="button"
              onClick={() => setCustomizeOpen((prev) => !prev)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-xs font-semibold text-[#E4E2E6] hover:bg-white/[0.04]"
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal size={14} style={{ color: 'var(--md-primary)' }} />
                Advanced / Customize Before Install
              </span>
              {customizeOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {customizeOpen && (
              <div className="space-y-5 border-t border-white/[0.1] p-4">
                {/* Editable Ports */}
                {ports.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9E9FA8]">
                      Host Port Mappings
                    </p>
                    <div className="space-y-2">
                      {ports.map((p, idx) => {
                        const hasConflict = portConflicts.some(
                          (c) => c.port === Number(p.hostPort) && c.protocol === p.protocol,
                        );
                        return (
                          <div
                            key={`${p.containerPort}-${p.protocol}-${idx}`}
                            className="flex flex-wrap items-center gap-2"
                          >
                            <input
                              type="number"
                              min={1}
                              max={65535}
                              aria-label={`Host port for container port ${p.containerPort}`}
                              value={p.hostPort}
                              onChange={(e) => {
                                setRawYamlOverride(null);
                                const val = Number(e.target.value);
                                setPorts((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, hostPort: val } : item,
                                  ),
                                );
                              }}
                              className={`h-9 w-28 rounded-xl border bg-[#0d111a] px-3 font-mono text-xs text-[#E4E2E6] focus:outline-none ${
                                hasConflict
                                  ? 'border-[#F4D58D] focus:border-[#F4D58D]'
                                  : 'border-white/[0.14] focus:border-[var(--md-primary)]'
                              }`}
                            />
                            <span className="font-mono text-xs text-[#8E9099]">
                              → {p.containerPort}/{p.protocol}
                            </span>
                            {hasConflict && (
                              <span className="text-[11px] font-medium text-[#F4D58D]">
                                In use
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Editable Volumes */}
                {volumes.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9E9FA8]">
                      Volume Host Paths
                    </p>
                    <div className="space-y-2">
                      {volumes.map((v, idx) => (
                        <div
                          key={`${v.containerPath}-${idx}`}
                          className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center"
                        >
                          <input
                            type="text"
                            aria-label={`Host path for ${v.containerPath}`}
                            value={v.hostPath}
                            onChange={(e) => {
                              setRawYamlOverride(null);
                              const val = e.target.value;
                              setVolumes((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, hostPath: val } : item,
                                ),
                              );
                            }}
                            className="h-9 rounded-xl border border-white/[0.14] bg-[#0d111a] px-3 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none sm:col-span-8"
                          />
                          <span className="truncate font-mono text-[11px] text-[#8E9099] sm:col-span-4">
                            → {v.containerPath}
                            {v.readOnly ? ':ro' : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Editable Environment Variables */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9E9FA8]">
                      Environment Variables
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setRawYamlOverride(null);
                        setEnv((prev) => [...prev, { key: '', value: '' }]);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-[#E4E2E6] hover:bg-white/[0.15]"
                    >
                      <Plus size={12} />
                      Add Var
                    </button>
                  </div>
                  <div className="space-y-2">
                    {env.map((item, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="KEY"
                          value={item.key}
                          onChange={(e) => {
                            setRawYamlOverride(null);
                            const val = e.target.value;
                            setEnv((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, key: val } : row)),
                            );
                          }}
                          className="h-9 w-1/3 rounded-xl border border-white/[0.14] bg-[#0d111a] px-3 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                        />
                        <input
                          type={item.sensitive ? 'password' : 'text'}
                          placeholder="value"
                          value={item.value}
                          onChange={(e) => {
                            setRawYamlOverride(null);
                            const val = e.target.value;
                            setEnv((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, value: val } : row)),
                            );
                          }}
                          className="h-9 flex-1 rounded-xl border border-white/[0.14] bg-[#0d111a] px-3 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                        />
                        <button
                          type="button"
                          aria-label={`Remove ${item.key || 'variable'}`}
                          onClick={() => {
                            setRawYamlOverride(null);
                            setEnv((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] text-[#9E9FA8] hover:bg-[#3A2326] hover:text-[#FFB4AB]"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Compose YAML Toggle */}
                <div className="border-t border-white/[0.08] pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowRawYaml((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--md-primary)] hover:underline"
                    >
                      <Code2 size={13} />
                      {showRawYaml ? 'Hide docker-compose.yml' : 'View / Edit docker-compose.yml'}
                    </button>
                    {rawYamlOverride !== null && (
                      <button
                        type="button"
                        onClick={() => setRawYamlOverride(null)}
                        className="inline-flex items-center gap-1 text-[11px] text-[#9E9FA8] hover:text-[#E4E2E6]"
                      >
                        <RotateCcw size={11} />
                        Reset YAML
                      </button>
                    )}
                  </div>
                  {showRawYaml && (
                    <textarea
                      value={generatedCompose}
                      onChange={(e) => setRawYamlOverride(e.target.value)}
                      spellCheck={false}
                      rows={12}
                      className="mt-2.5 w-full rounded-xl border border-white/[0.14] bg-[#080b12] p-3 font-mono text-[11px] leading-relaxed text-[#C4C6D0] focus:border-[var(--md-primary)] focus:outline-none"
                    />
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Live Install Stream Progress Console */}
          {(installing || progressLines.length > 0) && (
            <div className="overflow-hidden rounded-2xl border border-white/[0.12] bg-[#080b12]">
              <div className="flex items-center justify-between border-b border-white/[0.08] px-3.5 py-2 text-[11px] text-[#9E9FA8]">
                <span className="inline-flex items-center gap-1.5">
                  {installing ? (
                    <Loader2 size={12} className="animate-spin text-[var(--md-primary)]" />
                  ) : installDone ? (
                    <Check size={12} className="text-[#A6D5B0]" />
                  ) : (
                    <Terminal size={12} />
                  )}
                  {installing
                    ? `Deploying ${template.name}…`
                    : installDone
                      ? 'Deployment Complete'
                      : 'Deployment Log'}
                </span>
                <span className="font-mono text-[10px]">
                  <Cpu size={10} className="mr-1 inline" />
                  docker compose up -d
                </span>
              </div>
              <div className="max-h-36 space-y-1 overflow-y-auto p-3 font-mono text-[11px] text-[#C4C6D0]">
                {progressLines.map((line, idx) => (
                  <div key={idx} className={line.startsWith('Error:') ? 'text-[#FFB4AB]' : ''}>
                    {line}
                  </div>
                ))}
              </div>
            </div>
          )}

          {installError && (
            <div
              role="alert"
              className="rounded-2xl border border-[#FFB4AB]/35 bg-[#3A2326] px-4 py-3 text-xs text-[#FFDAD6]"
            >
              {installError}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.12] bg-[#0d111a]/80 px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-1.5">
            {(template.tags || []).slice(0, 4).map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-white/[0.1] bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#C4C6D0]"
              >
                {tag}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={installing}
              onClick={onClose}
              className="h-10 rounded-full border border-white/[0.14] px-5 text-xs font-medium text-[#C4C6D0] hover:bg-white/[0.1] disabled:opacity-40"
            >
              {installDone ? 'Close' : 'Cancel'}
            </button>
            {installDone ? (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-[#213328] px-5 text-xs font-semibold text-[#A6D5B0]"
              >
                <Check size={14} />
                Done
              </button>
            ) : (
              <button
                type="button"
                disabled={installing}
                onClick={handleInstall}
                style={{
                  backgroundColor: 'var(--md-primary)',
                  color: 'var(--md-on-primary)',
                }}
                className="inline-flex h-10 items-center gap-2 rounded-full px-6 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
              >
                {installing ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Download size={14} />
                )}
                <span>
                  {installing
                    ? 'Deploying…'
                    : isInstalled
                      ? `Reinstall ${template.name}`
                      : `Install ${template.name}`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
