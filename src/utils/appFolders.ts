import { AppFolder, AppFolderColor, InstalledApp } from '../types/serverOs';

export const APP_FOLDERS_STORAGE_KEY = 'aetheros:app-folders:v1';
export const MAX_APP_FOLDERS = 32;
export const MAX_FOLDER_NAME_LENGTH = 40;
export const MAX_APPS_PER_FOLDER = 200;

export const VALID_FOLDER_COLORS: readonly AppFolderColor[] = [
  'lavender',
  'sage',
  'ocean',
  'terracotta',
  'amber',
  'slate',
] as const;

export const FOLDER_COLOR_SWATCHES: Record<
  AppFolderColor,
  { label: string; dot: string; ring: string; tint: string }
> = {
  lavender: {
    label: 'Lavender',
    dot: 'bg-[#B9A7FF]',
    ring: 'ring-[#B9A7FF]/45',
    tint: 'bg-[#B9A7FF]/15',
  },
  sage: {
    label: 'Sage',
    dot: 'bg-[#9DE6B0]',
    ring: 'ring-[#9DE6B0]/45',
    tint: 'bg-[#9DE6B0]/15',
  },
  ocean: {
    label: 'Ocean',
    dot: 'bg-[#7FC8F8]',
    ring: 'ring-[#7FC8F8]/45',
    tint: 'bg-[#7FC8F8]/15',
  },
  terracotta: {
    label: 'Terracotta',
    dot: 'bg-[#FFABA2]',
    ring: 'ring-[#FFABA2]/45',
    tint: 'bg-[#FFABA2]/15',
  },
  amber: {
    label: 'Amber',
    dot: 'bg-[#F8D07A]',
    ring: 'ring-[#F8D07A]/45',
    tint: 'bg-[#F8D07A]/15',
  },
  slate: {
    label: 'Slate',
    dot: 'bg-[#C4CAD4]',
    ring: 'ring-[#C4CAD4]/40',
    tint: 'bg-[#C4CAD4]/15',
  },
};

export function getAppFolderKey(app: Pick<InstalledApp, 'id' | 'slug'>): string {
  const raw = (app.slug || app.id || '').trim().replace(/^\//, '').toLowerCase();
  return raw;
}

export function sanitizeFolderName(name: string): string {
  if (typeof name !== 'string') {
    throw new Error('Folder name is required.');
  }
  const cleaned = name.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    throw new Error('Folder name cannot be empty.');
  }
  if (cleaned.length > MAX_FOLDER_NAME_LENGTH) {
    throw new Error(`Folder name must be ${MAX_FOLDER_NAME_LENGTH} characters or fewer.`);
  }
  return cleaned;
}

export function sanitizeFolderColor(color: unknown): AppFolderColor {
  if (typeof color === 'string' && (VALID_FOLDER_COLORS as readonly string[]).includes(color)) {
    return color as AppFolderColor;
  }
  return 'lavender';
}

function generateFolderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `fld-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `fld-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeFolders(raw: unknown): AppFolder[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const claimedKeys = new Set<string>();
  const result: AppFolder[] = [];

  for (const item of raw) {
    if (result.length >= MAX_APP_FOLDERS) break;
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    const rawId = typeof candidate.id === 'string' ? candidate.id.trim() : '';
    const safeId = rawId && /^[a-zA-Z0-9_-]{1,64}$/.test(rawId) ? rawId : generateFolderId();
    if (seenIds.has(safeId)) continue;

    let name: string;
    try {
      name = sanitizeFolderName(typeof candidate.name === 'string' ? candidate.name : '');
    } catch {
      continue;
    }

    const rawKeys = Array.isArray(candidate.appKeys) ? candidate.appKeys : [];
    const appKeys: string[] = [];
    for (const key of rawKeys) {
      if (appKeys.length >= MAX_APPS_PER_FOLDER) break;
      if (typeof key !== 'string') continue;
      const normalized = key.trim().replace(/^\//, '').toLowerCase();
      if (!normalized || normalized.length > 128) continue;
      if (claimedKeys.has(normalized)) continue;
      claimedKeys.add(normalized);
      appKeys.push(normalized);
    }

    seenIds.add(safeId);
    result.push({
      id: safeId,
      name,
      color: sanitizeFolderColor(candidate.color),
      appKeys,
    });
  }

  return result;
}

export function createFolder(
  folders: AppFolder[],
  name: string,
  color: AppFolderColor = 'lavender',
  initialAppKeys: string[] = [],
  idOverride?: string,
): { folders: AppFolder[]; created: AppFolder } {
  if (folders.length >= MAX_APP_FOLDERS) {
    throw new Error(`You can create up to ${MAX_APP_FOLDERS} folders.`);
  }
  const safeName = sanitizeFolderName(name);
  const safeColor = sanitizeFolderColor(color);
  const cleanInitial = Array.from(
    new Set(
      initialAppKeys
        .map((k) => (typeof k === 'string' ? k.trim().replace(/^\//, '').toLowerCase() : ''))
        .filter(Boolean),
    ),
  );
  const claimedByNew = new Set(cleanInitial);
  const baseFolders =
    claimedByNew.size > 0
      ? folders.map((f) => ({
          ...f,
          appKeys: f.appKeys.filter((k) => !claimedByNew.has(k)),
        }))
      : [...folders];

  const created: AppFolder = {
    id:
      idOverride && /^[a-zA-Z0-9_-]{1,64}$/.test(idOverride)
        ? idOverride
        : generateFolderId(),
    name: safeName,
    color: safeColor,
    appKeys: cleanInitial,
  };
  return {
    folders: [...baseFolders, created],
    created,
  };
}

export function renameFolder(
  folders: AppFolder[],
  folderId: string,
  name: string,
  color?: AppFolderColor,
): AppFolder[] {
  const safeName = sanitizeFolderName(name);
  const idx = folders.findIndex((f) => f.id === folderId);
  if (idx === -1) {
    throw new Error('Folder not found.');
  }
  return folders.map((f) =>
    f.id === folderId
      ? {
          ...f,
          name: safeName,
          color: color !== undefined ? sanitizeFolderColor(color) : f.color ?? 'lavender',
        }
      : f,
  );
}

export function deleteFolder(folders: AppFolder[], folderId: string): AppFolder[] {
  return folders.filter((f) => f.id !== folderId);
}

export function moveAppToFolder(
  folders: AppFolder[],
  appKey: string,
  targetFolderId: string,
): AppFolder[] {
  const normalized = appKey.trim().replace(/^\//, '').toLowerCase();
  if (!normalized) return folders;
  if (!folders.some((f) => f.id === targetFolderId)) {
    return folders;
  }
  return folders.map((f) => {
    const withoutApp = f.appKeys.filter((k) => k !== normalized);
    if (f.id === targetFolderId) {
      return {
        ...f,
        appKeys: [...withoutApp, normalized],
      };
    }
    return withoutApp.length === f.appKeys.length ? f : { ...f, appKeys: withoutApp };
  });
}

export function removeAppFromFolder(folders: AppFolder[], appKey: string): AppFolder[] {
  const normalized = appKey.trim().replace(/^\//, '').toLowerCase();
  if (!normalized) return folders;
  return folders.map((f) => {
    const filtered = f.appKeys.filter((k) => k !== normalized);
    return filtered.length === f.appKeys.length ? f : { ...f, appKeys: filtered };
  });
}

export function getFolderForApp(
  folders: AppFolder[],
  app: Pick<InstalledApp, 'id' | 'slug'>,
): AppFolder | null {
  const key = getAppFolderKey(app);
  if (!key) return null;
  return folders.find((f) => f.appKeys.includes(key)) ?? null;
}

export function loadFoldersFromStorage(): AppFolder[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(APP_FOLDERS_STORAGE_KEY);
    if (!raw) return [];
    return normalizeFolders(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveFoldersToStorage(folders: AppFolder[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(APP_FOLDERS_STORAGE_KEY, JSON.stringify(normalizeFolders(folders)));
  } catch {
    // Ignore storage quota or private mode errors
  }
}
