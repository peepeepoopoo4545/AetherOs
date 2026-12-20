import {
  Archive,
  LayoutGrid,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchDrives,
  fetchTunnelStatus,
} from '../../services/serverOsClient';
import { SettingsTabKey } from '../SystemSettingsModal';
import { UI_STYLE_LIST } from '../../theme/uiStyles';
import {
  InstalledApp,
  MountedDrive,
  SystemStats,
  UiStyleKey,
} from '../../types/serverOs';
import {
  cascadeWindowPosition,
  DEFAULT_DESKTOP_STATE,
  DesktopLayoutState,
  DesktopWidgetType,
  loadDesktopState,
  saveDesktopState,
  SnapEdge,
  WallpaperConfig,
  WindowRect,
} from '../../utils/desktopState';
import { DesktopDock } from './DesktopDock';
import { CustomizeDesktopDrawer, DesktopWidgets } from './DesktopWidgets';
import { SpotlightActionItem, SpotlightModal } from './SpotlightModal';
import { TopBar } from './TopBar';
import {
  DesktopWindowInstance,
  DesktopWindowKind,
  WindowManager,
} from './WindowManager';

interface DesktopWorkspaceProps {
  stats: SystemStats;
  apps: InstalledApp[];
  appVersion: string;
  uiStyle: UiStyleKey;
  isMockMode: boolean;
  disableShortcuts?: boolean;
  onChangeUiStyle: (next: UiStyleKey) => void;
  onOpenStore: () => void;
  onOpenFiles: () => void;
  onOpenSettingsTab: (tab: SettingsTabKey) => void;
  onOpenHostTerminal: () => void;
  onManageApp: (app: InstalledApp) => void;
  onContainerAction: (appId: string, action: 'start' | 'stop' | 'restart') => Promise<void>;
  onBackupApp: (slug: string) => Promise<void>;
}

const DEFAULT_SIZES: Record<DesktopWindowKind, { w: number; h: number }> = {
  apps: { w: 780, h: 520 },
  storage: { w: 660, h: 460 },
  gpu: { w: 620, h: 460 },
  settings: { w: 700, h: 500 },
  terminal: { w: 540, h: 360 },
  'web-app': { w: 940, h: 600 },
};

const WINDOW_TITLES: Record<Exclude<DesktopWindowKind, 'web-app'>, string> = {
  apps: 'Apps & Services',
  storage: 'Storage & Drives',
  gpu: 'GPU Hardware',
  settings: 'UI Styles & Quick Settings',
  terminal: 'Terminal',
};

