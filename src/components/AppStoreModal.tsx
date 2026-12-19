import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BrainCircuit,
  Check,
  Cloud,
  Code2,
  Cpu,
  Download,
  Film,
  Gamepad2,
  Globe,
  Home,
  Layers,
  LayoutGrid,
  Loader2,
  Package,
  Search,
  ShieldCheck,
  Star,
  X,
  Zap,
} from 'lucide-react';
import { CURATED_CATEGORIES } from '../data/catalog/types';
import { fetchHostUsedPorts, searchDockerHub } from '../services/serverOsClient';
import {
  AppCatalogTemplate,
  DockerHubResult,
  EnvVarItem,
  GpuMetrics,
  InstalledApp,
  PortMapping,
  StreamProgressEvent,
} from '../types/serverOs';
import { HostUsedPort } from '../utils/composeCustomize';
import {
  buildStructuredComposeYaml,
  formatPullCount,
  inferImageDefaults,
} from '../utils/dockerHub';
import { AppDetailModal } from './AppDetailModal';
import { AppIcon } from './AppIcon';
import { ConfigureInstallModal } from './ConfigureInstallModal';

interface AppStoreModalProps {
  isOpen: boolean;
  catalog: AppCatalogTemplate[];
  installedApps: InstalledApp[];
  hostGpu: GpuMetrics;
  defaultGpuForNewApps?: boolean;
  appsBaseDir?: string;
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

const HUB_PRESETS = ['linuxserver', 'popular', 'ollama', 'postgres', 'uptime-kuma', 'nginx'] as const;
type StoreMode = 'curated' | 'hub' | 'custom';
type QuickFilter = 'all' | 'installed' | 'gpu' | 'multi';

const DEFAULT_CUSTOM_COMPOSE = `services:
  custom-app:
    image: nginx:alpine
    container_name: custom-app
    restart: unless-stopped
    ports:
      - "8088:80"
    volumes:
      - /opt/aetheros/appdata/custom-app/html:/usr/share/nginx/html
`;

function renderCategoryIcon(iconKey: string) {
  switch (iconKey) {
    case 'film':
      return <Film size={15} aria-hidden="true" />;
    case 'download':
      return <Download size={15} aria-hidden="true" />;
    case 'brain':
      return <BrainCircuit size={15} aria-hidden="true" />;
    case 'cloud':
      return <Cloud size={15} aria-hidden="true" />;
    case 'shield':
      return <ShieldCheck size={15} aria-hidden="true" />;
    case 'home':
      return <Home size={15} aria-hidden="true" />;
    case 'gamepad':
      return <Gamepad2 size={15} aria-hidden="true" />;
    default:
      return <LayoutGrid size={15} aria-hidden="true" />;
  }
}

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
    defaultPort: primaryPort,
    defaultProtocol: defaults.defaultProtocol,
    defaultGpuEnabled: defaults.defaultGpuEnabled,
    requiresGpu: defaults.defaultGpuEnabled,
    gpuBenefit: defaults.defaultGpuEnabled
      ? 'Forwards NVIDIA CUDA & /dev/dri hardware devices into this container.'
      : 'Optional host GPU passthrough for compute or hardware encoding.',
    ports: defaults.ports,
    env: defaults.env,
    composeYaml,
    composeTemplate: composeYaml,
  };
}

