import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Folder,
  FolderInput,
  FolderMinus,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Zap,
} from 'lucide-react';
import { AppFolder, AppFolderColor, InstalledApp } from '../types/serverOs';
import {
  createFolder,
  deleteFolder,
  FOLDER_COLOR_SWATCHES,
  getAppFolderKey,
  getFolderForApp,
  moveAppToFolder,
  removeAppFromFolder,
  renameFolder,
} from '../utils/appFolders';
import { AppFolderModal } from './AppFolderModal';
import { AppIcon } from './AppIcon';

export type AppFilterMode = 'all' | 'running' | 'stopped' | 'gpu';

const APP_DRAG_MIME = 'application/x-aetheros-app';

function isHiddenSystemContainer(app: InstalledApp): boolean {
  const tokens = [app.slug, app.name, app.id]
    .filter(Boolean)
    .map((v) => v.toLowerCase().replace(/^\//, ''));
  return tokens.some(
    (t) => t === 'aetheros-cloudflared' || t.includes('aetheros-cloudflared'),
  );
}

interface AppLauncherGridProps {
  apps: InstalledApp[];
  searchQuery: string;
  filterMode: AppFilterMode;
  onSearchChange: (q: string) => void;
  onFilterChange: (mode: AppFilterMode) => void;
  onSelectApp: (app: InstalledApp) => void;
  onOpenStore: () => void;
  onOpenWebUiPreview: (app: InstalledApp) => void;
  isMockMode: boolean;
  folders?: AppFolder[];
  onChangeFolders?: (next: AppFolder[]) => void;
}

export function AppLauncherGrid({
  apps,
  searchQuery,
  filterMode,
  onSearchChange,
  onFilterChange,
  onSelectApp,
  onOpenStore,
  onOpenWebUiPreview,
  isMockMode,
  folders = [],
  onChangeFolders,
}: AppLauncherGridProps) {
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  const [folderModal, setFolderModal] = useState<
    | { open: false }
    | { open: true; mode: 'create' }
    | { open: true; mode: 'rename'; folder: AppFolder }
  >({ open: false });
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState<AppFolder | null>(null);
  const [moveMenuAppId, setMoveMenuAppId] = useState<string | null>(null);
  const [draggingAppKey, setDraggingAppKey] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const canManageFolders = Boolean(onChangeFolders);
  const visibleApps = useMemo(
    () => apps.filter((app) => !isHiddenSystemContainer(app)),
    [apps],
  );

  // If an opened folder was deleted, return to root view
  useEffect(() => {
    if (openFolderId && !folders.some((f) => f.id === openFolderId)) {
      setOpenFolderId(null);
    }
  }, [folders, openFolderId]);

  // Close the move-to-folder popover on outside click or Escape
  useEffect(() => {
    if (!moveMenuAppId) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setMoveMenuAppId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoveMenuAppId(null);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [moveMenuAppId]);

  const activeFolder = useMemo(
    () => (openFolderId ? folders.find((f) => f.id === openFolderId) ?? null : null),
    [folders, openFolderId],
  );

  const isFiltered = Boolean(searchQuery.trim()) || filterMode !== 'all';

  const matchesFilter = (app: InstalledApp) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      app.name.toLowerCase().includes(q) ||
      app.image.toLowerCase().includes(q) ||
      app.category.toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (filterMode === 'running') return app.status === 'running';
    if (filterMode === 'stopped') return app.status === 'stopped';
    if (filterMode === 'gpu') return app.gpuEnabled;
    return true;
  };

  const appsByFolderId = useMemo(() => {
    const map = new Map<string, InstalledApp[]>();
    for (const f of folders) map.set(f.id, []);
    for (const app of visibleApps) {
      const f = getFolderForApp(folders, app);
      if (f) {
        const bucket = map.get(f.id);
        if (bucket) bucket.push(app);
      }
    }
    return map;
  }, [folders, visibleApps]);

  const ungroupedApps = useMemo(
    () => visibleApps.filter((app) => !getFolderForApp(folders, app)),
    [folders, visibleApps],
  );

  const displayedApps = useMemo(() => {
    if (isFiltered) {
      return visibleApps.filter(matchesFilter);
    }
    if (activeFolder) {
      return (appsByFolderId.get(activeFolder.id) ?? []).filter(matchesFilter);
    }
    return ungroupedApps;
  }, [isFiltered, visibleApps, activeFolder, appsByFolderId, ungroupedApps, searchQuery, filterMode]);

  const runningCount = visibleApps.filter((a) => a.status === 'running').length;
  const gpuCount = visibleApps.filter((a) => a.gpuEnabled).length;

  const commitFolders = (next: AppFolder[]) => {
    onChangeFolders?.(next);
  };

  const handleSaveFolderModal = (name: string, color: AppFolderColor) => {
    if (!onChangeFolders) return;
    if (folderModal.open && folderModal.mode === 'rename') {
      commitFolders(renameFolder(folders, folderModal.folder.id, name, color));
    } else {
      const { folders: next } = createFolder(folders, name, color);
      commitFolders(next);
    }
  };

  const handleConfirmDeleteFolder = () => {
    if (!confirmDeleteFolder || !onChangeFolders) return;
    commitFolders(deleteFolder(folders, confirmDeleteFolder.id));
    if (openFolderId === confirmDeleteFolder.id) {
      setOpenFolderId(null);
    }
    setConfirmDeleteFolder(null);
  };

  const handleMoveAppToFolder = (app: InstalledApp, targetFolderId: string) => {
    if (!onChangeFolders) return;
    const key = getAppFolderKey(app);
    commitFolders(moveAppToFolder(folders, key, targetFolderId));
    setMoveMenuAppId(null);
  };

  const handleRemoveAppFromFolder = (app: InstalledApp) => {
    if (!onChangeFolders) return;
    const key = getAppFolderKey(app);
    commitFolders(removeAppFromFolder(folders, key));
    setMoveMenuAppId(null);
  };

  const extractDraggedKey = (e: React.DragEvent): string => {
    const custom = e.dataTransfer.getData(APP_DRAG_MIME);
    if (custom) return custom;
    const plain = e.dataTransfer.getData('text/plain');
    if (plain && !plain.includes('\n')) return plain;
    return draggingAppKey || '';
  };

  const handleAppDragStart = (e: React.DragEvent, app: InstalledApp) => {
    if (!canManageFolders) return;
    const key = getAppFolderKey(app);
    setDraggingAppKey(key);
    setMoveMenuAppId(null);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(APP_DRAG_MIME, key);
    e.dataTransfer.setData('text/plain', key);
  };

  const handleAppDragEnd = () => {
    setDraggingAppKey(null);
    setDragOverTarget(null);
  };

  const handleFolderDragOver = (e: React.DragEvent, folderId: string) => {
    if (!canManageFolders || !draggingAppKey) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverTarget !== folderId) {
      setDragOverTarget(folderId);
    }
  };

  const handleFolderDrop = (e: React.DragEvent, folderId: string) => {
    if (!canManageFolders) return;
    e.preventDefault();
    const key = extractDraggedKey(e);
    setDraggingAppKey(null);
    setDragOverTarget(null);
    if (!key) return;
    commitFolders(moveAppToFolder(folders, key, folderId));
  };

  const handleRootDrop = (e: React.DragEvent) => {
    if (!canManageFolders) return;
    e.preventDefault();
    const key = extractDraggedKey(e);
    setDraggingAppKey(null);
    setDragOverTarget(null);
    if (!key) return;
    commitFolders(removeAppFromFolder(folders, key));
  };

  const renderAppCard = (app: InstalledApp) => {
    const isRunning = app.status === 'running';
    const appKey = getAppFolderKey(app);
    const assignedFolder = getFolderForApp(folders, app);
    const isBeingDragged = draggingAppKey === appKey;
    const isMoveOpen = moveMenuAppId === app.id;

    return (
      <article
        key={app.id}
        data-testid={`app-card-${app.slug}`}
        draggable={canManageFolders}
        onDragStart={(e) => handleAppDragStart(e, app)}
        onDragEnd={handleAppDragEnd}
        className={`liquid-glass liquid-glass-specular liquid-glass-interactive flex flex-col justify-between p-5 transition-all duration-150 ${
          canManageFolders ? 'cursor-grab active:cursor-grabbing' : ''
        } ${isBeingDragged ? 'opacity-50 scale-[0.98] ring-1 ring-[var(--md-primary)]/50' : ''} ${
          isMoveOpen ? 'relative z-30' : 'relative'
        }`}
      >
        <div className="relative">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              {canManageFolders && (
                <GripVertical
                  size={14}
                  className="-ml-1.5 shrink-0 text-white/30 transition hover:text-white/60"
                  aria-hidden="true"
                />
              )}
              <AppIcon slug={app.slug} category={app.category} size="md" />
              <div className="min-w-0">
                <h2 className="truncate font-display text-base font-semibold text-white">
                  {app.name}
                </h2>
                <p className="truncate text-xs text-[var(--md-on-surface-variant)]">
                  {app.category}
                  {app.webPort ? (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">:{app.webPort}</span>
                    </>
                  ) : null}
                  {app.gpuEnabled ? (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span
                        title="GPU hardware passthrough enabled"
                        className="inline-flex items-center gap-1 font-medium text-[var(--md-primary)]"
                      >
                        <Zap size={10} aria-hidden="true" />
                        GPU
                      </span>
                    </>
                  ) : null}
                  {app.serviceCount && app.serviceCount > 1 ? (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span
                        title={`${app.serviceCount} services grouped in this stack`}
                        className="tabular-nums"
                      >
                        {app.serviceCount} services
                      </span>
                    </>
                  ) : null}
                </p>
              </div>
            </div>

            <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-white/80">
              <span
                className={`h-2 w-2 rounded-full ${
                  isRunning
                    ? 'ui-status-pulse-dot bg-[#9DE6B0] shadow-[0_0_8px_rgba(157,230,176,0.75)]'
                    : 'bg-[#FFABA2] shadow-[0_0_8px_rgba(255,171,162,0.55)]'
                }`}
                aria-hidden="true"
              />
              <span>{isRunning ? 'Running' : 'Stopped'}</span>
            </span>
          </div>

          <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[var(--md-on-surface-variant)]">
            {app.description}
          </p>

          {isFiltered && assignedFolder && (
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onFilterChange('all');
                setOpenFolderId(assignedFolder.id);
              }}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-white/80 transition hover:bg-white/12 hover:text-white cursor-pointer"
              title={`Open folder ${assignedFolder.name}`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  FOLDER_COLOR_SWATCHES[assignedFolder.color ?? 'lavender'].dot
                }`}
                aria-hidden="true"
              />
              <span className="truncate max-w-[140px]">{assignedFolder.name}</span>
            </button>
          )}
        </div>

        <div className="relative mt-4 flex items-center justify-between gap-2 border-t border-white/12 pt-3.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-mono text-[11px] text-[var(--md-on-surface-variant)]">
              {app.uptime}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {canManageFolders && (folders.length > 0 || assignedFolder) && (
              <div className="relative" ref={isMoveOpen ? menuContainerRef : null}>
                <button
                  type="button"
                  data-testid={`app-move-btn-${app.slug}`}
                  onClick={() => setMoveMenuAppId(isMoveOpen ? null : app.id)}
                  className="liquid-glass-btn inline-flex h-8 w-8 items-center justify-center text-white/75 hover:text-white cursor-pointer"
                  aria-label={`Move ${app.name} to folder`}
                  aria-expanded={isMoveOpen}
                  title="Move to folder"
                >
                  <FolderInput size={13} aria-hidden="true" />
                </button>
                {isMoveOpen && (
                  <div
                    role="menu"
                    aria-label={`Folder options for ${app.name}`}
                    className="liquid-glass absolute bottom-10 right-0 z-40 w-52 border border-white/18 p-1.5 shadow-2xl"
                  >
                    <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/45">
                      Move to folder
                    </p>
                    {folders.map((folder) => {
                      const inThisFolder = assignedFolder?.id === folder.id;
                      const swatch = FOLDER_COLOR_SWATCHES[folder.color ?? 'lavender'];
                      return (
                        <button
                          key={folder.id}
                          type="button"
                          role="menuitem"
                          onClick={() => handleMoveAppToFolder(app, folder.id)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-white/90 transition hover:bg-white/12 cursor-pointer"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${swatch.dot}`} aria-hidden="true" />
                            <span className="truncate">{folder.name}</span>
                          </span>
                          {inThisFolder && <Check size={13} className="shrink-0 text-[var(--md-primary)]" aria-hidden="true" />}
                        </button>
                      );
                    })}
                    {assignedFolder && (
                      <>
                        <div className="my-1 border-t border-white/10" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleRemoveAppFromFolder(app)}
                          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-[#FFABA2] transition hover:bg-[#FFABA2]/12 cursor-pointer"
                        >
                          <FolderMinus size={13} aria-hidden="true" />
                          <span>Remove from folder</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {app.webUrl && /^https?:\/\//i.test(app.webUrl) && isRunning && (
              isMockMode ? (
                <button
                  type="button"
                  onClick={() => onOpenWebUiPreview(app)}
                  className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap cursor-pointer"
                  aria-label={`Open ${app.name} Web UI`}
                >
                  <span>Open UI</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </button>
              ) : (
                <a
                  href={app.webUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap"
                  aria-label={`Open ${app.name} Web UI`}
                >
                  <span>Open UI</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              )
            )}
            <button
              type="button"
              onClick={() => onSelectApp(app)}
              className="liquid-glass-accent-btn inline-flex h-8 items-center gap-1.5 px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
              aria-label={`Manage ${app.name}`}
            >
              <SlidersHorizontal size={12} aria-hidden="true" />
              <span>Manage</span>
            </button>
          </div>
        </div>
      </article>
    );
  };

  const renderFolderCard = (folder: AppFolder) => {
    const folderApps = appsByFolderId.get(folder.id) ?? [];
    const folderRunning = folderApps.filter((a) => a.status === 'running').length;
    const previewApps = folderApps.slice(0, 4);
    const swatch = FOLDER_COLOR_SWATCHES[folder.color ?? 'lavender'];
    const isDropActive = dragOverTarget === folder.id;

    return (
      <article
        key={folder.id}
        data-testid={`folder-card-${folder.id}`}
        onDragOver={(e) => handleFolderDragOver(e, folder.id)}
        onDragEnter={(e) => handleFolderDragOver(e, folder.id)}
        onDragLeave={() => {
          if (dragOverTarget === folder.id) setDragOverTarget(null);
        }}
        onDrop={(e) => handleFolderDrop(e, folder.id)}
        className={`liquid-glass liquid-glass-specular group relative flex flex-col justify-between p-5 transition-all duration-150 ${
          isDropActive
            ? `scale-[1.02] ring-2 ${swatch.ring} bg-white/[0.12]`
            : 'liquid-glass-interactive'
        }`}
      >
        <div>
          <div className="flex items-start justify-between gap-3">
            <button
              type="button"
              onClick={() => setOpenFolderId(folder.id)}
              className="flex min-w-0 flex-1 items-center gap-3.5 text-left cursor-pointer"
              aria-label={`Open folder ${folder.name}`}
            >
              <div
                className={`grid h-12 w-12 shrink-0 grid-cols-2 grid-rows-2 place-items-center gap-1 rounded-2xl border border-white/12 p-1.5 ${swatch.tint}`}
              >
                {previewApps.length > 0 ? (
                  <>
                    {previewApps.map((app) => (
                      <div key={app.id} className="flex h-4 w-4 items-center justify-center overflow-hidden rounded-[5px]">
                        <AppIcon slug={app.slug} category={app.category} size="sm" />
                      </div>
                    ))}
                    {Array.from({ length: Math.max(0, 4 - previewApps.length) }).map((_, idx) => (
                      <span
                        key={idx}
                        className="h-3.5 w-3.5 rounded-[5px] bg-white/[0.06]"
                        aria-hidden="true"
                      />
                    ))}
                  </>
                ) : (
                  <div className="col-span-2 row-span-2 flex items-center justify-center text-white/65">
                    <Folder size={20} aria-hidden="true" />
                  </div>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${swatch.dot}`} aria-hidden="true" />
                  <h2 className="truncate font-display text-base font-semibold text-white">
                    {folder.name}
                  </h2>
                </div>
                <p className="mt-0.5 truncate text-xs text-[var(--md-on-surface-variant)]">
                  <span className="font-mono tabular-nums text-white/90">{folderApps.length}</span>{' '}
                  {folderApps.length === 1 ? 'app' : 'apps'}
                  {folderApps.length > 0 && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums text-white/90">{folderRunning}</span>{' '}
                      running
                    </>
                  )}
                </p>
              </div>
            </button>

            {canManageFolders && (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  data-testid={`folder-rename-${folder.id}`}
                  onClick={() => setFolderModal({ open: true, mode: 'rename', folder })}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-white/55 transition hover:bg-white/12 hover:text-white cursor-pointer"
                  aria-label={`Rename folder ${folder.name}`}
                  title="Rename folder"
                >
                  <Pencil size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  data-testid={`folder-delete-${folder.id}`}
                  onClick={() => setConfirmDeleteFolder(folder)}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-white/55 transition hover:bg-[#FFABA2]/15 hover:text-[#FFABA2] cursor-pointer"
                  aria-label={`Delete folder ${folder.name}`}
                  title="Delete folder"
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          <p className="mt-3 text-xs leading-relaxed text-[var(--md-on-surface-variant)]">
            {isDropActive
              ? 'Release to move this app into the folder.'
              : folderApps.length === 0
                ? 'Drag any app card here or use the folder menu to organize it.'
                : folderApps
                    .slice(0, 3)
                    .map((a) => a.name)
                    .join(', ') + (folderApps.length > 3 ? ` +${folderApps.length - 3} more` : '')}
          </p>
        </div>

        <div className="relative mt-4 flex items-center justify-between gap-3 border-t border-white/12 pt-3.5">
          <span className="text-[11px] font-medium text-white/55">
            {isDropActive ? 'Drop app here' : 'Folder'}
          </span>
          <button
            type="button"
            onClick={() => setOpenFolderId(folder.id)}
            className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 px-3.5 text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            <FolderOpen size={13} aria-hidden="true" />
            <span>Open</span>
          </button>
        </div>
      </article>
    );
  };

  return (
    <section aria-label="Installed Applications" className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          {activeFolder && !isFiltered ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOpenFolderId(null)}
                className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 px-3 text-xs font-medium cursor-pointer"
              >
                <ArrowLeft size={13} aria-hidden="true" />
                <span>All Apps</span>
              </button>
              <div className="flex items-center gap-2 pl-1">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    FOLDER_COLOR_SWATCHES[activeFolder.color ?? 'lavender'].dot
                  }`}
                  aria-hidden="true"
                />
                <h1 className="font-display text-xl font-semibold tracking-tight text-white">
                  {activeFolder.name}
                </h1>
              </div>
              {canManageFolders && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFolderModal({ open: true, mode: 'rename', folder: activeFolder })}
                    className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 px-2.5 text-xs text-white/80 hover:text-white cursor-pointer"
                    aria-label="Rename current folder"
                  >
                    <Pencil size={12} aria-hidden="true" />
                    <span className="hidden sm:inline">Rename</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteFolder(activeFolder)}
                    className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 px-2.5 text-xs text-[#FFABA2] hover:bg-[#FFABA2]/12 cursor-pointer"
                    aria-label="Delete current folder"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    <span className="hidden sm:inline">Delete</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <h1 className="font-display text-xl font-semibold tracking-tight text-white">
                Apps & Services
              </h1>
              <p className="mt-0.5 text-xs text-[var(--md-on-surface-variant)]">
                <span className="font-mono tabular-nums text-white/95">{runningCount}</span> running
                <span aria-hidden="true"> · </span>
                <span className="font-mono tabular-nums text-white/95">{visibleApps.length}</span>{' '}
                {visibleApps.length === 1 ? 'app' : 'apps'}
                {folders.length > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums text-white/95">{folders.length}</span>{' '}
                    {folders.length === 1 ? 'folder' : 'folders'}
                  </>
                )}
                <span aria-hidden="true"> · </span>
                <span className="font-mono tabular-nums text-white/95">{gpuCount}</span> GPU accelerated
              </p>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Search Field */}
          <div className="relative flex-1 min-w-[160px] sm:w-52 sm:flex-none">
            <Search
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/60"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter containers..."
              aria-label="Filter installed containers"
              className="liquid-glass-input h-10 w-full pl-10 pr-4 text-xs text-white placeholder:text-white/50"
            />
          </div>

          {/* Adaptive Segmented Filter Group */}
          <div
            role="group"
            aria-label="Filter containers by state"
            className="liquid-glass ui-segmented-group flex items-center gap-1 rounded-full p-1"
          >
            {(
              [
                ['all', 'All'],
                ['running', 'Running'],
                ['stopped', 'Stopped'],
                ['gpu', 'GPU'],
              ] as const
            ).map(([key, label]) => {
              const active = filterMode === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onFilterChange(key)}
                  className={`px-3 py-1.5 text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'liquid-glass-accent-btn font-semibold'
                      : 'rounded-full text-white/75 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {canManageFolders && (
            <button
              type="button"
              data-testid="new-folder-btn"
              onClick={() => setFolderModal({ open: true, mode: 'create' })}
              className="liquid-glass-btn inline-flex h-10 items-center gap-1.5 px-3.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderPlus size={15} aria-hidden="true" />
              <span>New Folder</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenStore}
            className="liquid-glass-accent-btn inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus size={15} aria-hidden="true" />
            <span>App Store</span>
          </button>
        </div>
      </div>

      {/* Drag-out bar while dragging inside an open folder */}
      {activeFolder && !isFiltered && draggingAppKey && (
        <div
          data-testid="remove-from-folder-dropzone"
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setDragOverTarget('__root__');
          }}
          onDragLeave={() => {
            if (dragOverTarget === '__root__') setDragOverTarget(null);
          }}
          onDrop={handleRootDrop}
          className={`flex items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-3 text-xs font-medium transition ${
            dragOverTarget === '__root__'
              ? 'border-[#FFABA2] bg-[#FFABA2]/15 text-white'
              : 'border-white/25 bg-white/[0.04] text-white/75'
          }`}
        >
          <FolderMinus size={15} aria-hidden="true" />
          <span>Drop here to remove from &ldquo;{activeFolder.name}&rdquo;</span>
        </div>
      )}

      {/* Main Grid */}
      {activeFolder && !isFiltered ? (
        displayedApps.length === 0 ? (
          <div className="liquid-glass flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/8 text-white/60">
              <Folder size={22} aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-medium text-white">
              &ldquo;{activeFolder.name}&rdquo; is empty
            </p>
            <p className="mt-1 max-w-sm text-xs text-[var(--md-on-surface-variant)]">
              Go back to All Apps and drag any container onto this folder card, or use the folder icon on an app card to move it in.
            </p>
            <button
              type="button"
              onClick={() => setOpenFolderId(null)}
              className="liquid-glass-accent-btn mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <ArrowLeft size={13} aria-hidden="true" />
              <span>Back to All Apps</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {displayedApps.map(renderAppCard)}
          </div>
        )
      ) : !isFiltered && folders.length === 0 && displayedApps.length === 0 ? (
        <div className="liquid-glass flex flex-col items-center justify-center px-6 py-12 text-center">
          <p className="text-sm font-medium text-white">No applications installed yet</p>
          <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
            Browse the App Store to deploy self-hosted containers with one click.
          </p>
          <button
            type="button"
            onClick={onOpenStore}
            className="liquid-glass-accent-btn mt-4 px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            Browse App Store
          </button>
        </div>
      ) : isFiltered && displayedApps.length === 0 ? (
        <div className="liquid-glass flex flex-col items-center justify-center px-6 py-12 text-center">
          <p className="text-sm font-medium text-white">
            No containers match your current filter
          </p>
          <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
            Clear your search query or install a self-hosted service from the App Store.
          </p>
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onFilterChange('all');
              }}
              className="liquid-glass-btn px-4 py-2 text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={onOpenStore}
              className="liquid-glass-accent-btn px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              Browse App Store
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {!isFiltered && folders.map(renderFolderCard)}
          {displayedApps.map(renderAppCard)}
        </div>
      )}

      {/* Create / Rename Folder Modal */}
      <AppFolderModal
        open={folderModal.open}
        mode={folderModal.open ? folderModal.mode : 'create'}
        initialName={
          folderModal.open && folderModal.mode === 'rename' ? folderModal.folder.name : ''
        }
        initialColor={
          folderModal.open && folderModal.mode === 'rename'
            ? folderModal.folder.color ?? 'lavender'
            : 'lavender'
        }
        onClose={() => setFolderModal({ open: false })}
        onSave={handleSaveFolderModal}
      />

      {/* Delete Folder Confirm Modal */}
      {confirmDeleteFolder && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-folder-title"
          onClick={() => setConfirmDeleteFolder(null)}
        >
          <div
            className="liquid-glass w-full max-w-sm border border-white/15 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="delete-folder-title"
              className="font-display text-base font-semibold text-white"
            >
              Delete &ldquo;{confirmDeleteFolder.name}&rdquo;?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[var(--md-on-surface-variant)]">
              Apps inside this folder will move back to the main launcher. No containers or app data will be stopped or deleted.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteFolder(null)}
                className="liquid-glass-btn h-9 px-4 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-delete-folder-btn"
                onClick={handleConfirmDeleteFolder}
                className="inline-flex h-9 items-center rounded-full bg-[#FFABA2]/20 px-4 text-xs font-semibold text-[#FFD2CC] ring-1 ring-[#FFABA2]/40 transition hover:bg-[#FFABA2]/30 cursor-pointer"
              >
                Delete Folder
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