export function DesktopWorkspace({
  stats,
  apps,
  appVersion,
  uiStyle,
  isMockMode,
  disableShortcuts = false,
  onChangeUiStyle,
  onOpenStore,
  onOpenFiles,
  onOpenSettingsTab,
  onOpenHostTerminal,
  onManageApp,
  onContainerAction,
  onBackupApp,
}: DesktopWorkspaceProps) {
  const [desktopState, setDesktopState] = useState<DesktopLayoutState>(() => loadDesktopState());
  const [windows, setWindows] = useState<DesktopWindowInstance[]>([]);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [snapPreview, setSnapPreview] = useState<SnapEdge>(null);
  const [editMode, setEditMode] = useState(false);
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [drives, setDrives] = useState<MountedDrive[]>([]);
  const [tunnelActive, setTunnelActive] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const zCounterRef = useRef(120);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const windowsRef = useRef<DesktopWindowInstance[]>(windows);
  windowsRef.current = windows;

  useEffect(() => {
    saveDesktopState(desktopState);
  }, [desktopState]);

  useEffect(() => {
    const refreshDesktopMeta = () => {
      fetchDrives()
        .then((res) => {
          if (Array.isArray(res?.mounted)) setDrives(res.mounted);
        })
        .catch(() => {});
      fetchTunnelStatus()
        .then((res) => setTunnelActive(res?.status === 'connected'))
        .catch(() => {});
    };
    refreshDesktopMeta();
    const intervalId = window.setInterval(refreshDesktopMeta, 30_000);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast(message);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  // Global Ctrl+K / Cmd+K Spotlight shortcut
  useEffect(() => {
    if (disableShortcuts) {
      setSpotlightOpen(false);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSpotlightOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [disableShortcuts]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = (e: MouseEvent) => {
      if (contextMenuRef.current && contextMenuRef.current.contains(e.target as Node)) {
        return;
      }
      setContextMenu(null);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [contextMenu]);

  const bumpZ = useCallback(() => {
    zCounterRef.current += 1;
    return zCounterRef.current;
  }, []);

  const focusWindow = useCallback(
    (id: string) => {
      const nextZ = bumpZ();
      setWindows((prev) =>
        prev.map((w) => (w.id === id ? { ...w, zIndex: nextZ, minimized: false } : w)),
      );
      setFocusedId(id);
    },
    [bumpZ],
  );

  const openSystemWindow = useCallback(
    (kind: Exclude<DesktopWindowKind, 'web-app'>) => {
      const prev = windowsRef.current;
      const existing = prev.find((w) => w.kind === kind);
      const nextZ = bumpZ();
      if (existing) {
        setWindows(
          prev.map((w) =>
            w.id === existing.id ? { ...w, minimized: false, zIndex: nextZ } : w,
          ),
        );
        setFocusedId(existing.id);
        return;
      }
      const size = DEFAULT_SIZES[kind];
      const rect = cascadeWindowPosition(
        prev.length,
        window.innerWidth,
        window.innerHeight,
        size.w,
        size.h,
      );
      const id = `win-${kind}`;
      setWindows([
        ...prev,
        {
          id,
          kind,
          title: WINDOW_TITLES[kind],
          rect,
          zIndex: nextZ,
          minimized: false,
          maximized: false,
          snapEdge: null,
        },
      ]);
      setFocusedId(id);
    },
    [bumpZ],
  );

  const openWebAppWindow = useCallback(
    (app: InstalledApp) => {
      const prev = windowsRef.current;
      const existing = prev.find((w) => w.kind === 'web-app' && w.appId === app.id);
      const nextZ = bumpZ();
      if (existing) {
        setWindows(
          prev.map((w) =>
            w.id === existing.id
              ? {
                  ...w,
                  title: app.name,
                  webUrl: app.webUrl,
                  minimized: false,
                  zIndex: nextZ,
                }
              : w,
          ),
        );
        setFocusedId(existing.id);
        return;
      }
      const size = DEFAULT_SIZES['web-app'];
      const rect = cascadeWindowPosition(
        prev.length,
        window.innerWidth,
        window.innerHeight,
        size.w,
        size.h,
      );
      const id = `win-app-${app.slug}`;
      setWindows([
        ...prev,
        {
          id,
          kind: 'web-app',
          title: app.name,
          appId: app.id,
          webUrl: app.webUrl,
          rect,
          zIndex: nextZ,
          minimized: false,
          maximized: false,
          snapEdge: null,
        },
      ]);
      setFocusedId(id);
    },
    [bumpZ],
  );

  const closeWindow = useCallback((id: string) => {
    setWindows((prev) => prev.filter((w) => w.id !== id));
    setFocusedId((prev) => (prev === id ? null : prev));
  }, []);

  const minimizeWindow = useCallback((id: string) => {
    setWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, minimized: true } : w)),
    );
    setFocusedId((prev) => (prev === id ? null : prev));
  }, []);

  const toggleMaximizeWindow = useCallback(
    (id: string) => {
      const nextZ = bumpZ();
      setWindows((prev) =>
        prev.map((w) =>
          w.id === id ? { ...w, maximized: !w.maximized, snapEdge: null, zIndex: nextZ } : w,
        ),
      );
      setFocusedId(id);
    },
    [bumpZ],
  );

  const updateWindowRect = useCallback(
    (id: string, next: WindowRect, snappedEdge?: SnapEdge) => {
      setWindows((prev) =>
        prev.map((w) =>
          w.id === id
            ? {
                ...w,
                rect: next,
                snapEdge: snappedEdge !== undefined ? snappedEdge : w.snapEdge,
              }
            : w,
        ),
      );
    },
    [],
  );

  const handleRunBackup = useCallback(async () => {
    const target = apps.find((a) => a.status === 'running') || apps[0];
    if (!target) {
      showToast('No installed apps to back up yet.');
      return;
    }
    try {
      await onBackupApp(target.slug);
      showToast(`Backup created for ${target.name}.`);
    } catch {
      showToast(`Unable to back up ${target.name}.`);
    }
  }, [apps, onBackupApp, showToast]);

  const handleToggleTunnel = useCallback(() => {
    showToast('Manage live edge ingress in Settings → Cloudflare Tunnel.');
    onOpenSettingsTab('tunnel');
  }, [onOpenSettingsTab, showToast]);

  const handleRestartStopped = useCallback(async () => {
    const stopped = apps.filter((a) => a.status !== 'running');
    if (stopped.length === 0) {
      showToast('All installed apps are already running.');
      return;
    }
    let startedCount = 0;
    let failedCount = 0;
    for (const app of stopped) {
      try {
        await onContainerAction(app.id, 'start');
        startedCount += 1;
      } catch {
        failedCount += 1;
      }
    }
    if (failedCount === 0) {
      showToast(`Started ${startedCount} stopped app${startedCount === 1 ? '' : 's'}.`);
    } else if (startedCount > 0) {
      showToast(`Started ${startedCount} app${startedCount === 1 ? '' : 's'}; ${failedCount} failed.`);
    } else {
      showToast(`Failed to start ${failedCount} stopped app${failedCount === 1 ? '' : 's'}.`);
    }
  }, [apps, onContainerAction, showToast]);

  const handleChangeWallpaper = useCallback((next: WallpaperConfig) => {
    setDesktopState((prev) => ({ ...prev, wallpaper: next }));
  }, []);

  const handleAddWidget = useCallback((type: DesktopWidgetType, app?: InstalledApp) => {
    setDesktopState((prev) => ({
      ...prev,
      widgets: [
        ...prev.widgets,
        {
          id: `w-${type}-${Date.now()}`,
          type,
          ...(app ? { appId: app.id, appSlug: app.slug } : {}),
          col: 0,
          row: prev.widgets.length,
          colSpan: type === 'telemetry' ? 2 : 1,
          rowSpan: type === 'telemetry' ? 2 : 1,
        },
      ],
    }));
  }, []);

  const handleRemoveWidget = useCallback((id: string) => {
    setDesktopState((prev) => ({
      ...prev,
      widgets: prev.widgets.filter((w) => w.id !== id),
    }));
  }, []);

  const handleReorderWidgets = useCallback((fromId: string, toId: string) => {
    setDesktopState((prev) => {
      const next = [...prev.widgets];
      const fromIdx = next.findIndex((w) => w.id === fromId);
      const toIdx = next.findIndex((w) => w.id === toId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, widgets: next };
    });
  }, []);

  const handleResetLayout = useCallback(() => {
    setDesktopState(structuredClone(DEFAULT_DESKTOP_STATE));
    showToast('Desktop widgets & wallpaper reset to defaults.');
  }, [showToast]);

  const spotlightItems = useMemo<SpotlightActionItem[]>(() => {
    const appItems: SpotlightActionItem[] = [
      {
        id: 'win-apps',
        group: 'apps',
        title: 'Apps & Services Window',
        subtitle: 'Manage installed Docker containers & stacks',
        keywords: 'docker containers stacks launcher',
        onSelect: () => openSystemWindow('apps'),
      },
      {
        id: 'win-storage',
        group: 'apps',
        title: 'Storage & Drives Window',
        subtitle: 'View mounted disks and ZFS/ext4 usage',
        keywords: 'disk mount files zfs',
        onSelect: () => openSystemWindow('storage'),
      },
      {
        id: 'win-gpu',
        group: 'apps',
        title: 'GPU Hardware Window',
        subtitle: stats.gpu.available ? stats.gpu.model : 'Inspect graphics hardware',
        keywords: 'nvidia cuda dri vram temperature',
        onSelect: () => openSystemWindow('gpu'),
      },
      {
        id: 'win-terminal',
        group: 'apps',
        title: 'Terminal',
        subtitle: `Open interactive shell on ${stats.hostname}`,
        keywords: 'ssh bash console shell',
        onSelect: onOpenHostTerminal,
      },
      {
        id: 'win-store',
        group: 'apps',
        title: 'App Store',
        subtitle: 'Browse 50+ curated one-click Docker apps',
        keywords: 'install catalog compose',
        onSelect: onOpenStore,
      },
      {
        id: 'win-files',
        group: 'apps',
        title: 'File Explorer',
        subtitle: 'Browse, upload, and manage host directories',
        keywords: 'folder samba smb',
        onSelect: onOpenFiles,
      },
      ...apps.map((app) => ({
        id: `app-${app.id}`,
        group: 'apps' as const,
        title: app.name,
        subtitle: `${app.status === 'running' ? 'Running' : 'Stopped'}${app.webPort ? ` · :${app.webPort}` : ''} · Open in window`,
        keywords: `${app.slug} ${app.category} ${app.image}`,
        onSelect: () => (app.status === 'running' && app.webUrl ? openWebAppWindow(app) : onManageApp(app)),
      })),
    ];

    const actionItems: SpotlightActionItem[] = [
      {
        id: 'act-customize',
        group: 'actions',
        title: 'Customize Desktop & Wallpaper',
        subtitle: 'Add widgets or switch shader/video/image wallpaper',
        keywords: 'theme background shader widget edit',
        onSelect: () => setEditMode(true),
      },
      {
        id: 'act-backup',
        group: 'actions',
        title: 'Run Instant Backup',
        subtitle: 'Snapshot primary active container data',
        keywords: 'archive restore snapshot',
        onSelect: handleRunBackup,
      },
      {
        id: 'act-restart-stopped',
        group: 'actions',
        title: 'Restart Stopped Containers',
        subtitle: 'Start any stopped Docker stacks',
        keywords: 'start boot docker',
        onSelect: handleRestartStopped,
      },
      ...UI_STYLE_LIST.filter((s) => s.key !== uiStyle).map((s) => ({
        id: `style-${s.key}`,
        group: 'actions' as const,
        title: `Switch UI Style: ${s.label}`,
        subtitle: s.description,
        keywords: `layout theme classic switch ${s.tierLabel}`,
        onSelect: () => onChangeUiStyle(s.key),
      })),
    ];

    const settingsItems: SpotlightActionItem[] = (
      [
        ['general', 'General & UI Styles', 'Hostname, timezone, accent color, and UI layout'],
        ['security', 'Security & Account', 'Admin password and auto-lock timer'],
        ['network', 'Network & Firewall', 'Interfaces, DNS, and UFW rules'],
        ['tunnel', 'Cloudflare Tunnel', 'Zero-trust HTTPS remote access'],
        ['gpu', 'Hardware & GPU Drivers', 'NVIDIA/AMD/Intel drivers & toolkit setup'],
        ['backups', 'Backups & Restore', 'Manage container data snapshots'],
        ['updates', 'Updates & Power', 'GitHub updates, release notes, reboot/shutdown'],
      ] as [SettingsTabKey, string, string][]
    ).map(([tab, title, subtitle]) => ({
      id: `settings-${tab}`,
      group: 'settings',
      title: `Settings → ${title}`,
      subtitle,
      keywords: tab,
      onSelect: () => onOpenSettingsTab(tab),
    }));

    return [...appItems, ...actionItems, ...settingsItems];
  }, [
    apps,
    handleRestartStopped,
    handleRunBackup,
    onChangeUiStyle,
    onManageApp,
    onOpenFiles,
    onOpenHostTerminal,
    onOpenSettingsTab,
    onOpenStore,
    openSystemWindow,
    openWebAppWindow,
    stats.gpu.available,
    stats.gpu.model,
    stats.hostname,
    uiStyle,
  ]);

  const hasVisibleWindows = windows.some((w) => !w.minimized);
  const { wallpaper } = desktopState;

  return (
    <div
      data-testid="aether-desktop-workspace"
      className="fixed inset-0 z-10 overflow-hidden bg-[#060a12] text-white"
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest('section, aside, header, nav, button, input')) {
          return;
        }
        e.preventDefault();
        setContextMenu({
          x: Math.min(e.clientX, window.innerWidth - 220),
          y: Math.min(e.clientY, window.innerHeight - 190),
        });
      }}
    >
      {/* LAYER 0: Live Wallpaper Engine */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        {wallpaper.type === 'video' && wallpaper.videoUrl ? (
          <video
            key={wallpaper.videoUrl}
            src={wallpaper.videoUrl}
            autoPlay
            loop
            muted
            playsInline
            className="h-full w-full object-cover"
          />
        ) : wallpaper.type === 'image' && wallpaper.imageUrl ? (
          <img
            src={wallpaper.imageUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : wallpaper.shaderId === 'cyber-grid' ? (
          <div className="desktop-wallpaper-cyber-grid absolute inset-0" />
        ) : wallpaper.shaderId === 'deep-space' ? (
          <div className="desktop-wallpaper-deep-space absolute inset-0" />
        ) : (
          <div className="desktop-wallpaper-nebula absolute inset-0" />
        )}

        {/* Automatic dim/blur veil when floating windows are open */}
        <div
          className={`absolute inset-0 transition-all duration-300 ${
            hasVisibleWindows
              ? 'bg-[#050811]/45 backdrop-blur-[5px]'
              : 'bg-[#050811]/12 backdrop-blur-0'
          }`}
        />
      </div>

      {/* LAYER 3 (Top): Status Bar */}
      <TopBar
        stats={stats}
        appVersion={appVersion}
        uiStyle={uiStyle}
        editMode={editMode}
        onOpenSpotlight={() => setSpotlightOpen(true)}
        onToggleEditMode={() => setEditMode((p) => !p)}
        onChangeUiStyle={onChangeUiStyle}
      />

      {/* LAYER 1: Customizable Desktop Widgets Grid */}
      <main
        className={`relative z-10 h-full overflow-y-auto pb-24 pt-14 transition-all duration-200 ${
          hasVisibleWindows && !editMode ? 'opacity-85' : 'opacity-100'
        } ${editMode ? 'lg:pr-[336px]' : ''}`}
      >
        <div className="mx-auto max-w-[1440px]">
          <DesktopWidgets
            widgets={desktopState.widgets}
            editMode={editMode}
            stats={stats}
            apps={apps}
            drives={drives}
            tunnelActive={tunnelActive}
            onOpenApp={(app) =>
              app.status === 'running' && app.webUrl
                ? openWebAppWindow(app)
                : onManageApp(app)
            }
            onRunBackup={handleRunBackup}
            onToggleTunnel={handleToggleTunnel}
            onRestartStopped={handleRestartStopped}
            onRemoveWidget={handleRemoveWidget}
            onReorderWidgets={handleReorderWidgets}
          />
        </div>
      </main>

      {/* LAYER 2: Floating, Resizable, Edge-Snapping OS Windows */}
      <WindowManager
        windows={windows}
        focusedId={focusedId}
        snapPreview={snapPreview}
        stats={stats}
        apps={apps}
        drives={drives}
        uiStyle={uiStyle}
        isMockMode={isMockMode}
        onFocus={focusWindow}
        onClose={closeWindow}
        onMinimize={minimizeWindow}
        onToggleMaximize={toggleMaximizeWindow}
        onUpdateRect={updateWindowRect}
        onSnapPreview={setSnapPreview}
        onOpenWebApp={openWebAppWindow}
        onManageApp={onManageApp}
        onContainerAction={async (id, action) => {
          await onContainerAction(id, action);
        }}
        onOpenStore={onOpenStore}
        onOpenFiles={onOpenFiles}
        onOpenFullSettings={() => onOpenSettingsTab('general')}
        onOpenHostTerminal={onOpenHostTerminal}
        onChangeUiStyle={onChangeUiStyle}
      />

      {/* Edit Mode Drawer */}
      <CustomizeDesktopDrawer
        isOpen={editMode}
        wallpaper={wallpaper}
        apps={apps}
        onClose={() => setEditMode(false)}
        onChangeWallpaper={handleChangeWallpaper}
        onAddWidget={handleAddWidget}
        onResetLayout={handleResetLayout}
      />

      {/* Right-Click Desktop Context Menu */}
      {contextMenu && (
        <div
          ref={contextMenuRef}
          role="menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="liquid-glass-popover fixed z-[10010] w-52 rounded-2xl p-1.5 shadow-2xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenu(null);
              setEditMode(true);
            }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-white/90 hover:bg-white/[0.12] cursor-pointer"
          >
            <SlidersHorizontal size={13} className="text-[var(--md-primary)]" />
            <span>Customize Desktop</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenu(null);
              setSpotlightOpen(true);
            }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-white/90 hover:bg-white/[0.12] cursor-pointer"
          >
            <Search size={13} className="text-white/70" />
            <span>Spotlight Search</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenu(null);
              openSystemWindow('apps');
            }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-white/90 hover:bg-white/[0.12] cursor-pointer"
          >
            <LayoutGrid size={13} className="text-white/70" />
            <span>Open Apps Window</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenu(null);
              handleRunBackup();
            }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-white/90 hover:bg-white/[0.12] cursor-pointer"
          >
            <Archive size={13} className="text-white/70" />
            <span>Create Instant Backup</span>
          </button>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed right-4 top-14 z-[10030] inline-flex items-center gap-2 rounded-2xl border border-white/[0.18] bg-[#101728]/92 px-4 py-2.5 text-xs text-white shadow-xl backdrop-blur-xl"
        >
          <Sparkles size={13} className="text-[var(--md-primary)]" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}

      {/* LAYER 3 (Bottom): Floating OS Dock */}
      <DesktopDock
        windows={windows}
        apps={apps}
        onOpenSystemWindow={(kind) => {
          if (kind === 'terminal') {
            onOpenHostTerminal();
            return;
          }
          if (kind !== 'web-app') openSystemWindow(kind);
        }}
        onOpenStore={onOpenStore}
        onOpenFiles={onOpenFiles}
        onOpenTerminal={onOpenHostTerminal}
        onOpenApp={(app) =>
          app.status === 'running' && app.webUrl
            ? openWebAppWindow(app)
            : onManageApp(app)
        }
        onFocusWindow={focusWindow}
      />

      {/* LAYER 3 (Overlay): Ctrl+K Spotlight Command Bar */}
      <SpotlightModal
        isOpen={spotlightOpen}
        items={spotlightItems}
        onClose={() => setSpotlightOpen(false)}
      />
    </div>
  );
}
