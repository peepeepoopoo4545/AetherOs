import { useCallback, useEffect, useState } from 'react';
import { AppFilterMode, AppLauncherGrid } from './components/AppLauncherGrid';
import { AppStoreModal } from './components/AppStoreModal';
import { AuthModal } from './components/AuthModal';
import { BottomDock } from './components/BottomDock';
import { ContainerDrawer } from './components/ContainerDrawer';
import { FileExplorerModal } from './components/FileExplorerModal';
import { PowerConfirmModal } from './components/PowerConfirmModal';
import { SetupWizard } from './components/SetupWizard';
import { SettingsTabKey, SystemSettingsModal } from './components/SystemSettingsModal';
import { SystemUpdateModal } from './components/SystemUpdateModal';
import { TelemetryGrid } from './components/TelemetryGrid';
import { TerminalModal } from './components/TerminalModal';
import { TopStatusBar } from './components/TopStatusBar';
import { WebUiPreviewModal } from './components/WebUiPreviewModal';
import { INITIAL_MOCK_APPS, INITIAL_MOCK_STATS } from './data/appCatalog';
import {
  createAppBackup,
  fetchAppLogs,
  fetchAuthStatus,
  fetchInstalledApps,
  fetchSystemSettings,
  fetchSystemStats,
  fetchSystemVersion,
  getCatalogTemplates,
  installAppFromStore,
  IS_MOCK_MODE,
  loginAdmin,
  performAppAction,
  saveAppOverride,
  saveAppearanceAccent,
  saveAppResourceLimits,
  setAuthToken,
  setupAdminPassword,
  toggleAppGpu,
  triggerSystemAction,
  updateAppContainer,
  updateAppPorts,
} from './services/serverOsClient';
import { applyMaterialAccent, MATERIAL_ACCENTS } from './theme/materialYou';
import {
  AppCatalogTemplate,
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
} from './types/serverOs';

const WALLPAPER_URL = '/src/assets/images/server_os_wallpaper_1797548770932.jpg';
const ACCENT_STORAGE_KEY = 'aetheros-material-accent';

function getInitialAccent(): MaterialAccentKey {
  try {
    const saved = window.localStorage.getItem(ACCENT_STORAGE_KEY) as MaterialAccentKey | null;
    if (saved && saved in MATERIAL_ACCENTS) return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'lavender';
}

export default function App() {
  const [accentKey, setAccentKey] = useState<MaterialAccentKey>(getInitialAccent);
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
  const [defaultGpuForNewApps, setDefaultGpuForNewApps] = useState(true);
  const [autoLockMinutes, setAutoLockMinutes] = useState(0);

  const catalog = getCatalogTemplates();

  useEffect(() => {
    applyMaterialAccent(accentKey);
    try {
      window.localStorage.setItem(ACCENT_STORAGE_KEY, accentKey);
    } catch {
      // Ignore storage write errors
    }
  }, [accentKey]);

  const handleChangeAccent = useCallback((nextKey: MaterialAccentKey) => {
    setAccentKey(nextKey);
    saveAppearanceAccent(nextKey).catch(() => {});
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
      checkUpdates();
    } catch (err) {
      const status = (err as Error & { status?: number })?.status;
      if (status === 401) {
        setAuthStatus((prev) => ({ ...prev, authenticated: false }));
        setAuthModalOpen(true);
      } else {
        setApiError(err instanceof Error ? err.message : 'Unable to reach Server OS API.');
      }
    }
  }, [applySettingsSnapshot, checkUpdates]);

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
      } catch {
        // Keep last valid telemetry frame on transient polling failure
      }
    }, 3000);
    return () => window.clearInterval(intervalId);
  }, [authStatus.authenticated]);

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
    setSettingsOpen(false);
    if (!IS_MOCK_MODE) {
      setAuthToken(null);
      setAuthStatus((prev) => ({ ...prev, authenticated: false }));
    }
    setAuthModalOpen(true);
  }, []);

  useEffect(() => {
    if (!autoLockMinutes || autoLockMinutes <= 0) return;
    if (!authStatus.authenticated && !IS_MOCK_MODE) return;

    let timerId: number;
    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(handleLockSession, autoLockMinutes * 60 * 1000);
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
    <div className="relative min-h-screen bg-[#121318] text-[var(--md-on-surface)]">
      {/* Subtle Wallpaper Tint + Material You Base Scrim */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        {!wallpaperFailed && (
          <img
            src={WALLPAPER_URL}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setWallpaperFailed(true)}
            className="h-full w-full object-cover opacity-15"
          />
        )}
        <div className="absolute inset-0 bg-[#121318]/85" />
      </div>

      {/* Foreground Workspace */}
      <div className="relative z-10 flex min-h-screen flex-col">
        <TopStatusBar
          stats={stats}
          isMockMode={IS_MOCK_MODE}
          versionInfo={versionInfo}
          onRequestPowerAction={(action) => setPowerAction(action)}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenSettings={() => openSettingsTab('general')}
          onOpenUpdates={() => openSettingsTab('updates')}
        />

        <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-8 px-4 pb-28 pt-6 sm:px-6">
          {apiError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-4 rounded-2xl border border-[#FFB4AB]/30 bg-[#3A2326] px-4 py-3 text-xs text-[#FFDAD6]"
            >
              <span>{apiError}</span>
              <button
                type="button"
                onClick={refreshWorkspace}
                className="rounded-full bg-[#4D2D31] px-3.5 py-1 text-xs font-medium text-[#FFDAD6]"
              >
                Retry
              </button>
            </div>
          )}

          <TelemetryGrid stats={stats} />

          {loadingInitial ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-44 animate-pulse rounded-3xl border border-[var(--md-outline-variant)] bg-[#1E1F25]"
                />
              ))}
            </div>
          ) : (
            <AppLauncherGrid
              apps={apps}
              searchQuery={searchQuery}
              filterMode={filterMode}
              onSearchChange={setSearchQuery}
              onFilterChange={setFilterMode}
              onSelectApp={(app) => setSelectedAppId(app.id)}
              onOpenStore={() => setStoreOpen(true)}
              onOpenFiles={() => setFilesOpen(true)}
              onOpenWebUiPreview={(app) => setWebUiPreviewApp(app)}
              isMockMode={IS_MOCK_MODE}
            />
          )}
        </main>

        <BottomDock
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
          onToggleGpuFilter={() =>
            setFilterMode((prev) => (prev === 'gpu' ? 'all' : 'gpu'))
          }
          onOpenSettings={() => openSettingsTab('general')}
        />
      </div>

      {/* Modals & Drawers */}
      <AppStoreModal
        isOpen={storeOpen}
        catalog={catalog}
        installedApps={apps}
        hostGpu={stats.gpu}
        defaultGpuForNewApps={defaultGpuForNewApps}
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
        versionInfo={versionInfo}
        onChangeAccent={handleChangeAccent}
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
      />

      <SystemUpdateModal
        isOpen={updateModalOpen}
        versionInfo={versionInfo}
        onClose={() => setUpdateModalOpen(false)}
        onCompleted={() => {
          checkUpdates();
        }}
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
        onChangeAccent={handleChangeAccent}
        onCompleted={handleWizardCompleted}
        onClosePreview={() => setSetupPreviewOpen(false)}
      />

      <WebUiPreviewModal
        app={webUiPreviewApp}
        onClose={() => setWebUiPreviewApp(null)}
      />
    </div>
  );
}
