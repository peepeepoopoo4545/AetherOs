import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  Cpu,
  Download,
  FolderInput,
  Loader2,
  Network,
  Plus,
  RefreshCw,
  Terminal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { inspectDockerImage } from '../services/serverOsClient';
import {
  AppCatalogTemplate,
  DockerHubResult,
  EnvVarItem,
  GpuMetrics,
  InstalledApp,
  PortMapping,
} from '../types/serverOs';
import { applyGpuPassthrough, sanitizeAppSlug } from '../utils/composeGpu';
import {
  buildStructuredComposeYaml,
  buildVolumeHostSubpath,
  inferImageDefaults,
  isHttpsLikelyPort,
  pickAvailableHostPort,
  VolumeMapping,
} from '../utils/dockerHub';
import { AppIcon } from './AppIcon';

interface ConfigureInstallModalProps {
  result: DockerHubResult;
  initialGpuEnabled?: boolean;
  hostGpu: GpuMetrics;
  installedApps: InstalledApp[];
  appsBaseDir?: string;
  onClose: () => void;
  onDeploy: (params: {
    template: AppCatalogTemplate;
    composeYaml: string;
    gpuEnabled: boolean;
    protocol?: 'http' | 'https';
  }) => Promise<void>;
}

export function ConfigureInstallModal({
  result,
  initialGpuEnabled,
  hostGpu,
  installedApps,
  appsBaseDir = '/opt/server-os/apps',
  onClose,
  onDeploy,
}: ConfigureInstallModalProps) {
  const normalizedAppsBaseDir = useMemo(
    () => (appsBaseDir || '/opt/server-os/apps').replace(/\/+$/, '') || '/opt/server-os/apps',
    [appsBaseDir],
  );
  const defaults = useMemo(
    () => inferImageDefaults(result.name, result.description),
    [result.name, result.description],
  );

  const [image, setImage] = useState(result.name);
  const [appName, setAppName] = useState(defaults.displayName);
  const [containerSlug, setContainerSlug] = useState(defaults.slug);
  const [ports, setPorts] = useState<PortMapping[]>(defaults.ports);
  const [volumes, setVolumes] = useState<VolumeMapping[]>(defaults.volumes);
  const [envVars, setEnvVars] = useState<EnvVarItem[]>(defaults.env);
  const [command, setCommand] = useState('');
  const [networkMode, setNetworkMode] = useState<'bridge' | 'host'>('bridge');
  const [protocol, setProtocol] = useState<'http' | 'https'>(defaults.defaultProtocol);
  const [gpuEnabled, setGpuEnabled] = useState(
    initialGpuEnabled ?? defaults.defaultGpuEnabled,
  );
  const [inspecting, setInspecting] = useState(false);
  const [inspectNote, setInspectNote] = useState<string | null>(null);
  const [showYamlPreview, setShowYamlPreview] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inspectSeqRef = useRef(0);

  const slugResult = useMemo(() => {
    const candidate = containerSlug.trim() || defaults.slug;
    try {
      return { slug: sanitizeAppSlug(candidate), valid: true };
    } catch {
      let fallback = 'custom-app';
      try {
        fallback = sanitizeAppSlug(defaults.slug);
      } catch {
        fallback = 'custom-app';
      }
      return { slug: fallback, valid: false };
    }
  }, [containerSlug, defaults.slug]);
  const safeSlug = slugResult.slug;

  const runInspect = useCallback(
    async (targetImage: string) => {
      const clean = targetImage.trim();
      if (!clean) return;
      const seq = ++inspectSeqRef.current;
      setInspecting(true);
      setInspectNote(null);

      try {
        const meta = await inspectDockerImage(clean);
        if (seq !== inspectSeqRef.current) return;

        const usedHostPorts = new Set<number>([8080]);
        for (const app of installedApps) {
          for (const p of app.ports) {
            if (p.hostPort > 0) usedHostPorts.add(p.hostPort);
          }
        }

        const remappedNotes: string[] = [];
        const notes: string[] = [];

        if (meta.exposedPorts.length > 0) {
          const nextPorts: PortMapping[] = meta.exposedPorts.map((ep) => {
            const chosen = pickAvailableHostPort(ep.port, usedHostPorts);
            usedHostPorts.add(chosen);
            if (chosen !== ep.port) {
              remappedNotes.push(`Host ${ep.port} in use → mapped to ${chosen}`);
            }
            return {
              hostPort: chosen,
              containerPort: ep.port,
              protocol: ep.protocol,
            };
          });
          setPorts(nextPorts);

          const primary = meta.exposedPorts[0];
          if (primary.isHttpsLikely || isHttpsLikelyPort(primary.port)) {
            setProtocol('https');
            notes.push(`Detected HTTPS port ${primary.port} — protocol set to https://`);
          } else {
            setProtocol('http');
          }
        }

        if (meta.volumes.length > 0) {
          const detectedDefaults = inferImageDefaults(clean);
          let activeSlug = safeSlug;
          if (clean !== result.name && containerSlug === defaults.slug) {
            try {
              activeSlug = sanitizeAppSlug(detectedDefaults.slug);
            } catch {
              activeSlug = safeSlug;
            }
          }
          setVolumes((prev) => {
            const nextVolumes: VolumeMapping[] = [];
            const seen = new Set<string>();
            for (const existing of prev) {
              if (existing.hostPath === '/var/run/docker.sock') {
                nextVolumes.push(existing);
                seen.add(existing.containerPath);
              }
            }
            for (const containerPath of meta.volumes) {
              if (seen.has(containerPath)) continue;
              seen.add(containerPath);
              nextVolumes.push({
                hostPath: `${normalizedAppsBaseDir}/${activeSlug}/${buildVolumeHostSubpath(containerPath)}`,
                containerPath,
              });
            }
            return nextVolumes;
          });
        }

        if (remappedNotes.length > 0) {
          notes.push(...remappedNotes);
        }
        if (meta.exposedPorts.length === 0 && meta.volumes.length === 0) {
          notes.push('No exposed ports reported by image registry — using default mappings.');
        } else if (notes.length === 0) {
          notes.push(
            `Detected ${meta.exposedPorts.length} port${meta.exposedPorts.length === 1 ? '' : 's'}${meta.volumes.length > 0 ? ` and ${meta.volumes.length} volume${meta.volumes.length === 1 ? '' : 's'}` : ''} from image metadata.`,
          );
        }
        setInspectNote(notes.join(' · '));
      } catch {
        if (seq === inspectSeqRef.current) {
          setInspectNote('Could not inspect image metadata — review port mappings before deploying.');
        }
      } finally {
        if (seq === inspectSeqRef.current) {
          setInspecting(false);
        }
      }
    },
    [containerSlug, defaults.slug, installedApps, normalizedAppsBaseDir, result.name, safeSlug],
  );

  useEffect(() => {
    void runInspect(result.name);
    // Only auto-inspect once when opening for the selected image
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result.name]);

  const generatedComposeYaml = useMemo(() => {
    const baseYaml = buildStructuredComposeYaml({
      slug: safeSlug,
      image: image.trim() || result.name,
      ports,
      volumes,
      env: envVars,
      command: command.trim() || undefined,
      networkMode,
    });
    return applyGpuPassthrough(baseYaml, gpuEnabled, {
      hasNvidia: hostGpu.hasNvidia,
      hasDri: hostGpu.hasDri,
    });
  }, [safeSlug, image, result.name, ports, volumes, envVars, command, networkMode, gpuEnabled, hostGpu]);

  const handleAddPort = () => {
    setPorts((prev) => [...prev, { hostPort: 8080, containerPort: 80, protocol: 'tcp' }]);
  };

  const handleUpdatePort = (idx: number, patch: Partial<PortMapping>) => {
    setPorts((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
  };

  const handleRemovePort = (idx: number) => {
    setPorts((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddVolume = () => {
    setVolumes((prev) => [
      ...prev,
      { hostPath: `${normalizedAppsBaseDir}/${safeSlug}/data`, containerPath: '/data' },
    ]);
  };

  const handleUpdateVolume = (idx: number, patch: Partial<VolumeMapping>) => {
    setVolumes((prev) => prev.map((v, i) => (i === idx ? { ...v, ...patch } : v)));
  };

  const handleRemoveVolume = (idx: number) => {
    setVolumes((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddEnv = () => {
    setEnvVars((prev) => [...prev, { key: '', value: '' }]);
  };

  const handleUpdateEnv = (idx: number, patch: Partial<EnvVarItem>) => {
    setEnvVars((prev) => prev.map((e, i) => (i === idx ? { ...e, ...patch } : e)));
  };

  const handleRemoveEnv = (idx: number) => {
    setEnvVars((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanImage = image.trim();
    if (!cleanImage) {
      setErrorMsg('Docker image name is required.');
      return;
    }
    if (containerSlug.trim() && !slugResult.valid) {
      setErrorMsg('Container name must include at least one letter or number.');
      return;
    }

    setErrorMsg(null);
    setDeploying(true);
    try {
      const validPorts = ports.filter(
        (p) => Number(p.hostPort) > 0 && Number(p.containerPort) > 0,
      );
      const validEnv = envVars.filter((item) => item.key.trim());
      const primaryPort = validPorts[0]?.hostPort ?? 8080;

      const template: AppCatalogTemplate = {
        id: `hub-${safeSlug}`,
        slug: safeSlug,
        name: appName.trim() || defaults.displayName,
        tagline: result.isOfficial ? 'Docker Official Image' : 'Docker Hub Container',
        description: result.description || `Container image ${cleanImage} from Docker Hub.`,
        category: defaults.category,
        image: cleanImage,
        webPort: primaryPort,
        defaultProtocol: protocol,
        defaultGpuEnabled: gpuEnabled,
        gpuBenefit: gpuEnabled
          ? 'Forwards NVIDIA CUDA & /dev/dri hardware devices into this container.'
          : 'Optional host GPU passthrough for compute or hardware acceleration.',
        ports: validPorts,
        env: validEnv,
        composeYaml: generatedComposeYaml,
      };

      await onDeploy({
        template,
        composeYaml: generatedComposeYaml,
        gpuEnabled,
        protocol,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Container deployment failed.');
    } finally {
      setDeploying(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="configure-install-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#05080f]/52 backdrop-blur-md p-3 sm:p-5"
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl liquid-glass-sheet "
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.14] px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <AppIcon slug={safeSlug} category={defaults.category} size="sm" />
            <div className="min-w-0">
              <h2
                id="configure-install-title"
                className="truncate font-display text-base font-semibold text-[var(--md-on-surface)]"
              >
                Configure &amp; Install
              </h2>
              <p className="truncate font-mono text-xs text-[var(--md-on-surface-variant)]">
                {result.name}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Configure and Install"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.11] text-[var(--md-on-surface-variant)] transition-colors hover:bg-white/[0.19] hover:text-[var(--md-on-surface)]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {errorMsg && (
          <div className="border-b border-[#FFB4AB]/30 bg-[#3A2326] px-6 py-2.5 text-xs text-[#FFDAD6]">
            {errorMsg}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
          {/* Image & Container Identity */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <label
                htmlFor="cfg-docker-image"
                className="mb-1.5 block text-xs font-medium text-[var(--md-on-surface-variant)]"
              >
                Docker Image
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="cfg-docker-image"
                  type="text"
                  value={image}
                  onChange={(e) => setImage(e.target.value)}
                  placeholder="e.g. linuxserver/plex"
                  required
                  className="h-10 flex-1 rounded-2xl border border-white/[0.14] bg-black/30 px-3.5 font-mono text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={inspecting || !image.trim()}
                  onClick={() => void runInspect(image)}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-2xl bg-white/[0.11] px-3.5 text-xs font-medium text-[var(--md-on-surface)] transition-colors hover:bg-white/[0.19] disabled:opacity-50"
                >
                  {inspecting ? (
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw size={13} aria-hidden="true" />
                  )}
                  <span>{inspecting ? 'Detecting...' : 'Detect Ports'}</span>
                </button>
              </div>
              {inspecting && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-[var(--md-primary)]" role="status">
                  <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                  <span>Detecting image ports...</span>
                </p>
              )}
              {!inspecting && inspectNote && (
                <p className="mt-1.5 text-[11px] text-[var(--md-on-surface-variant)]" role="status">
                  {inspectNote}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="cfg-app-name"
                className="mb-1.5 block text-xs font-medium text-[var(--md-on-surface-variant)]"
              >
                Display Name
              </label>
              <input
                id="cfg-app-name"
                type="text"
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                className="h-10 w-full rounded-2xl border border-white/[0.14] bg-black/30 px-3.5 text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-container-slug"
                className="mb-1.5 block text-xs font-medium text-[var(--md-on-surface-variant)]"
              >
                Container Name
              </label>
              <input
                id="cfg-container-slug"
                type="text"
                value={containerSlug}
                onChange={(e) => setContainerSlug(e.target.value)}
                className="h-10 w-full rounded-2xl border border-white/[0.14] bg-black/30 px-3.5 font-mono text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-command"
                className="mb-1.5 block text-xs font-medium text-[var(--md-on-surface-variant)]"
              >
                Startup Command (optional)
              </label>
              <input
                id="cfg-command"
                type="text"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="e.g., tunnel run --token ..."
                className="h-10 w-full rounded-2xl border border-white/[0.14] bg-black/30 px-3.5 font-mono text-xs text-[var(--md-on-surface)] placeholder:text-[#7E808A] focus:border-[var(--md-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-network-mode"
                className="mb-1.5 block text-xs font-medium text-[var(--md-on-surface-variant)]"
              >
                Network Mode
              </label>
              <select
                id="cfg-network-mode"
                value={networkMode}
                onChange={(e) => setNetworkMode(e.target.value === 'host' ? 'host' : 'bridge')}
                className="h-10 w-full rounded-2xl border border-white/[0.14] bg-black/30 px-3.5 text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
              >
                <option value="bridge">Bridge (Mapped Ports)</option>
                <option value="host">Host Network</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="cfg-webui-protocol"
                className="mb-1.5 block text-xs font-medium text-[var(--md-on-surface-variant)]"
              >
                Web UI Protocol
              </label>
              <select
                id="cfg-webui-protocol"
                value={protocol}
                onChange={(e) => setProtocol(e.target.value === 'https' ? 'https' : 'http')}
                className="h-10 w-full rounded-2xl border border-white/[0.14] bg-black/30 px-3.5 text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
              >
                <option value="http">http://</option>
                <option value="https">https://</option>
              </select>
            </div>
          </div>

          {/* GPU Acceleration Switch */}
          <div className="flex items-center justify-between gap-4 rounded-3xl border border-white/[0.14] bg-black/30 p-4">
            <div className="flex items-start gap-3">
              <div
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-white/[0.11]"
                style={{ color: gpuEnabled ? 'var(--md-primary)' : '#8E9099' }}
              >
                <Zap size={16} aria-hidden="true" />
              </div>
              <div>
                <label
                  htmlFor="cfg-gpu-toggle"
                  className="cursor-pointer text-sm font-medium text-[var(--md-on-surface)]"
                >
                  Enable GPU Acceleration
                </label>
                <p className="mt-0.5 text-xs text-[var(--md-on-surface-variant)]">
                  {hostGpu.available
                    ? `Injects ${hostGpu.model} & /dev/dri reservations into Docker Compose.`
                    : 'Configures NVIDIA & /dev/dri device passthrough when GPU hardware is present.'}
                </p>
              </div>
            </div>

            <button
              id="cfg-gpu-toggle"
              type="button"
              role="switch"
              aria-checked={gpuEnabled}
              aria-label="Enable GPU Acceleration"
              onClick={() => setGpuEnabled((v) => !v)}
              style={gpuEnabled ? { backgroundColor: 'var(--md-primary)' } : undefined}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                gpuEnabled
                  ? ''
                  : 'border border-white/[0.14] bg-white/[0.11]'
              }`}
            >
              <span
                style={gpuEnabled ? { backgroundColor: 'var(--md-on-primary)' } : undefined}
                className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                  gpuEnabled ? 'translate-x-6' : 'translate-x-1 bg-[#8E9099]'
                }`}
              />
            </button>
          </div>

          {/* Ports Section */}
          <section className="space-y-2.5 rounded-3xl border border-white/[0.14] bg-black/30 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--md-on-surface)]">
                <Network size={14} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                <span>Port Mappings</span>
              </div>
              <button
                type="button"
                onClick={handleAddPort}
                className="inline-flex h-7 items-center gap-1 rounded-full bg-white/[0.11] px-3 text-[11px] font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19]"
              >
                <Plus size={12} aria-hidden="true" />
                <span>Add Port</span>
              </button>
            </div>

            {networkMode === 'host' ? (
              <p className="rounded-xl bg-white/[0.065] px-3 py-2 text-xs text-[#C4C6D0]">
                Using <span className="font-mono text-[#E4E2E6]">network_mode: host</span> — container shares the host IP and ports directly, so port mappings are omitted.
              </p>
            ) : ports.length === 0 ? (
              <p className="text-xs text-[var(--md-on-surface-variant)]">No published ports configured.</p>
            ) : (
              <div className="space-y-2">
                {ports.map((p, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={p.hostPort}
                      onChange={(e) =>
                        handleUpdatePort(idx, { hostPort: Number(e.target.value) || 0 })
                      }
                      aria-label={`Host port ${idx + 1}`}
                      placeholder="Host"
                      className="col-span-4 h-9 rounded-xl border border-white/[0.14] bg-white/[0.065] px-3 font-mono text-xs text-[var(--md-on-surface)] [appearance:textfield] focus:border-[var(--md-primary)] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={p.containerPort}
                      onChange={(e) =>
                        handleUpdatePort(idx, { containerPort: Number(e.target.value) || 0 })
                      }
                      aria-label={`Container port ${idx + 1}`}
                      placeholder="Container"
                      className="col-span-4 h-9 rounded-xl border border-white/[0.14] bg-white/[0.065] px-3 font-mono text-xs text-[var(--md-on-surface)] [appearance:textfield] focus:border-[var(--md-primary)] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    <select
                      value={p.protocol}
                      onChange={(e) =>
                        handleUpdatePort(idx, { protocol: e.target.value === 'udp' ? 'udp' : 'tcp' })
                      }
                      aria-label={`Protocol ${idx + 1}`}
                      className="col-span-3 h-9 rounded-xl border border-white/[0.14] bg-white/[0.065] px-2.5 text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
                    >
                      <option value="tcp">TCP</option>
                      <option value="udp">UDP</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleRemovePort(idx)}
                      aria-label={`Remove port ${idx + 1}`}
                      className="col-span-1 flex h-9 items-center justify-center rounded-xl text-[var(--md-on-surface-variant)] hover:bg-white/[0.14] hover:text-[#FFB4AB]"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Volumes Section */}
          <section className="space-y-2.5 rounded-3xl border border-white/[0.14] bg-black/30 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--md-on-surface)]">
                <FolderInput size={14} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                <span>Volume Mounts</span>
              </div>
              <button
                type="button"
                onClick={handleAddVolume}
                className="inline-flex h-7 items-center gap-1 rounded-full bg-white/[0.11] px-3 text-[11px] font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19]"
              >
                <Plus size={12} aria-hidden="true" />
                <span>Add Volume</span>
              </button>
            </div>

            {volumes.length === 0 ? (
              <p className="text-xs text-[var(--md-on-surface-variant)]">No volume mounts configured.</p>
            ) : (
              <div className="space-y-2">
                {volumes.map((v, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <input
                      type="text"
                      value={v.hostPath}
                      onChange={(e) => handleUpdateVolume(idx, { hostPath: e.target.value })}
                      aria-label={`Host path ${idx + 1}`}
                      placeholder={`${normalizedAppsBaseDir}/...`}
                      className="col-span-6 h-9 rounded-xl border border-white/[0.14] bg-white/[0.065] px-3 font-mono text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={v.containerPath}
                      onChange={(e) => handleUpdateVolume(idx, { containerPath: e.target.value })}
                      aria-label={`Container path ${idx + 1}`}
                      placeholder="/config"
                      className="col-span-5 h-9 rounded-xl border border-white/[0.14] bg-white/[0.065] px-3 font-mono text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveVolume(idx)}
                      aria-label={`Remove volume ${idx + 1}`}
                      className="col-span-1 flex h-9 items-center justify-center rounded-xl text-[var(--md-on-surface-variant)] hover:bg-white/[0.14] hover:text-[#FFB4AB]"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Environment Variables Section */}
          <section className="space-y-2.5 rounded-3xl border border-white/[0.14] bg-black/30 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--md-on-surface)]">
                <Terminal size={14} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                <span>Environment Variables</span>
              </div>
              <button
                type="button"
                onClick={handleAddEnv}
                className="inline-flex h-7 items-center gap-1 rounded-full bg-white/[0.11] px-3 text-[11px] font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19]"
              >
                <Plus size={12} aria-hidden="true" />
                <span>Add Variable</span>
              </button>
            </div>

            {envVars.length === 0 ? (
              <p className="text-xs text-[var(--md-on-surface-variant)]">No environment variables configured.</p>
            ) : (
              <div className="space-y-2">
                {envVars.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <input
                      type="text"
                      value={item.key}
                      onChange={(e) => handleUpdateEnv(idx, { key: e.target.value })}
                      aria-label={`Env key ${idx + 1}`}
                      placeholder="KEY"
                      className="col-span-5 h-9 rounded-xl border border-white/[0.14] bg-white/[0.065] px-3 font-mono text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={item.value}
                      onChange={(e) => handleUpdateEnv(idx, { value: e.target.value })}
                      aria-label={`Env value ${idx + 1}`}
                      placeholder="VALUE"
                      className="col-span-6 h-9 rounded-xl border border-white/[0.14] bg-white/[0.065] px-3 font-mono text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveEnv(idx)}
                      aria-label={`Remove variable ${idx + 1}`}
                      className="col-span-1 flex h-9 items-center justify-center rounded-xl text-[var(--md-on-surface-variant)] hover:bg-white/[0.14] hover:text-[#FFB4AB]"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Collapsible Compose YAML Preview */}
          <div className="rounded-3xl border border-white/[0.14] bg-black/30 p-4">
            <button
              type="button"
              onClick={() => setShowYamlPreview((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-medium text-[var(--md-on-surface)]"
            >
              <span className="inline-flex items-center gap-2">
                <Code2 size={14} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                <span>Generated docker-compose.yml</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--md-on-surface-variant)]">
                <Cpu size={12} aria-hidden="true" />
                <span>{showYamlPreview ? 'Hide YAML' : 'Preview YAML'}</span>
              </span>
            </button>

            {showYamlPreview && (
              <pre className="mt-3 max-h-52 overflow-auto rounded-2xl border border-white/[0.14] bg-white/[0.055] p-3 font-mono text-[11px] leading-relaxed text-[var(--md-on-surface)]">
                {generatedComposeYaml}
              </pre>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-white/[0.14] px-5 py-4 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-full bg-white/[0.11] px-4 text-xs font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={deploying}
            style={{
              backgroundColor: 'var(--md-primary)',
              color: 'var(--md-on-primary)',
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
          >
            <Download size={14} aria-hidden="true" />
            <span>{deploying ? 'Deploying Container...' : 'Deploy Container'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
