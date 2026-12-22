import { useCallback, useEffect, useState } from 'react';
import { AppFilterMode, AppLauncherGrid } from './components/AppLauncherGrid';
import { AppStoreModal } from './components/AppStoreModal';
import { AuthModal } from './components/AuthModal';
import { BentoDashboard } from './components/BentoDashboard';
import { BottomDock } from './components/BottomDock';
import { ButtonClickEffects } from './components/ButtonClickEffects';
import { CommandCenterDashboard } from './components/CommandCenterDashboard';
import { ContainerDrawer } from './components/ContainerDrawer';
import { DesktopWorkspace } from './components/desktop/DesktopWorkspace';
import { FileExplorerModal } from './components/FileExplorerModal';
import { MinimalDashboard } from './components/MinimalDashboard';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PowerConfirmModal } from './components/PowerConfirmModal';
import { SetupWizard } from './components/SetupWizard';
import { SettingsTabKey, SystemSettingsModal } from './components/SystemSettingsModal';
import { SystemUpdateModal } from './components/SystemUpdateModal';
import { TelemetryGrid } from './components/TelemetryGrid';
import { TerminalModal } from './components/TerminalModal';
import { TerminalOpsDashboard } from './components/TerminalOpsDashboard';
import { TopStatusBar } from './components/TopStatusBar';
import { WebUiPreviewModal } from './components/WebUiPreviewModal';
import { WhatsNewModal } from './components/WhatsNewModal';
import { INITIAL_MOCK_APPS, INITIAL_MOCK_STATS } from './data/appCatalog';
import { CURRENT_APP_VERSION } from './data/changelog';
import {
  acknowledgeWhatsNew,
  createAppBackup,
  fetchAppFolders,
  fetchAppLogs,
  fetchAuthStatus,
  fetchDrives,
  fetchInstalledApps,
  fetchSystemSettings,
  fetchSystemStats,
  fetchSystemVersion,
  fetchWhatsNewState,
  getCatalogTemplates,
  installAppFromStore,
  IS_MOCK_MODE,
  loginAdmin,
  logoutAdmin,
  performAppAction,
  saveAppFolders,
  saveAppOverride,
  saveAppearanceAccent,
  saveAppearanceAnimations,
  saveAppearanceUiStyle,
  saveAppResourceLimits,
  setAuthToken,
  setupAdminPassword,
  toggleAppGpu,
  touchSession,
  triggerSystemAction,
  updateAppContainer,
  updateAppPorts,
} from './services/serverOsClient';
import { applyMaterialAccent, MATERIAL_ACCENTS } from './theme/materialYou';
import { applyUiStyle, UI_STYLES } from './theme/uiStyles';
import {
  AppCatalogTemplate,
  AppFolder,
  AppOverride,
  AuthStatus,
  InstalledApp,
  MaterialAccentKey,
  PortMapping,
  SetupCompleteResponse,
  StreamProgressEvent,
  SystemSettingsData,
  SystemStats,
  SystemVersionInfo,
  UiStyleKey,
  WhatsNewState,
} from './types/serverOs';
import { loadFoldersFromStorage, normalizeFolders, saveFoldersToStorage } from './utils/appFolders';
import { shouldShowWhatsNew } from './utils/releaseNotes';

const WALLPAPER_URL = '/src/assets/images/liquid_glass_wallpaper_1797634119845.jpg';
const ACCENT_STORAGE_KEY = 'aetheros-material-accent';
const UI_STYLE_STORAGE_KEY = 'aetheros-ui-style';
const ANIMATIONS_STORAGE_KEY = 'aetheros-animations';

