import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Cpu,
  Download,
  Globe,
  Loader2,
  Package,
  Search,
  ShieldCheck,
  Star,
  X,
  Zap,
} from 'lucide-react';
import { searchDockerHub } from '../services/serverOsClient';
import {
  AppCatalogTemplate,
  DockerHubResult,
  GpuMetrics,
  InstalledApp,
} from '../types/serverOs';
import { applyGpuPassthrough } from '../utils/composeGpu';
import {
  buildStructuredComposeYaml,
  formatPullCount,
  inferImageDefaults,
} from '../utils/dockerHub';
import { AppIcon } from './AppIcon';
import { ConfigureInstallModal } from './ConfigureInstallModal';

interface AppStoreModalProps {
  isOpen: boolean;
  catalog: AppCatalogTemplate[];
  installedApps: InstalledApp[];
  hostGpu: GpuMetrics;
  defaultGpuForNewApps?: boolean;
  onClose: () => void;
  onInstall: (params: {
    template: AppCatalogTemplate;
    composeYaml: string;
    gpuEnabled: boolean;
    protocol?: 'http' | 'https';
  }) => Promise<void>;
}

const CATEGORIES = ['All', 'Media', 'AI & ML', 'Cloud', 'Network', 'Utilities'] as const;
const HUB_PRESETS = ['linuxserver', 'popular', 'ollama', 'postgres', 'uptime-kuma', 'nginx'] as const;
type StoreMode = 'curated' | 'hub' | 'custom';

const DEFAULT_CUSTOM_COMPOSE = `services:
  custom-app:
    image: nginx:alpine
    container_name: custom-app
    restart: unless-stopped
    ports:
      - "8088:80"
    volumes:
      - ./data:/usr/share/nginx/html
`;

function buildTemplateFromHub(result: DockerHubResult): AppCatalogTemplate {
  const defaults = inferImageDefaults(result.name, result.description);
  const primaryPort = defaults.ports[0]?.hostPort ?? 8088;
  const composeYaml = buildStructuredComposeYaml({
    slug: defaults.slug,
    image: result.name,
    ports: defaults.ports,
    volumes: defaults.volumes,
    env: defaults.env,
  });

  return {
    id: `hub-${defaults.slug}`,
    slug: defaults.slug,
    name: defaults.displayName,
    tagline: result.isOfficial ? 'Docker Official Image' : 'Docker Hub Community Image',
    description: result.description || `Container image ${result.name} from Docker Hub.`,
    category: defaults.category,
    image: result.name,
    webPort: primaryPort,
    defaultProtocol: defaults.defaultProtocol,
    defaultGpuEnabled: defaults.defaultGpuEnabled,
    gpuBenefit: defaults.defaultGpuEnabled
      ? 'Forwards NVIDIA CUDA & /dev/dri hardware devices into this container.'
      : 'Optional host GPU passthrough for compute or hardware encoding.',
    ports: defaults.ports,
    env: defaults.env,
    composeYaml,
  };
}