export function AppStoreModal({
  isOpen,
  catalog,
  installedApps,
  hostGpu,
  defaultGpuForNewApps = true,
  appsBaseDir,
  onClose,
  onInstall,
}: AppStoreModalProps) {
  const [storeMode, setStoreMode] = useState<StoreMode>('curated');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [detailTemplate, setDetailTemplate] = useState<AppCatalogTemplate | null>(null);
  const [hostUsedPorts, setHostUsedPorts] = useState<HostUsedPort[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Custom YAML Tab state
  const [customAppName, setCustomAppName] = useState('Custom Stack');
  const [customAppSlug, setCustomAppSlug] = useState('custom-app');
  const [customWebPort, setCustomWebPort] = useState(8088);
  const [customGpuEnabled, setCustomGpuEnabled] = useState(defaultGpuForNewApps && hostGpu.available);
  const [customRawYaml, setCustomRawYaml] = useState(DEFAULT_CUSTOM_COMPOSE);
  const [installingCustom, setInstallingCustom] = useState(false);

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

  // Refresh host listening ports when App Store opens for accurate port conflict warnings
  useEffect(() => {
    if (!isOpen) return;
    fetchHostUsedPorts()
      .then(setHostUsedPorts)
      .catch(() => {
        // Non-fatal: still check installed container ports locally
      });
  }, [isOpen]);

  const runHubSearch = useCallback(async (rawQuery: string) => {
    const seq = ++searchSeqRef.current;
    setErrorMsg(null);
    setHubSearching(true);
    try {
      const results = await searchDockerHub(rawQuery);
      if (seq !== searchSeqRef.current) return;
      setHubResults(results);
      setHubTemplates(results.map(buildTemplateFromHub));
    } catch (err) {
      if (seq !== searchSeqRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : 'Docker Hub search failed.');
    } finally {
      if (seq === searchSeqRef.current) {
        setHubSearching(false);
      }
    }
  }, []);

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

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: catalog.length };
    for (const cat of CURATED_CATEGORIES) {
      counts[cat.id] = 0;
    }
    for (const app of catalog) {
      counts[app.category] = (counts[app.category] || 0) + 1;
    }
    return counts;
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (quickFilter === 'installed' && !installedSlugs.has(item.slug.toLowerCase())) return false;
      if (quickFilter === 'gpu' && !(item.requiresGpu || item.defaultGpuEnabled)) return false;
      if (quickFilter === 'multi' && !item.isMultiContainer) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.tagline.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.image.toLowerCase().includes(q) ||
        (item.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [catalog, category, quickFilter, search, installedSlugs]);

  if (!isOpen) return null;

  const handleHubSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await runHubSearch(hubQuery.trim() || 'linuxserver');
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
    setInstallingCustom(true);
    try {
      const imageMatch = raw.match(/image:\s*([^\s#]+)/);
      const customTpl: AppCatalogTemplate = {
        id: `custom-${slug}`,
        slug,
        name: customAppName.trim() || slug,
        tagline: 'Custom Docker Compose Stack',
        description: 'User-defined Docker Compose service stack.',
        category: 'Smart Home & Monitoring',
        image: imageMatch ? imageMatch[1] : 'custom/compose',
        webPort: Number(customWebPort) || 8088,
        defaultPort: Number(customWebPort) || 8088,
        defaultGpuEnabled: customGpuEnabled,
        requiresGpu: customGpuEnabled,
        gpuBenefit: 'Applies NVIDIA CUDA & /dev/dri GPU passthrough when enabled.',
        ports: Number(customWebPort)
          ? [{ hostPort: Number(customWebPort), containerPort: Number(customWebPort), protocol: 'tcp' }]
          : [],
        env: [],
        composeYaml: raw,
        composeTemplate: raw,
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
      setInstallingCustom(false);
    }
  };

  const activeCategoryMeta = CURATED_CATEGORIES.find((c) => c.id === category);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-store-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#05080f]/60 p-2.5 backdrop-blur-md sm:p-5"
    >
      <div className="liquid-glass-sheet flex h-[92vh] w-full max-w-[1320px] flex-col overflow-hidden rounded-[28px]">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.14] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="app-store-title"
                className="font-display text-lg font-semibold text-[var(--md-on-surface)] sm:text-xl"
              >
                AetherOS App Store
              </h2>
              <span className="rounded-full bg-white/[0.1] px-2.5 py-0.5 text-[11px] font-medium text-[var(--md-on-surface-variant)]">
                {catalog.length} curated apps
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--md-on-surface-variant)]">
              One-click self-hosted stacks deployed to <span className="font-mono">/opt/aetheros/stacks</span>
              {hostGpu.available ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span style={{ color: 'var(--md-primary)' }}>{hostGpu.model} ready</span>
                </>
              ) : null}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Curated vs Docker Hub vs Custom YAML */}
            <div
              role="group"
              aria-label="App Store source"
              className="flex items-center gap-1 rounded-full border border-white/[0.14] bg-black/30 p-1"
            >
              {(
                [
                  { id: 'curated', label: 'Curated', icon: Package },
                  { id: 'hub', label: 'Docker Hub', icon: Globe },
                  { id: 'custom', label: 'Custom YAML', icon: Code2 },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = storeMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setStoreMode(id)}
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--md-primary-container)',
                            color: 'var(--md-on-primary-container)',
                          }
                        : undefined
                    }
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? ''
                        : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                    }`}
                  >
                    <Icon size={13} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close App Store"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.11] text-[var(--md-on-surface-variant)] transition-colors hover:bg-white/[0.19] hover:text-[var(--md-on-surface)]"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="border-b border-[#FFB4AB]/30 bg-[#3A2326] px-6 py-2.5 text-xs text-[#FFDAD6]">
            {errorMsg}
          </div>
        )}

        {/* BODY: CURATED STORE */}
        {storeMode === 'curated' && (
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {/* Desktop Category Sidebar */}
            <aside className="hidden w-60 shrink-0 flex-col gap-1 overflow-y-auto border-r border-white/[0.12] bg-black/20 p-3.5 lg:flex">
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#8E9099]">
                Categories
              </p>
              <button
                type="button"
                onClick={() => setCategory('All')}
                style={
                  category === 'All'
                    ? {
                        backgroundColor: 'var(--md-primary-container)',
                        color: 'var(--md-on-primary-container)',
                      }
                    : undefined
                }
                className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors ${
                  category === 'All'
                    ? ''
                    : 'text-[var(--md-on-surface-variant)] hover:bg-white/[0.08] hover:text-[var(--md-on-surface)]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <LayoutGrid size={15} />
                  <span className="truncate">All Apps</span>
                </span>
                <span className="rounded-full bg-black/25 px-2 py-0.5 text-[10px]">
                  {categoryCounts.All}
                </span>
              </button>

              {CURATED_CATEGORIES.map((cat) => {
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--md-primary-container)',
                            color: 'var(--md-on-primary-container)',
                          }
                        : undefined
                    }
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors ${
                      active
                        ? ''
                        : 'text-[var(--md-on-surface-variant)] hover:bg-white/[0.08] hover:text-[var(--md-on-surface)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      {renderCategoryIcon(cat.icon)}
                      <span className="truncate">{cat.shortLabel}</span>
                    </span>
                    <span className="rounded-full bg-black/25 px-2 py-0.5 text-[10px]">
                      {categoryCounts[cat.id] || 0}
                    </span>
                  </button>
                );
              })}

              {hostGpu.available && (
                <div className="mt-auto rounded-2xl border border-white/[0.1] bg-white/[0.04] p-3 text-[11px]">
                  <p className="flex items-center gap-1.5 font-semibold text-[#E4E2E6]">
                    <Cpu size={13} style={{ color: 'var(--md-primary)' }} />
                    GPU Ready Host
                  </p>
                  <p className="mt-1 text-[#9E9FA8]">{hostGpu.model}</p>
                </div>
              )}
            </aside>

            {/* Right Content Pane: Search + Quick Filters + Cards */}
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              {/* Mobile Category Pills */}
              <div className="flex gap-1.5 overflow-x-auto border-b border-white/[0.1] px-4 py-2.5 lg:hidden">
                <button
                  type="button"
                  onClick={() => setCategory('All')}
                  style={
                    category === 'All'
                      ? {
                          backgroundColor: 'var(--md-primary-container)',
                          color: 'var(--md-on-primary-container)',
                        }
                      : undefined
                  }
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    category === 'All'
                      ? ''
                      : 'bg-white/[0.08] text-[var(--md-on-surface-variant)]'
                  }`}
                >
                  All ({categoryCounts.All})
                </button>
                {CURATED_CATEGORIES.map((cat) => {
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--md-primary-container)',
                              color: 'var(--md-on-primary-container)',
                            }
                          : undefined
                      }
                      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                        active
                          ? ''
                          : 'bg-white/[0.08] text-[var(--md-on-surface-variant)]'
                      }`}
                    >
                      {cat.shortLabel} ({categoryCounts[cat.id] || 0})
                    </button>
                  );
                })}
              </div>

              {/* Search + Quick Filter Bar */}
              <div className="flex flex-col gap-3 border-b border-white/[0.12] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="relative flex-1 sm:max-w-sm">
                  <Search
                    size={14}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--md-on-surface-variant)]"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search 51 apps (e.g. Jellyfin, Ollama, Immich)..."
                    aria-label="Search App Store catalog"
                    className="h-9 w-full rounded-full border border-white/[0.14] bg-black/30 pl-9 pr-4 text-xs text-[var(--md-on-surface)] placeholder:text-[#8E9099] focus:border-[var(--md-primary)] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'installed', label: 'Installed' },
                      { id: 'gpu', label: 'GPU Accelerated' },
                      { id: 'multi', label: 'Multi-Container' },
                    ] as const
                  ).map((f) => {
                    const active = quickFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setQuickFilter(f.id)}
                        style={
                          active
                            ? {
                                backgroundColor: 'var(--md-secondary-container)',
                                color: 'var(--md-on-secondary-container)',
                              }
                            : undefined
                        }
                        className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          active
                            ? ''
                            : 'border border-white/[0.12] bg-white/[0.04] text-[var(--md-on-surface-variant)] hover:bg-white/[0.1] hover:text-[var(--md-on-surface)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Category Header + Card Grid */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                      {category === 'All' ? 'All Self-Hosted Apps' : category}
                    </h3>
                    <p className="text-xs text-[#9E9FA8]">
                      {activeCategoryMeta
                        ? activeCategoryMeta.description
                        : 'Click any app to inspect details, customize ports or volumes, and deploy in one click.'}
                    </p>
                  </div>
                  <span className="text-xs text-[#8E9099]">
                    Showing {filteredCatalog.length} of {catalog.length}
                  </span>
                </div>

                {filteredCatalog.length === 0 ? (
                  <div className="rounded-3xl border border-white/[0.12] bg-black/25 p-10 text-center">
                    <p className="text-sm font-medium text-[#E4E2E6]">No apps match your filters.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setCategory('All');
                        setQuickFilter('all');
                      }}
                      className="mt-3 rounded-full bg-white/[0.1] px-4 py-1.5 text-xs font-medium text-[#E4E2E6] hover:bg-white/[0.18]"
                    >
                      Clear Filters
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                    {filteredCatalog.map((tpl) => {
                      const isInstalled = installedSlugs.has(tpl.slug.toLowerCase());
                      const isGpu = Boolean(tpl.requiresGpu || tpl.defaultGpuEnabled);
                      return (
                        <article
                          key={tpl.id}
                          onClick={() => setDetailTemplate(tpl)}
                          className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-white/[0.12] bg-white/[0.045] p-4 transition-all hover:border-[var(--md-primary)]/50 hover:bg-white/[0.08]"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex min-w-0 items-center gap-3">
                                <AppIcon
                                  slug={tpl.slug}
                                  category={tpl.category}
                                  icon={tpl.icon}
                                  size="md"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <h4 className="truncate font-display text-sm font-semibold text-[#E4E2E6]">
                                      {tpl.name}
                                    </h4>
                                    {isInstalled && (
                                      <Check
                                        size={13}
                                        className="shrink-0 text-[#A6D5B0]"
                                        aria-label="Installed"
                                      />
                                    )}
                                  </div>
                                  <p className="truncate text-[11px] text-[#9E9FA8]">
                                    {tpl.tagline}
                                  </p>
                                </div>
                              </div>
                            </div>

                            <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[#9E9FA8]">
                              {tpl.description}
                            </p>

                            <div className="mt-3 flex flex-wrap items-center gap-1.5">
                              {isGpu && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--md-primary-container)]/60 px-2 py-0.5 text-[10px] font-medium text-[var(--md-on-primary-container)]">
                                  <Zap size={10} />
                                  GPU Ready
                                </span>
                              )}
                              {tpl.isMultiContainer && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.12] bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#C4C6D0]">
                                  <Layers size={10} />
                                  {tpl.serviceCount || 2} svc
                                </span>
                              )}
                              {tpl.resourceBadge && !isGpu && (
                                <span className="rounded-md border border-white/[0.1] bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-[#9E9FA8]">
                                  {tpl.resourceBadge}
                                </span>
                              )}
                              {(tpl.tags || []).includes('Popular') && (
                                <span className="rounded-md border border-[#F4D58D]/25 bg-[#F4D58D]/10 px-2 py-0.5 text-[10px] font-medium text-[#F4D58D]">
                                  Popular
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-white/[0.09] pt-3">
                            <span className="truncate font-mono text-[11px] text-[#8E9099]">
                              {tpl.webPort ? `:${tpl.webPort}` : 'host net'}
                            </span>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDetailTemplate(tpl);
                              }}
                              style={
                                isInstalled
                                  ? undefined
                                  : {
                                      backgroundColor: 'var(--md-primary)',
                                      color: 'var(--md-on-primary)',
                                    }
                              }
                              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition hover:opacity-90 ${
                                isInstalled
                                  ? 'border border-white/[0.16] bg-white/[0.08] text-[#E4E2E6] hover:bg-white/[0.15]'
                                  : ''
                              }`}
                            >
                              {isInstalled ? (
                                <>
                                  <Check size={12} className="text-[#A6D5B0]" />
                                  Manage
                                </>
                              ) : (
                                <>
                                  <Download size={12} />
                                  Install
                                </>
                              )}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* BODY: DOCKER HUB */}
        {storeMode === 'hub' && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="space-y-2.5 border-b border-white/[0.12] px-5 py-3 sm:px-6">
              <form
                onSubmit={handleHubSearchSubmit}
                className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
              >
                <div className="relative flex-1">
                  <Search
                    size={14}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--md-on-surface-variant)]"
                  />
                  <input
                    type="search"
                    value={hubQuery}
                    onChange={(e) => setHubQuery(e.target.value)}
                    placeholder="Search Docker Hub (e.g., linuxserver, ollama, postgres)..."
                    aria-label="Search Docker Hub images"
                    className="h-10 w-full rounded-full border border-white/[0.14] bg-black/30 pl-10 pr-4 text-xs text-[var(--md-on-surface)] placeholder:text-[#8E9099] focus:border-[var(--md-primary)] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={hubSearching}
                  style={{
                    backgroundColor: 'var(--md-primary)',
                    color: 'var(--md-on-primary)',
                  }}
                  className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-5 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {hubSearching && <Loader2 size={13} className="animate-spin" />}
                  <span>{hubSearching ? 'Searching...' : 'Search Docker Hub'}</span>
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] text-[var(--md-on-surface-variant)]">Quick:</span>
                {HUB_PRESETS.map((preset) => {
                  const active =
                    hubQuery.trim().toLowerCase() === preset ||
                    (!hubQuery.trim() && preset === 'linuxserver');
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setHubQuery(preset)}
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--md-primary-container)',
                              color: 'var(--md-on-primary-container)',
                            }
                          : undefined
                      }
                      className={`rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? ''
                          : 'bg-white/[0.1] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              {hubSearching && hubTemplates.length === 0 ? (
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {[0, 1, 2, 3, 4, 5].map((idx) => (
                    <div
                      key={idx}
                      className="h-40 animate-pulse rounded-2xl border border-white/[0.12] bg-white/[0.04]"
                    />
                  ))}
                </div>
              ) : hubTemplates.length === 0 ? (
                <div className="rounded-3xl border border-white/[0.12] bg-black/25 p-10 text-center text-sm text-[#C4C6D0]">
                  No Docker Hub images matched your query.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {hubTemplates.map((tpl, idx) => {
                    const meta = hubResults[idx];
                    return (
                      <div
                        key={`${meta?.name || tpl.slug}-${idx}`}
                        className="flex flex-col justify-between rounded-2xl border border-white/[0.12] bg-white/[0.045] p-4"
                      >
                        <div>
                          <div className="flex items-start gap-3">
                            <AppIcon slug={tpl.slug} category={tpl.category} size="md" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <h4 className="truncate font-display text-sm font-semibold text-[#E4E2E6]">
                                  {tpl.name}
                                </h4>
                                {meta?.isOfficial && (
                                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#243B2E] px-2 py-0.5 text-[10px] font-medium text-[#A6D5B0]">
                                    <ShieldCheck size={10} />
                                    Official
                                  </span>
                                )}
                              </div>
                              <p className="truncate font-mono text-[11px] text-[#9E9FA8]">
                                {meta?.name}
                              </p>
                              {meta && (
                                <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#9E9FA8]">
                                  <Star size={10} className="text-[#DEC58D]" />
                                  <span>{meta.stars.toLocaleString()}</span>
                                  {meta.pulls > 0 && (
                                    <>
                                      <span>·</span>
                                      <span>{formatPullCount(meta.pulls)}</span>
                                    </>
                                  )}
                                </p>
                              )}
                            </div>
                          </div>
                          <p className="mt-2.5 line-clamp-2 text-xs text-[#9E9FA8]">
                            {tpl.description}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            meta &&
                            setConfigureHubItem({
                              result: meta,
                              gpuEnabled: defaultGpuForNewApps && tpl.defaultGpuEnabled && hostGpu.available,
                            })
                          }
                          style={{
                            backgroundColor: 'var(--md-primary)',
                            color: 'var(--md-on-primary)',
                          }}
                          className="mt-3.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-full text-xs font-semibold hover:opacity-90"
                        >
                          <Download size={13} />
                          Configure &amp; Install
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* BODY: CUSTOM YAML */}
        {storeMode === 'custom' && (
          <form
            onSubmit={handleDeployCustomYaml}
            className="flex flex-1 flex-col gap-4 overflow-y-auto p-5 sm:p-6"
          >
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
                  className="h-10 w-full rounded-2xl border border-white/[0.14] bg-black/30 px-3.5 text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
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
                  className="h-10 w-full rounded-2xl border border-white/[0.14] bg-black/30 px-3.5 font-mono text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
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
                  className="h-10 w-full rounded-2xl border border-white/[0.14] bg-black/30 px-3.5 font-mono text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-white/[0.14] bg-black/30 px-4 py-3">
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
                  customGpuEnabled ? '' : 'border border-white/[0.14] bg-white/[0.11]'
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
                Raw docker-compose.yml (deployed to /opt/aetheros/stacks/{customAppSlug || 'custom-app'}/docker-compose.yml)
              </label>
              <textarea
                id="custom-compose-textarea"
                value={customRawYaml}
                onChange={(e) => setCustomRawYaml(e.target.value)}
                spellCheck={false}
                rows={14}
                className="min-h-[260px] w-full flex-1 rounded-2xl border border-white/[0.14] bg-black/30 p-4 font-mono text-xs leading-relaxed text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-full bg-white/[0.11] px-4 text-xs font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={installingCustom}
                style={{
                  backgroundColor: 'var(--md-primary)',
                  color: 'var(--md-on-primary)',
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {installingCustom ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                <span>{installingCustom ? 'Deploying Stack...' : 'Deploy Custom Stack'}</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {detailTemplate && (
        <AppDetailModal
          template={detailTemplate}
          installedApps={installedApps}
          hostGpu={hostGpu}
          hostUsedPorts={hostUsedPorts}
          defaultGpuForNewApps={defaultGpuForNewApps}
          onClose={() => setDetailTemplate(null)}
          onInstall={onInstall}
        />
      )}

      {configureHubItem && (
        <ConfigureInstallModal
          result={configureHubItem.result}
          initialGpuEnabled={configureHubItem.gpuEnabled}
          hostGpu={hostGpu}
          installedApps={installedApps}
          appsBaseDir={appsBaseDir}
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