function getInitialAnimationsEnabled(): boolean {
  try {
    return window.localStorage.getItem(ANIMATIONS_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

function getInitialAccent(): MaterialAccentKey {
  try {
    const saved = window.localStorage.getItem(ACCENT_STORAGE_KEY) as MaterialAccentKey | null;
    if (saved && saved in MATERIAL_ACCENTS) return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'lavender';
}

function getInitialUiStyle(): UiStyleKey {
  try {
    const saved = window.localStorage.getItem(UI_STYLE_STORAGE_KEY) as UiStyleKey | null;
    if (saved && saved in UI_STYLES) return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'liquid-glass';
}

export default function App() {
  const [accentKey, setAccentKey] = useState<MaterialAccentKey>(getInitialAccent);
  const [uiStyle, setUiStyle] = useState<UiStyleKey>(getInitialUiStyle);
  const [animationsEnabled, setAnimationsEnabled] = useState<boolean>(getInitialAnimationsEnabled);
  const [stats, setStats] = useState<SystemStats>(INITIAL_MOCK_STATS);
  const [apps, setApps] = useState<InstalledApp[]>(IS_MOCK_MODE ? INITIAL_MOCK_APPS : []);
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    requiresAuth: !IS_MOCK_MODE,
    requiresSetup: false,
    authenticated: IS_MOCK_MODE,
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [setupPreviewOpen, setSetupPreviewOpen] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(!IS_MOCK_MODE);
  const [apiError, setApiError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<AppFilterMode>('all');
  const [appFolders, setAppFolders] = useState<AppFolder[]>(() => loadFoldersFromStorage());
  const [storeOpen, setStoreOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabKey>('general');
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [terminalState, setTerminalState] = useState<{
    open: boolean;
    mode: 'host' | 'container';
    containerId?: string;
    containerName?: string;
  }>({ open: false, mode: 'host' });

  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [powerAction, setPowerAction] = useState<'reboot' | 'shutdown' | null>(null);
  const [webUiPreviewApp, setWebUiPreviewApp] = useState<InstalledApp | null>(null);
  const [wallpaperFailed, setWallpaperFailed] = useState(false);

  const [versionInfo, setVersionInfo] = useState<SystemVersionInfo | null>(null);
  const [whatsNewState, setWhatsNewState] = useState<WhatsNewState>({
    appVersion: CURRENT_APP_VERSION,
    previousVersion: '',
    lastSeenVersion: CURRENT_APP_VERSION,
    justUpdated: false,
    updatedAt: '',
  });
  const [whatsNewOpen, setWhatsNewOpen] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('whatsnew') === '1';
    } catch {
      return false;
    }
  });
  const [defaultGpuForNewApps, setDefaultGpuForNewApps] = useState(true);
  const [autoLockMinutes, setAutoLockMinutes] = useState(0);
  const [appsBaseDir, setAppsBaseDir] = useState('/opt/server-os/apps');

  const catalog = getCatalogTemplates();

  useEffect(() => {
    applyMaterialAccent(accentKey);
    try {
      window.localStorage.setItem(ACCENT_STORAGE_KEY, accentKey);
    } catch {
      // Ignore storage write errors
    }
  }, [accentKey]);

  useEffect(() => {
    applyUiStyle(uiStyle);
    try {
      window.localStorage.setItem(UI_STYLE_STORAGE_KEY, uiStyle);
    } catch {
      // Ignore storage write errors
    }
  }, [uiStyle]);

  useEffect(() => {
    document.documentElement.dataset.animations = animationsEnabled ? 'on' : 'off';
    try {
      window.localStorage.setItem(ANIMATIONS_STORAGE_KEY, String(animationsEnabled));
    } catch {
      // Ignore storage write errors
    }
  }, [animationsEnabled]);

  const handleChangeAccent = useCallback((nextKey: MaterialAccentKey) => {
    setAccentKey(nextKey);
    saveAppearanceAccent(nextKey).catch(() => {});
  }, []);

  const handleChangeUiStyle = useCallback((nextStyle: UiStyleKey) => {
    setUiStyle(nextStyle);
    saveAppearanceUiStyle(nextStyle).catch(() => {});
  }, []);

  const handleChangeAnimationsEnabled = useCallback((enabled: boolean) => {
    setAnimationsEnabled(enabled);
    saveAppearanceAnimations(enabled).catch(() => {});
  }, []);

  const handleChangeAppFolders = useCallback((nextFolders: AppFolder[]) => {
    const normalized = normalizeFolders(nextFolders);
    setAppFolders(normalized);
    saveFoldersToStorage(normalized);
    saveAppFolders(normalized).catch(() => {});
  }, []);

  const closeAllWorkspaceModals = useCallback(() => {
    setSettingsOpen(false);
    setStoreOpen(false);
    setFilesOpen(false);
    setUpdateModalOpen(false);
    setTerminalState({ open: false, mode: 'host' });
    setSelectedAppId(null);
    setPowerAction(null);
    setWebUiPreviewApp(null);
    setWhatsNewOpen(false);
    setSetupPreviewOpen(false);
  }, []);

  const checkUpdates = useCallback(async (repoOverride?: string) => {
    try {
      const info = await fetchSystemVersion(repoOverride);
      setVersionInfo(info);
    } catch {
      // Ignore transient GitHub rate limit / network issues
    }
  }, []);

  const applySettingsSnapshot = useCallback((s: SystemSettingsData) => {
    if (s.general?.accentKey && s.general.accentKey in MATERIAL_ACCENTS) {
      setAccentKey(s.general.accentKey);
    }
    if (s.general?.uiStyle && s.general.uiStyle in UI_STYLES) {
      setUiStyle(s.general.uiStyle);
    }
    if (typeof s.general?.animationsEnabled === 'boolean') {
      setAnimationsEnabled(s.general.animationsEnabled);
    }
    setDefaultGpuForNewApps(Boolean(s.gpuDefaults?.defaultGpuForNewApps));
    setAutoLockMinutes(Number(s.security?.autoLockMinutes) || 0);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    try {
      const [nextStats, nextApps] = await Promise.all([
        fetchSystemStats(),
        fetchInstalledApps(),
      ]);
      setStats(nextStats);
      setApps(nextApps);
      setApiError(null);
      fetchSystemSettings().then(applySettingsSnapshot).catch(() => {});
      fetchAppFolders()
        .then((folders) => {
          setAppFolders(folders);
        })
        .catch(() => {});
      fetchDrives()
        .then((d) => {
          if (d?.appsBaseDir) setAppsBaseDir(d.appsBaseDir);
        })
        .catch(() => {});
      fetchWhatsNewState()
        .then((wn) => {
          setWhatsNewState(wn);
          if (shouldShowWhatsNew({ requiresSetup: false, ...wn })) {
            setWhatsNewOpen(true);
          }
        })
        .catch(() => {});
      checkUpdates();
    } catch (err) {
      const status = (err as Error & { status?: number })?.status;
      if (status === 401) {
        closeAllWorkspaceModals();
        setAuthStatus((prev) => ({ ...prev, authenticated: false }));
        setAuthModalOpen(true);
      } else {
        setApiError(err instanceof Error ? err.message : 'Unable to reach Server OS API.');
      }
    }
  }, [applySettingsSnapshot, checkUpdates, closeAllWorkspaceModals]);

  // Bootstrap authentication & initial data
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const status = await fetchAuthStatus();
        if (!active) return;
        setAuthStatus(status);
        if (status.requiresSetup && !IS_MOCK_MODE) {
          setAuthModalOpen(false);
          setLoadingInitial(false);
          return;
        }
        if (!status.authenticated && !IS_MOCK_MODE) {
          setAuthModalOpen(true);
          setLoadingInitial(false);
          return;
        }
        await refreshWorkspace();
      } catch (err) {
        if (active) {
          setApiError(err instanceof Error ? err.message : 'Failed to initialize Server OS.');
        }
      } finally {
        if (active) setLoadingInitial(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [refreshWorkspace]);

  // Live telemetry polling (3s)
  useEffect(() => {
    if (!authStatus.authenticated && !IS_MOCK_MODE) return;
    const intervalId = window.setInterval(async () => {
      try {
        const nextStats = await fetchSystemStats();
        setStats(nextStats);
      } catch (err) {
        const status = (err as Error & { status?: number })?.status;
        if (status === 401 && !IS_MOCK_MODE) {
          closeAllWorkspaceModals();
          setAuthToken(null);
          setAuthStatus((prev) => ({ ...prev, authenticated: false }));
          setAuthModalOpen(true);
        }
        // Keep last valid telemetry frame on transient polling failure
      }
    }, 3000);
    return () => window.clearInterval(intervalId);
  }, [authStatus.authenticated, closeAllWorkspaceModals]);

  // Background GitHub auto-update check every 30 minutes
  useEffect(() => {
    if (!authStatus.authenticated && !IS_MOCK_MODE) return;
    const intervalId = window.setInterval(() => {
      checkUpdates();
    }, 30 * 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [authStatus.authenticated, checkUpdates]);

  // Auto-Lock Idle Timer
  const handleLockSession = useCallback(() => {
    closeAllWorkspaceModals();
    if (!IS_MOCK_MODE) {
      setAuthToken(null);
      setAuthStatus((prev) => ({ ...prev, authenticated: false }));
      void logoutAdmin();
    }
    setAuthModalOpen(true);
  }, [closeAllWorkspaceModals]);

  useEffect(() => {
    if (!autoLockMinutes || autoLockMinutes <= 0) return;
    if (!authStatus.authenticated && !IS_MOCK_MODE) return;

    let timerId: number;
    let lastTouchAt = Date.now();
    const touchIntervalMs = Math.min(30_000, Math.max(10_000, (autoLockMinutes * 60 * 1000) / 3));

    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(handleLockSession, autoLockMinutes * 60 * 1000);
      if (!IS_MOCK_MODE && Date.now() - lastTouchAt >= touchIntervalMs) {
        lastTouchAt = Date.now();
        touchSession().catch((err) => {
          const status = (err as Error & { status?: number })?.status;
          if (status === 401) {
            handleLockSession();
          }
        });
      }
    };

    const events: (keyof WindowEventMap)[] = ['mousemove', 'keydown', 'mousedown', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [autoLockMinutes, authStatus.authenticated, handleLockSession]);

  const selectedApp = apps.find((a) => a.id === selectedAppId) || null;

  const handleInstall = async (params: {
    template: AppCatalogTemplate;
    composeYaml: string;
    gpuEnabled: boolean;
    protocol?: 'http' | 'https';
    webPort?: number | null;
    ports?: PortMapping[];
    env?: { key: string; value: string; sensitive?: boolean }[];
    onProgress?: (ev: StreamProgressEvent) => void;
  }) => {
    const updated = await installAppFromStore(params);
    setApps(updated);
  };

  const handleToggleGpu = async (appId: string, gpuEnabled: boolean) => {
    const updated = await toggleAppGpu(appId, gpuEnabled);
    setApps(updated);
  };

  const handleSaveOverride = async (appId: string, override: AppOverride) => {
    const updated = await saveAppOverride(appId, override);
    setApps(updated);
  };

  const handleSavePorts = async (appId: string, ports: PortMapping[]) => {
    const updated = await updateAppPorts(appId, ports);
    setApps(updated);
  };

  const handleSaveResources = async (
    appId: string,
    limits: { memoryLimitMb: number | null; cpuLimit: number | null },
  ) => {
    const updated = await saveAppResourceLimits(appId, limits);
    setApps(updated);
  };

  const handleUpdateContainer = async (
    appId: string,
    onProgress: (ev: StreamProgressEvent) => void,
  ) => {
    const updated = await updateAppContainer(appId, onProgress);
    setApps(updated);
  };

  const handleBackupApp = async (slug: string) => {
    await createAppBackup(slug);
  };

  const handleContainerAction = async (
    appId: string,
    action: 'start' | 'stop' | 'restart' | 'remove',
    options?: { deleteData?: boolean },
  ) => {
    const updated = await performAppAction(appId, action, options);
    setApps(updated);
    if (action === 'remove' && selectedAppId === appId) {
      setSelectedAppId(null);
    }
  };

  const handleFetchLogs = useCallback(async (appId: string) => {
    return fetchAppLogs(appId);
  }, []);

  const handleLogin = async (password: string) => {
    await loginAdmin(password);
    setAuthStatus({ requiresAuth: true, requiresSetup: false, authenticated: true });
    await refreshWorkspace();
  };

  const handleSetup = async (password: string) => {
    await setupAdminPassword(password);
    setAuthStatus({ requiresAuth: true, requiresSetup: false, authenticated: true });
    await refreshWorkspace();
  };

  const handleWizardCompleted = async (result: SetupCompleteResponse) => {
    if (result.accentKey in MATERIAL_ACCENTS) {
      setAccentKey(result.accentKey);
    }
    if (result.uiStyle && result.uiStyle in UI_STYLES) {
      setUiStyle(result.uiStyle);
    }
    if (typeof result.animationsEnabled === 'boolean') {
      setAnimationsEnabled(result.animationsEnabled);
    }
    if (result.appsBaseDir) {
      setAppsBaseDir(result.appsBaseDir);
    }
    setDefaultGpuForNewApps(Boolean(result.defaultGpuForNewApps));
    setSetupPreviewOpen(false);
    setAuthModalOpen(false);
    setAuthStatus({ requiresAuth: true, requiresSetup: false, authenticated: true });
    await refreshWorkspace();
    if (result.tunnel?.status === 'error' && result.tunnel.message) {
      setApiError(result.tunnel.message);
    }
  };

  const handleOpenLogsFromDock = () => {
    const firstRunning = apps.find((a) => a.status === 'running') || apps[0];
    if (firstRunning) {
      setSelectedAppId(firstRunning.id);
    } else {
      setStoreOpen(true);
    }
  };

  const openSettingsTab = (tab: SettingsTabKey) => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  return (
    <div className="relative min-h-screen bg-[var(--ui-bg-base)] text-[var(--md-on-surface)] transition-colors duration-200">
      <OfflineIndicator />
      <ButtonClickEffects enabled={animationsEnabled} />
      {/* Adaptive Backdrop & Ambient Refraction Blooms */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        {!wallpaperFailed && (
          <img
            src={WALLPAPER_URL}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setWallpaperFailed(true)}
            className="ui-wallpaper-layer h-full w-full scale-[1.02] object-cover"
          />
        )}
        <div
          className="ui-ambient-bloom absolute -left-[12%] -top-[18%] h-[58vh] w-[58vw] rounded-full blur-[110px]"
          style={{
            background:
              'radial-gradient(circle, rgba(var(--lg-accent-rgb), 0.42) 0%, transparent 70%)',
          }}
        />
        <div
          className="ui-ambient-bloom absolute -bottom-[20%] -right-[10%] h-[60vh] w-[55vw] rounded-full blur-[120px]"
          style={{
            background:
              'radial-gradient(circle, rgba(var(--lg-accent-secondary-rgb), 0.36) 0%, transparent 72%)',
          }}
        />
        <div className="ui-scrim-layer absolute inset-0" />
      </div>

      {/* Foreground Workspace */}
      {!(!IS_MOCK_MODE && authStatus.requiresSetup) && uiStyle === 'aether-desktop' && (
        <DesktopWorkspace
          stats={stats}
          apps={apps}
          appVersion={whatsNewState.appVersion}
          uiStyle={uiStyle}
          isMockMode={IS_MOCK_MODE}
          disableShortcuts={
            authModalOpen ||
            (!IS_MOCK_MODE && !authStatus.authenticated) ||
            settingsOpen ||
            storeOpen ||
            filesOpen ||
            updateModalOpen ||
            terminalState.open ||
            Boolean(selectedAppId) ||
            Boolean(powerAction) ||
            Boolean(webUiPreviewApp) ||
            whatsNewOpen ||
            setupPreviewOpen
          }
          onChangeUiStyle={handleChangeUiStyle}
          onOpenStore={() => setStoreOpen(true)}
          onOpenFiles={() => setFilesOpen(true)}
          onOpenSettingsTab={openSettingsTab}
          onOpenHostTerminal={() => setTerminalState({ open: true, mode: 'host' })}
          onManageApp={(app) => setSelectedAppId(app.id)}
          onContainerAction={async (appId, action) => {
            await handleContainerAction(appId, action);
          }}
          onBackupApp={handleBackupApp}
        />
      )}

      {!(!IS_MOCK_MODE && authStatus.requiresSetup) && uiStyle !== 'aether-desktop' && (
      <div className="relative z-10 flex min-h-screen flex-col">
        <TopStatusBar
          stats={stats}
          isMockMode={IS_MOCK_MODE}
          versionInfo={versionInfo}
          onRequestPowerAction={(action) => setPowerAction(action)}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenSettings={() => openSettingsTab('general')}
          onOpenUpdates={() => openSettingsTab('updates')}
          onOpenWhatsNew={() => setWhatsNewOpen(true)}
          appVersion={whatsNewState.appVersion}
          justUpdated={whatsNewState.justUpdated}
        />

        {(() => {
          const layout = UI_STYLES[uiStyle]?.layout || 'standard';
          const openContainerShell = (app: InstalledApp) =>
            setTerminalState({
              open: true,
              mode: 'container',
              containerId: app.id,
              containerName: app.name,
            });
          const mainPadding =
            layout === 'command'
              ? 'mx-auto w-full max-w-[1440px] flex-1 space-y-6 px-4 pb-24 pt-5 sm:px-6 lg:pb-10'
              : layout === 'matrix'
                ? 'mx-auto w-full max-w-[1440px] flex-1 space-y-4 px-4 pb-28 pt-4 sm:px-5'
                : 'mx-auto w-full max-w-[1440px] flex-1 space-y-8 px-4 pb-28 pt-6 sm:px-6';

          return (
            <main className={mainPadding}>
              {apiError && (
                <div
                  role="alert"
                  className="liquid-glass flex items-center justify-between gap-4 rounded-2xl border border-[#FFB4AB]/40 bg-[#4A1C22]/55 px-4 py-3 text-xs text-[#FFDAD6]"
                >
                  <span>{apiError}</span>
                  <button
                    type="button"
                    onClick={refreshWorkspace}
                    className="liquid-glass-btn rounded-full px-3.5 py-1 text-xs font-medium text-[#FFDAD6] cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              {loadingInitial ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="liquid-glass h-44 animate-pulse rounded-[var(--ui-card-radius)]"
                    />
                  ))}
                </div>
              ) : layout === 'minimal-grid' || layout === 'minimal-list' ? (
                <MinimalDashboard
                  variant={layout === 'minimal-list' ? 'mono-list' : 'zen-minimal'}
                  stats={stats}
                  apps={apps}
                  searchQuery={searchQuery}
                  filterMode={filterMode}
                  isMockMode={IS_MOCK_MODE}
                  onSearchChange={setSearchQuery}
                  onFilterChange={setFilterMode}
                  onSelectApp={(app) => setSelectedAppId(app.id)}
                  onOpenStore={() => setStoreOpen(true)}
                  onOpenWebUiPreview={(app) => setWebUiPreviewApp(app)}
                />
              ) : layout === 'bento' ? (
                <BentoDashboard
                  stats={stats}
                  apps={apps}
                  versionInfo={versionInfo}
                  searchQuery={searchQuery}
                  filterMode={filterMode}
                  isMockMode={IS_MOCK_MODE}
                  onSearchChange={setSearchQuery}
                  onFilterChange={setFilterMode}
                  onSelectApp={(app) => setSelectedAppId(app.id)}
                  onOpenStore={() => setStoreOpen(true)}
                  onOpenFiles={() => setFilesOpen(true)}
                  onOpenTerminal={() => setTerminalState({ open: true, mode: 'host' })}
                  onOpenLogs={handleOpenLogsFromDock}
                  onOpenSettings={() => openSettingsTab('general')}
                  onOpenUpdates={() => openSettingsTab('updates')}
                  onOpenWebUiPreview={(app) => setWebUiPreviewApp(app)}
                  onContainerAction={handleContainerAction}
                  onOpenContainerShell={openContainerShell}
                />
              ) : layout === 'command' ? (
                <CommandCenterDashboard
                  stats={stats}
                  apps={apps}
                  versionInfo={versionInfo}
                  searchQuery={searchQuery}
                  filterMode={filterMode}
                  isMockMode={IS_MOCK_MODE}
                  onSearchChange={setSearchQuery}
                  onFilterChange={setFilterMode}
                  onSelectApp={(app) => setSelectedAppId(app.id)}
                  onOpenStore={() => setStoreOpen(true)}
                  onOpenFiles={() => setFilesOpen(true)}
                  onOpenTerminal={() => setTerminalState({ open: true, mode: 'host' })}
                  onOpenLogs={handleOpenLogsFromDock}
                  onOpenSettings={() => openSettingsTab('general')}
                  onOpenUpdates={() => openSettingsTab('updates')}
                  onOpenWebUiPreview={(app) => setWebUiPreviewApp(app)}
                  onContainerAction={handleContainerAction}
                  onOpenContainerShell={openContainerShell}
                />
              ) : layout === 'matrix' ? (
                <TerminalOpsDashboard
                  stats={stats}
                  apps={apps}
                  searchQuery={searchQuery}
                  filterMode={filterMode}
                  isMockMode={IS_MOCK_MODE}
                  onSearchChange={setSearchQuery}
                  onFilterChange={setFilterMode}
                  onSelectApp={(app) => setSelectedAppId(app.id)}
                  onOpenStore={() => setStoreOpen(true)}
                  onOpenFiles={() => setFilesOpen(true)}
                  onOpenTerminal={() => setTerminalState({ open: true, mode: 'host' })}
                  onOpenSettings={() => openSettingsTab('general')}
                  onOpenWebUiPreview={(app) => setWebUiPreviewApp(app)}
                  onContainerAction={handleContainerAction}
                  onOpenContainerShell={openContainerShell}
                />
              ) : (
                <>
                  <TelemetryGrid stats={stats} />
                  <AppLauncherGrid
                    apps={apps}
                    searchQuery={searchQuery}
                    filterMode={filterMode}
                    onSearchChange={setSearchQuery}
                    onFilterChange={setFilterMode}
                    onSelectApp={(app) => setSelectedAppId(app.id)}
                    onOpenStore={() => setStoreOpen(true)}
                    onOpenWebUiPreview={(app) => setWebUiPreviewApp(app)}
                    isMockMode={IS_MOCK_MODE}
                    folders={appFolders}
                    onChangeFolders={handleChangeAppFolders}
                  />
                </>
              )}
            </main>
          );
        })()}

        <BottomDock
          className={UI_STYLES[uiStyle]?.layout === 'command' ? 'lg:hidden' : ''}
          activeFilter={filterMode}
          updateAvailable={Boolean(versionInfo?.updateAvailable)}
          onResetWorkspace={() => {
            setSearchQuery('');
            setFilterMode('all');
          }}
          onOpenStore={() => setStoreOpen(true)}
          onOpenFiles={() => setFilesOpen(true)}
          onOpenLogs={handleOpenLogsFromDock}
          onOpenTerminal={() => setTerminalState({ open: true, mode: 'host' })}
          onOpenSettings={() => openSettingsTab('general')}
        />
      </div>
      )}

      {/* Modals & Drawers */}
      <AppStoreModal
        isOpen={storeOpen}
        catalog={catalog}
        installedApps={apps}
        hostGpu={stats.gpu}
        defaultGpuForNewApps={defaultGpuForNewApps}
        appsBaseDir={appsBaseDir}
        onClose={() => setStoreOpen(false)}
        onInstall={handleInstall}
      />

      <FileExplorerModal
        isOpen={filesOpen}
        onClose={() => setFilesOpen(false)}
      />

      <ContainerDrawer
        app={selectedApp}
        isMockMode={IS_MOCK_MODE}
        onClose={() => setSelectedAppId(null)}
        onToggleGpu={handleToggleGpu}
        onAction={handleContainerAction}
        onFetchLogs={handleFetchLogs}
        onOpenWebUiPreview={(app) => setWebUiPreviewApp(app)}
        onSaveOverride={handleSaveOverride}
        onSavePorts={handleSavePorts}
        onSaveResources={handleSaveResources}
        onUpdateContainer={handleUpdateContainer}
        onBackupApp={handleBackupApp}
        onOpenContainerShell={(app) =>
          setTerminalState({
            open: true,
            mode: 'container',
            containerId: app.id,
            containerName: app.name,
          })
        }
      />

      <SystemSettingsModal
        isOpen={settingsOpen}
        initialTab={settingsTab}
        stats={stats}
        apps={apps}
        accentKey={accentKey}
        uiStyle={uiStyle}
        animationsEnabled={animationsEnabled}
        versionInfo={versionInfo}
        onChangeAccent={handleChangeAccent}
        onChangeUiStyle={handleChangeUiStyle}
        onChangeAnimationsEnabled={handleChangeAnimationsEnabled}
        onClose={() => setSettingsOpen(false)}
        onSettingsUpdated={applySettingsSnapshot}
        onCheckUpdates={checkUpdates}
        onStartSystemUpdate={() => {
          setSettingsOpen(false);
          setUpdateModalOpen(true);
        }}
        onRequestPowerAction={(action) => setPowerAction(action)}
        onAppsNeedRefresh={async () => {
          const next = await fetchInstalledApps();
          setApps(next);
        }}
        onLockSession={handleLockSession}
        onPreviewSetupWizard={() => setSetupPreviewOpen(true)}
        appVersion={whatsNewState.appVersion}
        onOpenWhatsNew={() => setWhatsNewOpen(true)}
      />

      <SystemUpdateModal
        isOpen={updateModalOpen}
        versionInfo={versionInfo}
        onClose={() => setUpdateModalOpen(false)}
        onCompleted={() => {
          checkUpdates();
          fetchWhatsNewState()
            .then((wn) => setWhatsNewState(wn))
            .catch(() => {});
        }}
        onOpenWhatsNew={() => setWhatsNewOpen(true)}
      />

      <TerminalModal
        isOpen={terminalState.open}
        mode={terminalState.mode}
        containerId={terminalState.containerId}
        containerName={terminalState.containerName}
        hostname={stats.hostname}
        isMockMode={IS_MOCK_MODE}
        onClose={() => setTerminalState((prev) => ({ ...prev, open: false }))}
      />

      <PowerConfirmModal
        action={powerAction}
        onClose={() => setPowerAction(null)}
        onConfirm={async (action) => {
          const res = await triggerSystemAction(action);
          return res.message;
        }}
      />

      <AuthModal
        isOpen={authModalOpen && !(!IS_MOCK_MODE && authStatus.requiresSetup)}
        requiresSetup={authStatus.requiresSetup}
        blocking={!IS_MOCK_MODE && !authStatus.authenticated && !authStatus.requiresSetup}
        isMockMode={IS_MOCK_MODE}
        onClose={() => setAuthModalOpen(false)}
        onLogin={handleLogin}
        onSetup={handleSetup}
      />

      <SetupWizard
        isOpen={(!IS_MOCK_MODE && authStatus.requiresSetup) || (IS_MOCK_MODE && setupPreviewOpen)}
        isPreview={IS_MOCK_MODE && setupPreviewOpen}
        accentKey={accentKey}
        uiStyle={uiStyle}
        animationsEnabled={animationsEnabled}
        onChangeAccent={handleChangeAccent}
        onChangeUiStyle={handleChangeUiStyle}
        onChangeAnimationsEnabled={handleChangeAnimationsEnabled}
        onCompleted={handleWizardCompleted}
        onClosePreview={() => setSetupPreviewOpen(false)}
      />

      <WebUiPreviewModal
        app={webUiPreviewApp}
        onClose={() => setWebUiPreviewApp(null)}
      />

      <WhatsNewModal
        isOpen={whatsNewOpen}
        appVersion={whatsNewState.appVersion}
        previousVersion={whatsNewState.previousVersion}
        justUpdated={whatsNewState.justUpdated}
        updatedAt={whatsNewState.updatedAt}
        onDismiss={(ackVersion) => {
          setWhatsNewOpen(false);
          if (whatsNewState.justUpdated || whatsNewState.lastSeenVersion !== ackVersion) {
            acknowledgeWhatsNew(ackVersion)
              .then((next) => setWhatsNewState(next))
              .catch(() => {
                setWhatsNewState((prev) => ({
                  ...prev,
                  justUpdated: false,
                  lastSeenVersion: ackVersion,
                }));
              });
          }
        }}
        onOpenUpdatesSettings={() => openSettingsTab('updates')}
      />
    </div>
  );
}