export function AppStoreModal({
  isOpen,
  catalog,
  installedApps,
  hostGpu,
  defaultGpuForNewApps = true,
  onClose,
  onInstall,
}: AppStoreModalProps) {
  const [storeMode, setStoreMode] = useState<StoreMode>('curated');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [selectedSlug, setSelectedSlug] = useState<string>(catalog[0]?.slug || 'jellyfin');
  const [gpuOverrides, setGpuOverrides] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const item of catalog) {
      initial[item.slug] = defaultGpuForNewApps ? item.defaultGpuEnabled : false;
    }
    return initial;
  });
  const [customComposeBySlug, setCustomComposeBySlug] = useState<Record<string, string>>({});
  const [installingSlug, setInstallingSlug] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Custom YAML Tab state
  const [customAppName, setCustomAppName] = useState('Custom Stack');
  const [customAppSlug, setCustomAppSlug] = useState('custom-app');
  const [customWebPort, setCustomWebPort] = useState(8088);
  const [customGpuEnabled, setCustomGpuEnabled] = useState(defaultGpuForNewApps);
  const [customRawYaml, setCustomRawYaml] = useState(DEFAULT_CUSTOM_COMPOSE);

  // Docker Hub search state
  const [hubQuery, setHubQuery] = useState('');
  const [hubResults, setHubResults] = useState<DockerHubResult[]>([]);
  const [hubTemplates, setHubTemplates] = useState<AppCatalogTemplate[]>([]);
  const [hubSearching, setHubSearching] = useState(false);
  const [configureHubItem, setConfigureHubItem] = useState<{
    result: DockerHubResult;
    gpuEnabled: boolean;
  } | null>(null);

  const searchSeqRef = useRef(0);
  const hubInitializedRef = useRef(false);

  const runHubSearch = useCallback(async (rawQuery: string) => {
    const seq = ++searchSeqRef.current;
    setErrorMsg(null);
    setHubSearching(true);
    try {
      const results = await searchDockerHub(rawQuery);
      if (seq !== searchSeqRef.current) return;
      setHubResults(results);
      const templates = results.map(buildTemplateFromHub);
      setHubTemplates(templates);
      if (templates[0]) {
        setSelectedSlug(templates[0].slug);
      }
    } catch (err) {
      if (seq !== searchSeqRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : 'Docker Hub search failed.');
    } finally {
      if (seq === searchSeqRef.current) {
        setHubSearching(false);
      }
    }
  }, []);

  // Automatically load Docker Hub defaults when switching to Docker Hub tab, and debounce live typing (300ms)
  useEffect(() => {
    if (!isOpen || storeMode !== 'hub') return;

    const trimmed = hubQuery.trim();
    if (!hubInitializedRef.current) {
      hubInitializedRef.current = true;
      void runHubSearch(trimmed || 'linuxserver');
      return;
    }

    const timer = setTimeout(() => {
      void runHubSearch(trimmed || 'linuxserver');
    }, 300);

    return () => clearTimeout(timer);
  }, [isOpen, storeMode, hubQuery, runHubSearch]);

  const installedSlugs = useMemo(
    () => new Set(installedApps.map((a) => a.slug.toLowerCase())),
    [installedApps],
  );

  const filteredCatalog = useMemo(() => {
    return catalog.filter((item) => {
      const matchesCat = category === 'All' || item.category === category;
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.tagline.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [catalog, category, search]);

  if (!isOpen) return null;

  const activeList = storeMode === 'curated' ? filteredCatalog : hubTemplates;
  const allKnownTemplates = [...catalog, ...hubTemplates];
  const selectedTemplate =
    allKnownTemplates.find((c) => c.slug === selectedSlug) || activeList[0] || catalog[0];

  const getGpuEnabledFor = (template: AppCatalogTemplate) =>
    gpuOverrides[template.slug] ?? template.defaultGpuEnabled;

  const getEffectiveCompose = (template: AppCatalogTemplate) => {
    const base = customComposeBySlug[template.slug] ?? template.composeYaml;
    const gpuOn = getGpuEnabledFor(template);
    try {
      return applyGpuPassthrough(base, gpuOn, {
        hasNvidia: hostGpu.hasNvidia || !hostGpu.hasDri,
        hasDri: hostGpu.hasDri,
      });
    } catch {
      return base;
    }
  };

  const handleToggleGpu = (slug: string, currentVal: boolean) => {
    setGpuOverrides((prev) => ({
      ...prev,
      [slug]: !currentVal,
    }));
  };

  const handleHubSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await runHubSearch(hubQuery.trim() || 'linuxserver');
  };

  const handleInstallClick = async (template: AppCatalogTemplate, hubMeta?: DockerHubResult) => {
    if (hubMeta) {
      setConfigureHubItem({
        result: hubMeta,
        gpuEnabled: defaultGpuForNewApps ? getGpuEnabledFor(template) : false,
      });
      return;
    }

    setErrorMsg(null);
    setInstallingSlug(template.slug);
    try {
      const gpuEnabled = getGpuEnabledFor(template);
      const composeYaml = getEffectiveCompose(template);
      await onInstall({
        template,
        composeYaml,
        gpuEnabled,
        protocol: template.defaultProtocol,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Installation failed.');
    } finally {
      setInstallingSlug(null);
    }
  };

  const handleDeployCustomYaml = async (e: FormEvent) => {
    e.preventDefault();
    const slug = customAppSlug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'custom-stack';
    const raw = customRawYaml.trim();
    if (!raw || !raw.includes('services:')) {
      setErrorMsg('Custom docker-compose.yml must include a valid "services:" definition.');
      return;
    }
    setErrorMsg(null);
    setInstallingSlug(slug);
    try {
      const imageMatch = raw.match(/image:\s*([^\s#]+)/);
      const customTpl: AppCatalogTemplate = {
        id: `custom-${slug}`,
        slug,
        name: customAppName.trim() || slug,
        tagline: 'Custom Docker Compose Stack',
        description: 'User-defined Docker Compose service stack.',
        category: 'Utilities',
        image: imageMatch ? imageMatch[1] : 'custom/compose',
        webPort: Number(customWebPort) || 8088,
        defaultGpuEnabled: customGpuEnabled,
        gpuBenefit: 'Applies NVIDIA CUDA & /dev/dri GPU passthrough when enabled.',
        ports: Number(customWebPort)
          ? [{ hostPort: Number(customWebPort), containerPort: Number(customWebPort), protocol: 'tcp' }]
          : [],
        env: [],
        composeYaml: raw,
      };
      await onInstall({
        template: customTpl,
        composeYaml: raw,
        gpuEnabled: customGpuEnabled,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Custom YAML deployment failed.');
    } finally {
      setInstallingSlug(null);
    }
  };

  const activeCompose = selectedTemplate ? getEffectiveCompose(selectedTemplate) : '';
  const activeGpuOn = selectedTemplate ? getGpuEnabledFor(selectedTemplate) : false;
  const selectedHubMeta =
    storeMode === 'hub' && selectedTemplate
      ? hubResults[hubTemplates.findIndex((t) => t.slug === selectedTemplate.slug)]
      : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-store-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5"
    >
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-[var(--md-outline-variant)] bg-[#1E1F25] shadow-2xl">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--md-outline-variant)] px-5 py-4 sm:px-6">
          <div>
            <h2
              id="app-store-title"
              className="font-display text-lg font-semibold text-[var(--md-on-surface)]"
            >
              One-Click App Store
            </h2>
            <p className="text-xs text-[var(--md-on-surface-variant)]">
              Deploy curated stacks or search Docker Hub with automatic host GPU passthrough
              {hostGpu.available ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span style={{ color: 'var(--md-primary)' }}>{hostGpu.model} detected</span>
                </>
              ) : null}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {/* Curated vs Docker Hub Segmented Switch */}
            <div
              role="group"
              aria-label="App Store source"
              className="flex items-center gap-1 rounded-full border border-[var(--md-outline-variant)] bg-[#121318] p-1"
            >
              <button
                type="button"
                onClick={() => {
                  setStoreMode('curated');
                  if (catalog[0]) setSelectedSlug(catalog[0].slug);
                }}
                style={
                  storeMode === 'curated'
                    ? {
                        backgroundColor: 'var(--md-primary-container)',
                        color: 'var(--md-on-primary-container)',
                      }
                    : undefined
                }
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  storeMode === 'curated'
                    ? ''
                    : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                }`}
              >
                <Package size={13} aria-hidden="true" />
                <span>Curated Stacks</span>
              </button>
              <button
                type="button"
                onClick={() => setStoreMode('hub')}
                style={
                  storeMode === 'hub'
                    ? {
                        backgroundColor: 'var(--md-primary-container)',
                        color: 'var(--md-on-primary-container)',
                      }
                    : undefined
                }
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  storeMode === 'hub'
                    ? ''
                    : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                }`}
              >
                <Globe size={13} aria-hidden="true" />
                <span>Docker Hub</span>
              </button>
              <button
                type="button"
                onClick={() => setStoreMode('custom')}
                style={
                  storeMode === 'custom'
                    ? {
                        backgroundColor: 'var(--md-primary-container)',
                        color: 'var(--md-on-primary-container)',
                      }
                    : undefined
                }
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  storeMode === 'custom'
                    ? ''
                    : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                }`}
              >
                <Code2 size={13} aria-hidden="true" />
                <span>Custom YAML</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close App Store"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#282A30] text-[var(--md-on-surface-variant)] transition-colors hover:bg-[#33353C] hover:text-[var(--md-on-surface)]"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Search + Filter Strip */}
        {storeMode === 'curated' ? (
          <div className="flex flex-col gap-3 border-b border-[var(--md-outline-variant)] px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--md-primary-container)',
                            color: 'var(--md-on-primary-container)',
                          }
                        : undefined
                    }
                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? ''
                        : 'text-[var(--md-on-surface-variant)] hover:bg-[#282A30] hover:text-[var(--md-on-surface)]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                size={14}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--md-on-surface-variant)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search curated catalog..."
                aria-label="Search App Store catalog"
                className="h-9 w-full rounded-full border border-[var(--md-outline-variant)] bg-[#121318] pl-9 pr-4 text-xs text-[var(--md-on-surface)] placeholder:text-[#8E9099] focus:border-[var(--md-primary)] focus:outline-none"
              />
            </div>
          </div>
        ) : storeMode === 'hub' ? (
          <div className="space-y-2.5 border-b border-[var(--md-outline-variant)] px-5 py-3 sm:px-6">
            <form
              onSubmit={handleHubSearchSubmit}
              className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
            >
              <div className="relative flex-1">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--md-on-surface-variant)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={hubQuery}
                  onChange={(e) => setHubQuery(e.target.value)}
                  placeholder="Search Docker Hub (e.g., linuxserver, ollama, postgres, uptime-kuma)..."
                  aria-label="Search Docker Hub images"
                  className="h-10 w-full rounded-full border border-[var(--md-outline-variant)] bg-[#121318] pl-10 pr-4 text-xs text-[var(--md-on-surface)] placeholder:text-[#8E9099] focus:border-[var(--md-primary)] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={hubSearching}
                style={{
                  backgroundColor: 'var(--md-primary)',
                  color: 'var(--md-on-primary)',
                }}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-5 text-xs font-semibold hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
              >
                {hubSearching && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
                <span>{hubSearching ? 'Searching...' : 'Search Docker Hub'}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] text-[var(--md-on-surface-variant)]">Quick:</span>
              {HUB_PRESETS.map((preset) => {
                const isActivePreset =
                  hubQuery.trim().toLowerCase() === preset ||
                  (!hubQuery.trim() && preset === 'linuxserver');
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setHubQuery(preset)}
                    style={
                      isActivePreset
                        ? {
                            backgroundColor: 'var(--md-primary-container)',
                            color: 'var(--md-on-primary-container)',
                          }
                        : undefined
                    }
                    className={`rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                      isActivePreset
                        ? ''
                        : 'bg-[#282A30] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {errorMsg && (
          <div className="border-b border-[#FFB4AB]/30 bg-[#3A2326] px-6 py-2.5 text-xs text-[#FFDAD6]">
            {errorMsg}
          </div>
        )}

        {/* Main Body: Custom YAML Editor OR Two-Column Split */}
        {storeMode === 'custom' ? (
          <form onSubmit={handleDeployCustomYaml} className="flex flex-1 flex-col gap-4 overflow-y-auto p-5 sm:p-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--md-on-surface-variant)]">
                  App Display Name
                </label>
                <input
                  type="text"
                  required
                  value={customAppName}
                  onChange={(e) => setCustomAppName(e.target.value)}
                  className="h-10 w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318] px-3.5 text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--md-on-surface-variant)]">
                  Stack Folder Slug
                </label>
                <input
                  type="text"
                  required
                  value={customAppSlug}
                  onChange={(e) => setCustomAppSlug(e.target.value)}
                  className="h-10 w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318] px-3.5 font-mono text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--md-on-surface-variant)]">
                  Primary Web Port
                </label>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={customWebPort}
                  onChange={(e) => setCustomWebPort(Number(e.target.value))}
                  className="h-10 w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318] px-3.5 font-mono text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318] px-4 py-3">
              <div>
                <span className="text-xs font-semibold text-[var(--md-on-surface)]">
                  Inject Host GPU Passthrough
                </span>
                <p className="text-[11px] text-[var(--md-on-surface-variant)]">
                  Automatically merges NVIDIA CUDA &amp; /dev/dri reservations into your pasted YAML before deploying.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={customGpuEnabled}
                onClick={() => setCustomGpuEnabled((v) => !v)}
                style={customGpuEnabled ? { backgroundColor: 'var(--md-primary)' } : undefined}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  customGpuEnabled ? '' : 'border border-[var(--md-outline-variant)] bg-[#282A30]'
                }`}
              >
                <span
                  style={customGpuEnabled ? { backgroundColor: 'var(--md-on-primary)' } : undefined}
                  className={`inline-block h-5 w-5 rounded-full transition-transform ${
                    customGpuEnabled ? 'translate-x-6' : 'translate-x-1 bg-[#8E9099]'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-1 flex-col">
              <label
                htmlFor="custom-compose-textarea"
                className="mb-1.5 text-xs font-medium text-[var(--md-on-surface-variant)]"
              >
                Raw docker-compose.yml
              </label>
              <textarea
                id="custom-compose-textarea"
                value={customRawYaml}
                onChange={(e) => setCustomRawYaml(e.target.value)}
                spellCheck={false}
                rows={14}
                className="min-h-[260px] w-full flex-1 rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318] p-4 font-mono text-xs leading-relaxed text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-full bg-[#282A30] px-4 text-xs font-medium text-[var(--md-on-surface)] hover:bg-[#33353C]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={installingSlug !== null}
                style={{
                  backgroundColor: 'var(--md-primary)',
                  color: 'var(--md-on-primary)',
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                <Download size={14} aria-hidden="true" />
                <span>{installingSlug ? 'Deploying Stack...' : 'Deploy Custom Stack'}</span>
              </button>
            </div>
          </form>
        ) : (
        <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
          {/* Left: App Catalog Grid */}
          <div className="space-y-3 p-5 sm:p-6 lg:col-span-7 lg:overflow-y-auto">
            {storeMode === 'hub' && hubSearching && activeList.length === 0 ? (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-44 animate-pulse rounded-3xl border border-[var(--md-outline-variant)] bg-[#121318]"
                  />
                ))}
              </div>
            ) : activeList.length === 0 ? (
              <div className="rounded-3xl border border-[var(--md-outline-variant)] bg-[#121318] p-8 text-center">
                <p className="text-sm text-[var(--md-on-surface)]">No apps match your search.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {activeList.map((tpl, idx) => {
                  const isInstalled = installedSlugs.has(tpl.slug);
                  const isSelected = selectedTemplate?.slug === tpl.slug;
                  const gpuOn = getGpuEnabledFor(tpl);
                  const isInstalling = installingSlug === tpl.slug;
                  const hubMeta = storeMode === 'hub' ? hubResults[idx] : undefined;

                  return (
                    <div
                      key={`${tpl.id}-${idx}`}
                      style={
                        isSelected
                          ? { borderColor: 'var(--md-primary)' }
                          : undefined
                      }
                      className={`flex flex-col justify-between rounded-3xl border p-4 transition-colors ${
                        isSelected
                          ? 'bg-[#282A30]'
                          : 'border-[var(--md-outline-variant)] bg-[#121318] hover:bg-[#1A1B20]'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedSlug(tpl.slug)}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            <AppIcon slug={tpl.slug} category={tpl.category} size="sm" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <h3 className="truncate font-display text-sm font-semibold text-[var(--md-on-surface)]">
                                  {tpl.name}
                                </h3>
                                {hubMeta?.isOfficial && (
                                  <span
                                    title="Docker Official Image"
                                    className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#243B2E] px-2 py-0.5 text-[10px] font-medium text-[#A6D5B0]"
                                  >
                                    <ShieldCheck size={10} aria-hidden="true" />
                                    Official
                                  </span>
                                )}
                                {isInstalled && (
                                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#A6D5B0]">
                                    <Check size={11} aria-hidden="true" />
                                    Installed
                                  </span>
                                )}
                              </div>
                              {hubMeta ? (
                                <div className="mt-0.5 space-y-0.5 text-[11px] text-[var(--md-on-surface-variant)]">
                                  <p className="truncate font-mono">{hubMeta.name}</p>
                                  <p className="flex items-center gap-1.5">
                                    <Star size={10} className="inline shrink-0 text-[#DEC58D]" />
                                    <span>{hubMeta.stars.toLocaleString()}</span>
                                    {hubMeta.pulls > 0 && (
                                      <>
                                        <span>·</span>
                                        <span>{formatPullCount(hubMeta.pulls)}</span>
                                      </>
                                    )}
                                  </p>
                                </div>
                              ) : (
                                <p className="truncate text-[11px] text-[var(--md-on-surface-variant)]">
                                  {tpl.category} · Port {tpl.webPort}
                                </p>
                              )}
                            </div>
                          </button>
                        </div>

                        <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[var(--md-on-surface-variant)]">
                          {tpl.description}
                        </p>
                      </div>

                      <div className="mt-3.5 space-y-3 border-t border-[var(--md-outline-variant)] pt-3">
                        {/* Per-App Enable GPU Acceleration Switch */}
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`store-gpu-${tpl.slug}-${idx}`}
                            className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--md-on-surface)]"
                          >
                            <Zap
                              size={13}
                              style={{ color: gpuOn ? 'var(--md-primary)' : '#8E9099' }}
                              aria-hidden="true"
                            />
                            <span>Enable GPU Acceleration</span>
                          </label>

                          <button
                            id={`store-gpu-${tpl.slug}-${idx}`}
                            type="button"
                            role="switch"
                            aria-checked={gpuOn}
                            aria-label={`Enable GPU Acceleration for ${tpl.name}`}
                            onClick={() => {
                              setSelectedSlug(tpl.slug);
                              handleToggleGpu(tpl.slug, gpuOn);
                            }}
                            style={
                              gpuOn ? { backgroundColor: 'var(--md-primary)' } : undefined
                            }
                            className={`relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                              gpuOn
                                ? ''
                                : 'border border-[var(--md-outline-variant)] bg-[#282A30]'
                            }`}
                          >
                            <span
                              style={
                                gpuOn ? { backgroundColor: 'var(--md-on-primary)' } : undefined
                              }
                              className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                                gpuOn ? 'translate-x-5' : 'translate-x-1 bg-[#8E9099]'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedSlug(tpl.slug)}
                            className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#282A30] px-3 text-xs font-medium text-[var(--md-on-surface)] hover:bg-[#33353C] whitespace-nowrap"
                          >
                            <Code2 size={13} aria-hidden="true" />
                            <span>Compose YAML</span>
                          </button>

                          <button
                            type="button"
                            disabled={installingSlug !== null}
                            onClick={() => handleInstallClick(tpl, hubMeta)}
                            style={{
                              backgroundColor: 'var(--md-primary)',
                              color: 'var(--md-on-primary)',
                            }}
                            className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                          >
                            <Download size={13} aria-hidden="true" />
                            <span>
                              {isInstalling
                                ? 'Installing...'
                                : isInstalled
                                  ? 'Reinstall'
                                  : 'Install'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Selected App Compose & GPU Inspector */}
          {selectedTemplate && (
            <div className="flex flex-col border-t border-[var(--md-outline-variant)] bg-[#1A1B20] p-5 sm:p-6 lg:col-span-5 lg:border-l lg:border-t-0">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <AppIcon
                    slug={selectedTemplate.slug}
                    category={selectedTemplate.category}
                    size="sm"
                  />
                  <div>
                    <h3 className="font-display text-sm font-semibold text-[var(--md-on-surface)]">
                      {selectedTemplate.name} Compose Stack
                    </h3>
                    <p className="font-mono text-[11px] text-[var(--md-on-surface-variant)]">
                      /opt/server-os/apps/{selectedTemplate.slug}/docker-compose.yml
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-3 rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318] p-3.5 text-xs text-[var(--md-on-surface-variant)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--md-on-surface)]">
                    <Cpu size={14} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                    <span>GPU Passthrough: {activeGpuOn ? 'Enabled' : 'Disabled'}</span>
                  </span>
                  <span className="font-mono text-[11px]">
                    {activeGpuOn ? 'nvidia + /dev/dri' : 'CPU only'}
                  </span>
                </div>
                <p className="mt-1 text-[11px]">{selectedTemplate.gpuBenefit}</p>
              </div>

              <div className="mt-3 flex flex-1 flex-col">
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="store-compose-editor"
                    className="text-xs font-medium text-[var(--md-on-surface-variant)]"
                  >
                    docker-compose.yml
                  </label>
                  {customComposeBySlug[selectedTemplate.slug] && (
                    <button
                      type="button"
                      onClick={() =>
                        setCustomComposeBySlug((prev) => {
                          const next = { ...prev };
                          delete next[selectedTemplate.slug];
                          return next;
                        })
                      }
                      style={{ color: 'var(--md-primary)' }}
                      className="text-[11px] hover:underline"
                    >
                      Reset Template
                    </button>
                  )}
                </div>
                <textarea
                  id="store-compose-editor"
                  value={activeCompose}
                  onChange={(e) =>
                    setCustomComposeBySlug((prev) => ({
                      ...prev,
                      [selectedTemplate.slug]: e.target.value,
                    }))
                  }
                  spellCheck={false}
                  rows={16}
                  className="min-h-[320px] w-full flex-1 rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318] p-3.5 font-mono text-[11px] leading-relaxed text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
                />
              </div>

              <div className="mt-4 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 rounded-full bg-[#282A30] px-4 text-xs font-medium text-[var(--md-on-surface)] hover:bg-[#33353C]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={installingSlug !== null}
                  onClick={() => handleInstallClick(selectedTemplate, selectedHubMeta)}
                  style={{
                    backgroundColor: 'var(--md-primary)',
                    color: 'var(--md-on-primary)',
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  <Download size={14} aria-hidden="true" />
                  <span>
                    {installingSlug === selectedTemplate.slug
                      ? 'Deploying Container...'
                      : selectedHubMeta
                        ? `Configure & Install ${selectedTemplate.name}`
                        : `Install ${selectedTemplate.name}`}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
        )}
      </div>

      {configureHubItem && (
        <ConfigureInstallModal
          result={configureHubItem.result}
          initialGpuEnabled={configureHubItem.gpuEnabled}
          hostGpu={hostGpu}
          installedApps={installedApps}
          onClose={() => setConfigureHubItem(null)}
          onDeploy={async (params) => {
            await onInstall(params);
            setConfigureHubItem(null);
            onClose();
          }}
        />
      )}
    </div>
  );
}
