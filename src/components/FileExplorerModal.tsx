import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronRight,
  Download,
  Edit3,
  Eraser,
  Eye,
  EyeOff,
  File as FileIcon,
  Folder,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  List,
  Lock,
  Network,
  RefreshCw,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  createFolder,
  deleteEntry,
  downloadFile,
  fetchDrives,
  fetchFiles,
  mountDrive,
  renameEntry,
  unmountDrive,
  uploadFile,
} from '../services/serverOsClient';
import { BlockDevice, DrivesResponse, FileEntry, FileListingResponse } from '../types/serverOs';
import {
  getBlockDeviceHiddenReason,
  getMountedDriveHiddenReason,
  partitionBlockDevices,
  partitionMountedDrives,
} from '../utils/driveFilters';
import { isCriticalSystemPath, isSystemMountProtected } from '../utils/pathGuard';
import { DriveFormatModal } from './DriveFormatModal';
import { SmbShareModal } from './SmbShareModal';

interface FileExplorerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type ExplorerTab = 'files' | 'drives';
type ViewMode = 'list' | 'grid';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function FileExplorerModal({ isOpen, onClose }: FileExplorerModalProps) {
  const [activeTab, setActiveTab] = useState<ExplorerTab>('files');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [currentPath, setCurrentPath] = useState<string>('/mnt/pool');
  const [listing, setListing] = useState<FileListingResponse>({
    currentPath: '/mnt/pool',
    parentPath: '/mnt',
    entries: [],
  });
  const [drives, setDrives] = useState<DrivesResponse>({
    mounted: [],
    blockDevices: [],
    appsBaseDir: '/opt/server-os/apps',
  });
  const [loading, setLoading] = useState(false);
  const [drivesLoading, setDrivesLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // New folder state
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  // Inline rename state
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Inline delete confirm state
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);

  // Mount label inputs per block device
  const [mountLabels, setMountLabels] = useState<Record<string, string>>({});
  const [busyDevice, setBusyDevice] = useState<string | null>(null);
  const [smbTargetFolder, setSmbTargetFolder] = useState<string | null>(null);
  const [showHiddenDrives, setShowHiddenDrives] = useState(false);
  const [formatTarget, setFormatTarget] = useState<BlockDevice | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadDrives = useCallback(async () => {
    setDrivesLoading(true);
    try {
      const data = await fetchDrives();
      if (data && (Array.isArray(data.mounted) || Array.isArray(data.blockDevices))) {
        setDrives({
          mounted: Array.isArray(data.mounted) ? data.mounted : [],
          blockDevices: Array.isArray(data.blockDevices) ? data.blockDevices : [],
          appsBaseDir: data.appsBaseDir || '/opt/server-os/apps',
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load storage drives.');
    } finally {
      setDrivesLoading(false);
    }
  }, []);

  const loadDirectory = useCallback(async (targetPath: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchFiles(targetPath);
      setListing({
        currentPath: data?.currentPath || targetPath || '/',
        parentPath: data?.parentPath ?? null,
        entries: Array.isArray(data?.entries) ? data.entries : [],
      });
      setCurrentPath(data?.currentPath || targetPath || '/');
      setConfirmDeletePath(null);
      setRenamingPath(null);
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to list directory.');
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const initializedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      initializedRef.current = false;
      return;
    }
    if (initializedRef.current) return;
    initializedRef.current = true;

    let cancelled = false;
    const bootstrap = async () => {
      const drivesPromise = fetchDrives().catch(() => null);
      const ok = await loadDirectory(currentPath);
      const driveData = await drivesPromise;
      if (cancelled) return;
      if (driveData) {
        setDrives({
          mounted: Array.isArray(driveData.mounted) ? driveData.mounted : [],
          blockDevices: Array.isArray(driveData.blockDevices) ? driveData.blockDevices : [],
          appsBaseDir: driveData.appsBaseDir || '/opt/server-os/apps',
        });
      }
      if (!ok && currentPath === '/mnt/pool') {
        const mountedList = Array.isArray(driveData?.mounted) ? driveData.mounted : [];
        const { visible } = partitionMountedDrives(mountedList);
        const fallback = visible[0]?.mount || mountedList[0]?.mount || '/';
        await loadDirectory(fallback);
      }
    };
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [isOpen, currentPath, loadDirectory]);

  if (!isOpen) return null;

  const { visible: visibleMountedDrives, hidden: hiddenMountedDrives } = partitionMountedDrives(
    drives.mounted,
  );
  const { visible: visibleBlockDevices, hidden: hiddenBlockDevices } = partitionBlockDevices(
    drives.blockDevices,
  );
  const displayedMountedDrives = showHiddenDrives ? drives.mounted : visibleMountedDrives;
  const displayedBlockDevices = showHiddenDrives ? drives.blockDevices : visibleBlockDevices;

  const breadcrumbs =
    listing.currentPath === '/'
      ? [{ label: '/', path: '/' }]
      : [
          { label: '/', path: '/' },
          ...listing.currentPath
            .split('/')
            .filter(Boolean)
            .map((segment, index, arr) => ({
              label: segment,
              path: `/${arr.slice(0, index + 1).join('/')}`,
            })),
        ];

  const handleCreateFolder = async (e: FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setErrorMsg(null);
    try {
      await createFolder(listing.currentPath, newFolderName.trim());
      setNewFolderName('');
      setCreatingFolder(false);
      setStatusMsg(`Created folder "${newFolderName.trim()}"`);
      await loadDirectory(listing.currentPath);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create folder.');
    }
  };

  const handleRenameSubmit = async (entry: FileEntry) => {
    if (!renameValue.trim() || renameValue.trim() === entry.name) {
      setRenamingPath(null);
      return;
    }
    setErrorMsg(null);
    try {
      await renameEntry(entry.path, renameValue.trim());
      setRenamingPath(null);
      setStatusMsg(`Renamed "${entry.name}" to "${renameValue.trim()}"`);
      await loadDirectory(listing.currentPath);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to rename item.');
    }
  };

  const handleDeleteEntry = async (entry: FileEntry) => {
    setErrorMsg(null);
    try {
      await deleteEntry(entry.path);
      setConfirmDeletePath(null);
      setStatusMsg(`Deleted "${entry.name}"`);
      await loadDirectory(listing.currentPath);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete item.');
    }
  };

  const handleUploadChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const buffer = await file.arrayBuffer();
      const base64 = arrayBufferToBase64(buffer);
      await uploadFile(listing.currentPath, file.name, base64, file.size);
      setStatusMsg(`Uploaded "${file.name}"`);
      await loadDirectory(listing.currentPath);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      e.target.value = '';
    }
  };

  const handleMount = async (devicePath: string, fallbackLabel: string, uuid?: string) => {
    setBusyDevice(devicePath);
    setErrorMsg(null);
    try {
      const chosenLabel = (mountLabels[devicePath] ?? fallbackLabel) || 'drive';
      const res = await mountDrive(devicePath, chosenLabel, uuid);
      setStatusMsg(
        res.persistedInFstab
          ? `Mounted ${devicePath} at ${res.mountPoint} and saved UUID to /etc/fstab`
          : `Mounted ${devicePath} at ${res.mountPoint}`,
      );
      await loadDrives();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to mount block device.');
    } finally {
      setBusyDevice(null);
    }
  };

  const handleUnmount = async (mountPoint: string) => {
    setBusyDevice(mountPoint);
    setErrorMsg(null);
    try {
      await unmountDrive(mountPoint);
      setStatusMsg(`Unmounted ${mountPoint}`);
      await loadDrives();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to unmount filesystem.');
    } finally {
      setBusyDevice(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="files-explorer-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#05080f]/52 backdrop-blur-md p-3 sm:p-5"
    >
      <div className="flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl liquid-glass-sheet ">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.14] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: 'var(--md-primary-container)',
                color: 'var(--md-on-primary-container)',
              }}
              aria-hidden="true"
            >
              <HardDrive size={19} />
            </div>
            <div>
              <h2
                id="files-explorer-title"
                className="font-display text-lg font-semibold text-[var(--md-on-surface)]"
              >
                Files & Storage Drives
              </h2>
              <p className="text-xs text-[var(--md-on-surface-variant)]">
                Browse host directories, transfer files, and manage physical partitions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Segmented Tab Switch: File Browser | Drive Manager */}
            <div
              role="group"
              aria-label="Files view mode"
              className="flex items-center gap-1 rounded-full border border-white/[0.14] bg-black/30 p-1"
            >
              <button
                type="button"
                onClick={() => setActiveTab('files')}
                style={
                  activeTab === 'files'
                    ? {
                        backgroundColor: 'var(--md-primary-container)',
                        color: 'var(--md-on-primary-container)',
                      }
                    : undefined
                }
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'files'
                    ? ''
                    : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                }`}
              >
                File Browser
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('drives');
                  void loadDrives();
                }}
                style={
                  activeTab === 'drives'
                    ? {
                        backgroundColor: 'var(--md-primary-container)',
                        color: 'var(--md-on-primary-container)',
                      }
                    : undefined
                }
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'drives'
                    ? ''
                    : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                }`}
              >
                Drive Manager
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Files & Drives"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.11] text-[var(--md-on-surface-variant)] hover:bg-white/[0.19] hover:text-[var(--md-on-surface)]"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Main Split Layout */}
        <div className="flex flex-1 overflow-hidden flex-col md:flex-row">
          {/* Left Sidebar: Mounted Pools & Quick Locations */}
          <aside className="max-h-48 w-full shrink-0 overflow-y-auto border-b border-white/[0.14] bg-white/[0.055] p-4 md:max-h-none md:w-68 md:border-b-0 md:border-r">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--md-on-surface-variant)]">
                Mounted Drives
              </span>
              <div className="flex items-center gap-1">
                {hiddenMountedDrives.length > 0 && (
                  <button
                    type="button"
                    data-testid="toggle-hidden-sidebar-drives"
                    onClick={() => setShowHiddenDrives((prev) => !prev)}
                    aria-label={
                      showHiddenDrives
                        ? 'Hide system mounts and drives'
                        : `Show ${hiddenMountedDrives.length} hidden system ${hiddenMountedDrives.length === 1 ? 'mount' : 'mounts'}`
                    }
                    aria-pressed={showHiddenDrives}
                    title={
                      showHiddenDrives
                        ? 'Hide system mounts'
                        : `Show ${hiddenMountedDrives.length} hidden system ${hiddenMountedDrives.length === 1 ? 'mount' : 'mounts'}`
                    }
                    style={
                      showHiddenDrives
                        ? {
                            backgroundColor: 'var(--md-primary-container)',
                            color: 'var(--md-on-primary-container)',
                          }
                        : undefined
                    }
                    className={`flex h-7 items-center gap-1 rounded-full px-2 text-[10px] font-medium transition-colors cursor-pointer ${
                      showHiddenDrives
                        ? ''
                        : 'text-[var(--md-on-surface-variant)] hover:bg-white/[0.14] hover:text-[var(--md-on-surface)]'
                    }`}
                  >
                    {showHiddenDrives ? <Eye size={12} aria-hidden="true" /> : <EyeOff size={12} aria-hidden="true" />}
                    <span className="font-mono tabular-nums">{hiddenMountedDrives.length}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={loadDrives}
                  aria-label="Refresh mounted drives"
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-white/[0.14] hover:text-[var(--md-on-surface)]"
                >
                  <RefreshCw size={12} />
                </button>
              </div>
            </div>

            <div className="mt-2.5 space-y-2">
              {displayedMountedDrives.map((drive) => {
                const hiddenReason = getMountedDriveHiddenReason(drive);
                const isSelected =
                  activeTab === 'files' &&
                  (listing.currentPath === drive.mount ||
                    (drive.mount !== '/' && listing.currentPath.startsWith(`${drive.mount}/`)));

                return (
                  <button
                    key={drive.mount}
                    type="button"
                    onClick={() => {
                      setActiveTab('files');
                      loadDirectory(drive.mount);
                    }}
                    style={
                      isSelected
                        ? {
                            backgroundColor: 'var(--md-secondary-container)',
                            color: 'var(--md-on-secondary-container)',
                          }
                        : undefined
                    }
                    className={`w-full rounded-2xl border p-3 text-left transition-colors ${
                      hiddenReason ? 'border-dashed border-white/[0.16] opacity-75' : 'border-white/[0.14]'
                    } ${
                      isSelected ? '' : 'bg-black/30 hover:bg-white/[0.14]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs font-semibold text-[var(--md-on-surface)]">
                        {drive.mount}
                      </span>
                      <span className="rounded-full bg-white/[0.11] px-2 py-0.5 font-mono text-[10px] text-[var(--md-on-surface-variant)] shrink-0">
                        {hiddenReason || drive.type}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--md-on-surface-variant)]">
                      {drive.fs}
                      {hiddenReason ? ` · ${drive.type}` : ''}
                    </p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.11]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, Math.round(drive.usePercent))}%`,
                          backgroundColor: 'var(--md-primary)',
                        }}
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[var(--md-on-surface-variant)] tabular-nums">
                      <span>{formatBytes(drive.usedBytes)} used</span>
                      <span>{formatBytes(drive.sizeBytes)}</span>
                    </div>
                  </button>
                );
              })}

              {/* Quick App Data Shortcut */}
              <button
                type="button"
                onClick={() => {
                  setActiveTab('files');
                  loadDirectory(drives.appsBaseDir || '/opt/server-os/apps');
                }}
                style={
                  activeTab === 'files' &&
                  listing.currentPath.startsWith(drives.appsBaseDir || '/opt/server-os/apps')
                    ? {
                        backgroundColor: 'var(--md-secondary-container)',
                        color: 'var(--md-on-secondary-container)',
                      }
                    : undefined
                }
                className="flex w-full items-center gap-2.5 rounded-2xl border border-white/[0.14] bg-black/30 p-3 text-left transition-colors hover:bg-white/[0.14]"
              >
                <Folder size={15} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                <div className="min-w-0">
                  <span className="block text-xs font-semibold text-[var(--md-on-surface)]">
                    App Data Stacks
                  </span>
                  <span className="block truncate font-mono text-[10px] text-[var(--md-on-surface-variant)]">
                    {drives.appsBaseDir || '/opt/server-os/apps'}
                  </span>
                </div>
              </button>
            </div>
          </aside>

          {/* Right Main Pane */}
          <div className="flex flex-1 flex-col overflow-hidden bg-black/30">
            {errorMsg && (
              <div className="border-b border-[#FFB4AB]/30 bg-[#3A2326] px-5 py-2.5 text-xs text-[#FFDAD6]">
                {errorMsg}
              </div>
            )}
            {statusMsg && !errorMsg && (
              <div className="flex items-center justify-between border-b border-white/[0.14] bg-white/[0.055] px-5 py-2 text-xs text-[#C2F1CB]">
                <span>{statusMsg}</span>
                <button
                  type="button"
                  onClick={() => setStatusMsg(null)}
                  className="text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]"
                >
                  Dismiss
                </button>
              </div>
            )}

            {activeTab === 'files' ? (
              <>
                {/* Breadcrumb & File Action Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.14] bg-white/[0.055] px-5 py-3">
                  {/* Breadcrumbs */}
                  <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs">
                    {listing.parentPath && (
                      <button
                        type="button"
                        onClick={() => loadDirectory(listing.parentPath!)}
                        aria-label="Go to parent directory"
                        className="mr-1 flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.11] text-[var(--md-on-surface)] hover:bg-white/[0.19]"
                      >
                        <ArrowUp size={14} />
                      </button>
                    )}

                    {breadcrumbs.map((crumb, idx) => (
                      <div key={crumb.path} className="flex items-center gap-1">
                        {idx > 0 && (
                          <ChevronRight
                            size={13}
                            className="text-[#8E9099]"
                            aria-hidden="true"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => loadDirectory(crumb.path)}
                          className={`rounded-full px-2.5 py-1 font-mono text-xs transition-colors ${
                            idx === breadcrumbs.length - 1
                              ? 'bg-white/[0.11] font-semibold text-[var(--md-on-surface)]'
                              : 'text-[var(--md-on-surface-variant)] hover:bg-white/[0.14] hover:text-[var(--md-on-surface)]'
                          }`}
                        >
                          {crumb.label}
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Toolbar Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isCriticalSystemPath(listing.currentPath)}
                      onClick={() => setSmbTargetFolder(listing.currentPath)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.11] px-3.5 text-xs font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19] disabled:opacity-40 whitespace-nowrap"
                    >
                      <Network size={13} aria-hidden="true" />
                      <span>Network Share (SMB)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setCreatingFolder((prev) => !prev);
                        setNewFolderName('');
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.11] px-3.5 text-xs font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19] whitespace-nowrap"
                    >
                      <FolderPlus size={13} aria-hidden="true" />
                      <span>New Folder</span>
                    </button>

                    <input
                      ref={fileInputRef}
                      type="file"
                      onChange={handleUploadChange}
                      className="hidden"
                      aria-label="Upload file to current folder"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        backgroundColor: 'var(--md-primary-container)',
                        color: 'var(--md-on-primary-container)',
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                    >
                      <Upload size={13} aria-hidden="true" />
                      <span>Upload</span>
                    </button>

                    {/* List / Grid Toggle */}
                    <div
                      role="group"
                      aria-label="File view layout"
                      className="flex items-center gap-0.5 rounded-full border border-white/[0.14] bg-black/30 p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => setViewMode('list')}
                        aria-label="List view"
                        aria-pressed={viewMode === 'list'}
                        className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                          viewMode === 'list'
                            ? 'bg-white/[0.11] text-[var(--md-on-surface)]'
                            : 'text-[var(--md-on-surface-variant)]'
                        }`}
                      >
                        <List size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('grid')}
                        aria-label="Grid view"
                        aria-pressed={viewMode === 'grid'}
                        className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                          viewMode === 'grid'
                            ? 'bg-white/[0.11] text-[var(--md-on-surface)]'
                            : 'text-[var(--md-on-surface-variant)]'
                        }`}
                      >
                        <LayoutGrid size={13} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Inline New Folder Creation Bar */}
                {creatingFolder && (
                  <form
                    onSubmit={handleCreateFolder}
                    className="flex items-center gap-2 border-b border-white/[0.14] bg-white/[0.065] px-5 py-2.5"
                  >
                    <FolderPlus size={15} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="Folder name (e.g., backups)"
                      aria-label="New folder name"
                      autoFocus
                      className="h-8 flex-1 rounded-full border border-white/[0.14] bg-black/30 px-3.5 text-xs text-[var(--md-on-surface)] placeholder:text-[#8E9099] focus:border-[var(--md-primary)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      style={{
                        backgroundColor: 'var(--md-primary)',
                        color: 'var(--md-on-primary)',
                      }}
                      className="h-8 rounded-full px-4 text-xs font-semibold"
                    >
                      Create
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreatingFolder(false)}
                      className="h-8 rounded-full bg-white/[0.11] px-3 text-xs text-[var(--md-on-surface-variant)]"
                    >
                      Cancel
                    </button>
                  </form>
                )}

                {/* Directory Contents */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-5">
                  {loading ? (
                    <div className="space-y-2">
                      {[0, 1, 2, 3].map((i) => (
                        <div
                          key={i}
                          className="h-11 animate-pulse rounded-2xl bg-white/[0.065]"
                        />
                      ))}
                    </div>
                  ) : listing.entries.length === 0 ? (
                    <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-10 text-center">
                      <p className="text-sm font-medium text-[var(--md-on-surface)]">
                        This directory is empty
                      </p>
                      <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
                        Create a new folder or upload files directly to {listing.currentPath}.
                      </p>
                    </div>
                  ) : viewMode === 'list' ? (
                    <div className="overflow-x-auto rounded-2xl border border-white/[0.14] bg-white/[0.065]">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/[0.14] bg-white/[0.055] text-[var(--md-on-surface-variant)]">
                          <tr>
                            <th className="px-4 py-3 font-medium">Name</th>
                            <th className="hidden sm:table-cell px-4 py-3 font-medium">Permissions</th>
                            <th className="px-4 py-3 font-medium">Size</th>
                            <th className="hidden md:table-cell px-4 py-3 font-medium">Modified</th>
                            <th className="px-4 py-3 text-right font-medium">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--md-outline-variant)]">
                          {listing.entries.map((entry) => {
                            const isRenaming = renamingPath === entry.path;
                            const isConfirmingDel = confirmDeletePath === entry.path;

                            return (
                              <tr
                                key={entry.path}
                                className="transition-colors hover:bg-white/[0.14]/70"
                              >
                                <td className="px-4 py-2.5">
                                  {isRenaming ? (
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        value={renameValue}
                                        onChange={(e) => setRenameValue(e.target.value)}
                                        aria-label={`Rename ${entry.name}`}
                                        autoFocus
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') handleRenameSubmit(entry);
                                          if (e.key === 'Escape') setRenamingPath(null);
                                        }}
                                        className="h-7 w-44 rounded-full border border-[var(--md-primary)] bg-black/30 px-3 text-xs text-[var(--md-on-surface)] focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => handleRenameSubmit(entry)}
                                        aria-label="Save rename"
                                        className="flex h-7 w-7 items-center justify-center rounded-full bg-[#243B2C] text-[#C2F1CB]"
                                      >
                                        <Check size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setRenamingPath(null)}
                                        aria-label="Cancel rename"
                                        className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.11] text-[var(--md-on-surface-variant)]"
                                      >
                                        <X size={12} />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (entry.isDirectory) {
                                          loadDirectory(entry.path);
                                        } else {
                                          downloadFile(entry.path, entry.name);
                                        }
                                      }}
                                      className="flex items-center gap-2.5 text-left font-medium text-[var(--md-on-surface)] hover:underline"
                                    >
                                      {entry.isDirectory ? (
                                        <Folder
                                          size={16}
                                          style={{ color: 'var(--md-primary)' }}
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <FileIcon
                                          size={15}
                                          className="text-[var(--md-on-surface-variant)]"
                                          aria-hidden="true"
                                        />
                                      )}
                                      <span>{entry.name}</span>
                                      {entry.protected && (
                                        <span
                                          title="Protected OS system path"
                                          className="inline-flex items-center gap-1 rounded-full bg-white/[0.11] px-2 py-0.5 text-[10px] text-[var(--md-on-surface-variant)]"
                                        >
                                          <Shield size={10} />
                                          <span>System</span>
                                        </span>
                                      )}
                                    </button>
                                  )}
                                </td>
                                <td className="hidden sm:table-cell px-4 py-2.5 font-mono text-[11px] text-[var(--md-on-surface-variant)]">
                                  {entry.permissions}
                                </td>
                                <td className="px-4 py-2.5 font-mono tabular-nums text-[var(--md-on-surface-variant)]">
                                  {entry.isDirectory ? '—' : formatBytes(entry.size)}
                                </td>
                                <td className="hidden md:table-cell px-4 py-2.5 text-[var(--md-on-surface-variant)]">
                                  {formatDate(entry.modifiedAt)}
                                </td>
                                <td className="px-4 py-2.5 text-right">
                                  {isConfirmingDel ? (
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteEntry(entry)}
                                        className="rounded-full bg-[#FFB4AB] px-2.5 py-1 text-[11px] font-semibold text-[#690005]"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeletePath(null)}
                                        className="rounded-full bg-white/[0.11] px-2.5 py-1 text-[11px] text-[var(--md-on-surface-variant)]"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="inline-flex items-center gap-1">
                                      {entry.isDirectory ? (
                                        <button
                                          type="button"
                                          disabled={entry.protected}
                                          onClick={() => setSmbTargetFolder(entry.path)}
                                          aria-label={`Share ${entry.name} over SMB`}
                                          title="Network Share (SMB)"
                                          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-white/[0.19] hover:text-[var(--md-on-surface)] disabled:opacity-30"
                                        >
                                          <Network size={13} />
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => downloadFile(entry.path, entry.name)}
                                          aria-label={`Download ${entry.name}`}
                                          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-white/[0.19] hover:text-[var(--md-on-surface)]"
                                        >
                                          <Download size={13} />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={entry.protected}
                                        onClick={() => {
                                          setRenamingPath(entry.path);
                                          setRenameValue(entry.name);
                                          setConfirmDeletePath(null);
                                        }}
                                        aria-label={`Rename ${entry.name}`}
                                        className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-white/[0.19] hover:text-[var(--md-on-surface)] disabled:opacity-30"
                                      >
                                        <Edit3 size={13} />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={entry.protected}
                                        onClick={() => setConfirmDeletePath(entry.path)}
                                        aria-label={`Delete ${entry.name}`}
                                        className="flex h-7 w-7 items-center justify-center rounded-full text-[#FFB4AB] hover:bg-[#3A2326] disabled:opacity-30"
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      {listing.entries.map((entry) => (
                        <div
                          key={entry.path}
                          className="flex flex-col justify-between rounded-3xl border border-white/[0.14] bg-white/[0.065] p-3.5 transition-colors hover:bg-white/[0.14]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (entry.isDirectory) loadDirectory(entry.path);
                              else downloadFile(entry.path, entry.name);
                            }}
                            className="flex flex-col items-start text-left"
                          >
                            <div className="flex w-full items-center justify-between">
                              {entry.isDirectory ? (
                                <Folder size={24} style={{ color: 'var(--md-primary)' }} />
                              ) : (
                                <FileIcon size={22} className="text-[var(--md-on-surface-variant)]" />
                              )}
                              {entry.protected && (
                                <Lock size={12} className="text-[var(--md-on-surface-variant)]" />
                              )}
                            </div>
                            <span className="mt-2.5 w-full truncate text-xs font-semibold text-[var(--md-on-surface)]">
                              {entry.name}
                            </span>
                            <span className="mt-0.5 font-mono text-[11px] text-[var(--md-on-surface-variant)]">
                              {entry.isDirectory ? 'Folder' : formatBytes(entry.size)}
                            </span>
                          </button>

                          <div className="mt-3 flex items-center justify-end gap-1 border-t border-white/[0.14] pt-2">
                            {!entry.isDirectory && (
                              <button
                                type="button"
                                onClick={() => downloadFile(entry.path, entry.name)}
                                aria-label={`Download ${entry.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-white/[0.19]"
                              >
                                <Download size={12} />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={entry.protected}
                              onClick={() => handleDeleteEntry(entry)}
                              aria-label={`Delete ${entry.name}`}
                              className="flex h-7 w-7 items-center justify-center rounded-full text-[#FFB4AB] hover:bg-[#3A2326] disabled:opacity-30"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* Drive Management View (lsblk physical block devices) */
              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-semibold text-[var(--md-on-surface)]">
                      Physical Block Devices (lsblk)
                    </h3>
                    <p className="text-xs text-[var(--md-on-surface-variant)]">
                      Mount partitions under <span className="font-mono">/mnt/&lt;label&gt;</span> or unmount external volumes
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      data-testid="toggle-hidden-drives-btn"
                      onClick={() => setShowHiddenDrives((prev) => !prev)}
                      aria-label={
                        showHiddenDrives
                          ? 'Hide system drives and mounts'
                          : `Show ${hiddenBlockDevices.length} hidden system drives and mounts`
                      }
                      aria-pressed={showHiddenDrives}
                      title={
                        showHiddenDrives
                          ? 'Hide loop, boot, swap, and system mounts'
                          : `Show ${hiddenBlockDevices.length} hidden loop, boot, swap, and system mounts`
                      }
                      style={
                        showHiddenDrives
                          ? {
                              backgroundColor: 'var(--md-primary-container)',
                              color: 'var(--md-on-primary-container)',
                            }
                          : undefined
                      }
                      className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors cursor-pointer ${
                        showHiddenDrives
                          ? ''
                          : 'bg-white/[0.11] text-[var(--md-on-surface)] hover:bg-white/[0.19]'
                      }`}
                    >
                      {showHiddenDrives ? (
                        <Eye size={13} aria-hidden="true" />
                      ) : (
                        <EyeOff size={13} aria-hidden="true" />
                      )}
                      <span>{showHiddenDrives ? 'Showing Hidden' : 'Hidden Drives'}</span>
                      {hiddenBlockDevices.length > 0 && (
                        <span className="font-mono text-[11px] tabular-nums opacity-80">
                          {hiddenBlockDevices.length}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={loadDrives}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[0.11] px-3.5 text-xs font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19] cursor-pointer"
                    >
                      <RefreshCw size={12} />
                      <span>Rescan Disks</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {drivesLoading && drives.blockDevices.length === 0 ? (
                    <div className="space-y-2.5">
                      {[0, 1, 2].map((idx) => (
                        <div
                          key={idx}
                          className="h-20 animate-pulse rounded-3xl bg-white/[0.065]"
                        />
                      ))}
                    </div>
                  ) : drives.blockDevices.length === 0 ? (
                    <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-8 text-center">
                      <p className="text-sm font-medium text-[var(--md-on-surface)]">
                        No physical block devices reported
                      </p>
                      <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
                        Click Rescan Disks to retry <span className="font-mono">lsblk</span>, or confirm the backend service has permission to inspect host storage devices.
                      </p>
                    </div>
                  ) : displayedBlockDevices.length === 0 ? (
                    <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-8 text-center">
                      <p className="text-sm font-medium text-[var(--md-on-surface)]">
                        No user data drives found
                      </p>
                      <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
                        {hiddenBlockDevices.length} system, boot, swap, loop, or parent disk{' '}
                        {hiddenBlockDevices.length === 1 ? 'entry is' : 'entries are'} hidden by default.
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowHiddenDrives(true)}
                        className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[0.12] px-4 text-xs font-medium text-[var(--md-on-surface)] hover:bg-white/[0.2] cursor-pointer"
                      >
                        <Eye size={13} aria-hidden="true" />
                        <span>Show {hiddenBlockDevices.length} hidden</span>
                      </button>
                    </div>
                  ) : (
                    displayedBlockDevices.map((dev) => {
                      const isDiskContainer = dev.type === 'disk' && !dev.fstype;
                      const hiddenReason = getBlockDeviceHiddenReason(dev);
                      const isSwap =
                        dev.fstype === 'swap' ||
                        (typeof dev.mountpoint === 'string' &&
                          dev.mountpoint.trim().toUpperCase() === '[SWAP]');
                      const hasAbsoluteMount =
                        typeof dev.mountpoint === 'string' && dev.mountpoint.trim().startsWith('/');
                      const isProtected =
                        isSwap ||
                        hiddenReason === 'Loop' ||
                        hiddenReason === 'Snap' ||
                        hiddenReason === 'Boot' ||
                        hiddenReason === 'RAM' ||
                        hiddenReason === 'Virtual' ||
                        hiddenReason === 'System' ||
                        hiddenReason === 'LVM' ||
                        (dev.mountpoint ? isSystemMountProtected(dev.mountpoint) : false);
                      const defaultLabel = dev.label || dev.name;

                      return (
                        <div
                          key={dev.path || dev.name}
                          data-testid={`block-device-${dev.name}`}
                          className={`flex flex-col gap-3 rounded-3xl border bg-white/[0.065] p-4 sm:flex-row sm:items-center sm:justify-between ${
                            hiddenReason
                              ? 'border-dashed border-white/[0.16] opacity-80'
                              : 'border-white/[0.14]'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-sm font-semibold text-[var(--md-on-surface)]">
                                {dev.path}
                              </span>
                              <span className="rounded-full bg-white/[0.11] px-2.5 py-0.5 font-mono text-[11px] text-[var(--md-on-surface-variant)]">
                                {dev.type}
                              </span>
                              {hiddenReason && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.14] bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-medium text-[var(--md-on-surface-variant)]">
                                  <EyeOff size={10} aria-hidden="true" />
                                  <span>{hiddenReason}</span>
                                </span>
                              )}
                              {dev.fstype && (
                                <span
                                  style={{
                                    backgroundColor: 'var(--md-secondary-container)',
                                    color: 'var(--md-on-secondary-container)',
                                  }}
                                  className="rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium"
                                >
                                  {dev.fstype}
                                </span>
                              )}
                              <span className="font-mono text-xs text-[var(--md-on-surface-variant)] tabular-nums">
                                {formatBytes(dev.sizeBytes)}
                              </span>
                              {dev.persistedInFstab && (
                                <span
                                  data-testid={`fstab-badge-${dev.name}`}
                                  className="rounded-full border border-[#A6D5B0]/30 bg-[#213328]/70 px-2 py-0.5 font-mono text-[10px] font-medium text-[#A6D5B0]"
                                >
                                  fstab UUID
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[var(--md-on-surface-variant)]">
                              {dev.model || 'Block Storage Device'}
                              {isSwap ? (
                                ' · Active Swap'
                              ) : dev.mountpoint ? (
                                <>
                                  {' · Mounted at '}
                                  <span className="font-mono text-[var(--md-on-surface)]">
                                    {dev.mountpoint}
                                  </span>
                                </>
                              ) : (
                                ' · Unmounted'
                              )}
                              {dev.uuid ? (
                                <>
                                  {' · UUID '}
                                  <span className="font-mono text-[11px] opacity-80">
                                    {dev.uuid.length > 13 ? `${dev.uuid.slice(0, 8)}…` : dev.uuid}
                                  </span>
                                </>
                              ) : null}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {isDiskContainer ? (
                              <span className="rounded-full bg-white/[0.11] px-3 py-1.5 text-[11px] text-[var(--md-on-surface-variant)]">
                                Parent Disk
                              </span>
                            ) : isSwap ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.11] px-3.5 py-1.5 text-xs font-medium text-[var(--md-on-surface-variant)]">
                                <Lock size={12} />
                                <span>Swap Space</span>
                              </span>
                            ) : dev.mountpoint ? (
                              isProtected || !hasAbsoluteMount ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.11] px-3.5 py-1.5 text-xs font-medium text-[var(--md-on-surface-variant)]">
                                  <Lock size={12} />
                                  <span>System Mount</span>
                                </span>
                              ) : (
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    data-testid={`wipe-btn-${dev.name}`}
                                    disabled={busyDevice !== null}
                                    onClick={() => setFormatTarget(dev)}
                                    title="Wipe, repartition (GPT), format, and mount"
                                    aria-label={`Wipe and format ${dev.path}`}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#FFB4AB]/25 bg-[#3A2326]/65 px-3 text-xs font-medium text-[#FFDAD6] transition hover:bg-[#4D2D31] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                  >
                                    <Eraser size={12} aria-hidden="true" />
                                    <span>Wipe &amp; Mount</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyDevice !== null}
                                    onClick={() => handleUnmount(dev.mountpoint!)}
                                    className="h-9 rounded-full bg-[#3A2326] px-4 text-xs font-semibold text-[#FFDAD6] hover:bg-[#4D2D31] disabled:opacity-50 cursor-pointer"
                                  >
                                    {busyDevice === dev.mountpoint ? 'Unmounting...' : 'Unmount'}
                                  </button>
                                </div>
                              )
                            ) : isProtected ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.11] px-3.5 py-1.5 text-xs font-medium text-[var(--md-on-surface-variant)]">
                                <Lock size={12} />
                                <span>{hiddenReason === 'LVM' ? 'LVM Member' : 'System Drive'}</span>
                              </span>
                            ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={mountLabels[dev.path] ?? defaultLabel}
                                onChange={(e) =>
                                  setMountLabels((prev) => ({
                                    ...prev,
                                    [dev.path]: e.target.value,
                                  }))
                                }
                                aria-label={`Mount label for ${dev.path}`}
                                placeholder="mount-label"
                                className="h-9 w-32 rounded-full border border-white/[0.14] bg-black/30 px-3 font-mono text-xs text-[var(--md-on-surface)] focus:border-[var(--md-primary)] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={busyDevice !== null}
                                onClick={() => handleMount(dev.path, defaultLabel, dev.uuid)}
                                style={{
                                  backgroundColor: 'var(--md-primary)',
                                  color: 'var(--md-on-primary)',
                                }}
                                className="h-9 rounded-full px-4 text-xs font-semibold hover:opacity-90 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                              >
                                {busyDevice === dev.path ? 'Mounting...' : 'Mount'}
                              </button>
                              <button
                                type="button"
                                data-testid={`wipe-btn-${dev.name}`}
                                disabled={busyDevice !== null}
                                onClick={() => setFormatTarget(dev)}
                                title="Wipe, repartition (GPT), format, and mount"
                                aria-label={`Wipe and format ${dev.path}`}
                                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#FFB4AB]/25 bg-[#3A2326]/65 px-3 text-xs font-medium text-[#FFDAD6] transition hover:bg-[#4D2D31] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                              >
                                <Eraser size={12} aria-hidden="true" />
                                <span>Wipe &amp; Mount</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <SmbShareModal
        isOpen={Boolean(smbTargetFolder)}
        folderPath={smbTargetFolder}
        onClose={() => setSmbTargetFolder(null)}
      />

      <DriveFormatModal
        device={formatTarget}
        defaultLabel={formatTarget ? mountLabels[formatTarget.path] ?? formatTarget.label ?? formatTarget.name : ''}
        onClose={() => setFormatTarget(null)}
        onSuccess={async (res) => {
          setFormatTarget(null);
          setStatusMsg(
            `Wiped, formatted (${res.filesystem}), and mounted ${res.partition} at ${res.mountPoint}`,
          );
          await loadDrives();
        }}
      />
    </div>
  );
}
