const FS_UUID_RE = /^[A-Za-z0-9][A-Za-z0-9-]{3,63}$/;
const FSTYPE_RE = /^(?:ext[234]|xfs|btrfs|vfat|fat32|ntfs|ntfs3|exfat|f2fs|zfs)$/i;
const SAFE_MOUNT_RE = /^\/(?:mnt|media)(?:\/[A-Za-z0-9._-]+)+$/;

function decodeMountEscape(value) {
  return String(value || '')
    .replace(/\\040/g, ' ')
    .replace(/\\011/g, '\t')
    .replace(/\\012/g, '\n')
    .replace(/\\134/g, '\\');
}

export function validateFsUuid(raw) {
  const clean = typeof raw === 'string' ? raw.trim() : '';
  if (!clean || !FS_UUID_RE.test(clean) || clean.includes('..')) {
    return null;
  }
  return clean;
}

export function validateMountFstype(raw) {
  const clean = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!clean || !FSTYPE_RE.test(clean)) return 'auto';
  return clean === 'fat32' ? 'vfat' : clean;
}

export function parseProcMounts(content) {
  const entries = [];
  for (const rawLine of String(content || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 4) continue;
    entries.push({
      device: decodeMountEscape(parts[0]),
      mountpoint: decodeMountEscape(parts[1]),
      fstype: parts[2],
      options: parts[3],
    });
  }
  return entries;
}

export function flattenLsblkNodes(nodes, out = []) {
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || typeof node !== 'object') continue;
    const name = String(node.name || '').trim();
    const devPath = String(node.path || (name ? `/dev/${name}` : '')).trim();
    const rawMountpoints = Array.isArray(node.mountpoints)
      ? node.mountpoints.filter((m) => typeof m === 'string' && m.trim() !== '')
      : [];
    const primaryMount =
      typeof node.mountpoint === 'string' && node.mountpoint.trim()
        ? node.mountpoint.trim()
        : rawMountpoints[0] || '';
    const mountpoints = [
      ...new Set([primaryMount, ...rawMountpoints].filter(Boolean)),
    ];

    const sizeBytes = Number(node.size);
    const fsavailBytes =
      node.fsavail !== null && node.fsavail !== undefined && node.fsavail !== ''
        ? Number(node.fsavail)
        : null;
    const rawUsePct =
      typeof node['fsuse%'] === 'string'
        ? parseFloat(node['fsuse%'].replace('%', ''))
        : Number(node.usePercent);

    out.push({
      name,
      path: devPath,
      uuid: validateFsUuid(node.uuid) || '',
      label: String(node.label || '').trim(),
      fstype: String(node.fstype || '').trim(),
      sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : 0,
      fsavailBytes:
        fsavailBytes !== null && Number.isFinite(fsavailBytes) ? fsavailBytes : null,
      usePercent: Number.isFinite(rawUsePct) ? rawUsePct : null,
      mountpoint: primaryMount,
      mountpoints,
      model: String(node.model || '').trim(),
      type: String(node.type || '').trim(),
    });

    if (Array.isArray(node.children) && node.children.length > 0) {
      flattenLsblkNodes(node.children, out);
    }
  }
  return out;
}

export function mergeLsblkWithProcMounts(lsblkNodes, procMounts) {
  const flat = flattenLsblkNodes(lsblkNodes);
  const mountsByDev = new Map();
  for (const m of Array.isArray(procMounts) ? procMounts : []) {
    if (!m || !m.device || !m.mountpoint) continue;
    const list = mountsByDev.get(m.device) || [];
    list.push(m);
    mountsByDev.set(m.device, list);
  }

  const seenPaths = new Set();
  const merged = flat.map((dev) => {
    seenPaths.add(dev.path);
    const procHits = mountsByDev.get(dev.path) || [];
    const combinedMounts = [...dev.mountpoints];
    for (const hit of procHits) {
      if (!combinedMounts.includes(hit.mountpoint)) {
        combinedMounts.push(hit.mountpoint);
      }
    }
    const primaryMount = combinedMounts[0] || '';
    const procFstype = procHits[0]?.fstype || '';
    return {
      ...dev,
      fstype: dev.fstype || procFstype,
      mountpoint: primaryMount,
      mountpoints: combinedMounts,
    };
  });

  // Include any live /dev/* mounts from /proc/mounts that lsblk might have omitted
  for (const [device, hits] of mountsByDev.entries()) {
    if (!device.startsWith('/dev/') || seenPaths.has(device)) continue;
    const cleanName = device.replace(/^\/dev\//, '');
    const mountpoints = [...new Set(hits.map((h) => h.mountpoint).filter(Boolean))];
    if (mountpoints.length === 0) continue;
    merged.push({
      name: cleanName,
      path: device,
      uuid: '',
      label: '',
      fstype: hits[0]?.fstype || '',
      sizeBytes: 0,
      fsavailBytes: null,
      usePercent: null,
      mountpoint: mountpoints[0],
      mountpoints,
      model: '',
      type: cleanName.startsWith('loop') ? 'loop' : 'part',
    });
  }

  return merged;
}

export function parseFstabEntries(fstabContent) {
  const entries = [];
  for (const rawLine of String(fstabContent || '').split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 2) continue;
    const spec = parts[0];
    const mountpoint = decodeMountEscape(parts[1]);
    const fstype = parts[2] || 'auto';
    const options = parts[3] || 'defaults';
    const uuidMatch = spec.match(/^UUID=([^\s]+)$/i);
    entries.push({
      spec,
      uuid: uuidMatch ? validateFsUuid(uuidMatch[1]) || '' : '',
      mountpoint,
      fstype,
      options,
    });
  }
  return entries;
}

export function isPersistedInFstab(fstabEntries, { uuid, mountpoint }) {
  const normUuid = validateFsUuid(uuid)?.toLowerCase() || '';
  const normMount = typeof mountpoint === 'string' ? mountpoint.trim().replace(/\/+$/, '') || '/' : '';
  return (Array.isArray(fstabEntries) ? fstabEntries : []).some((entry) => {
    if (!entry) return false;
    if (normUuid && entry.uuid && entry.uuid.toLowerCase() === normUuid) return true;
    const entryMount = String(entry.mountpoint || '').trim().replace(/\/+$/, '') || '/';
    if (normMount && normMount !== '/' && entryMount === normMount && Boolean(entry.uuid)) {
      return true;
    }
    return false;
  });
}

export function upsertFstabUuidEntry(fstabContent, { uuid, mountPoint, fstype }) {
  const safeUuid = validateFsUuid(uuid);
  if (!safeUuid) {
    throw new Error('A valid filesystem UUID is required to persist a drive in /etc/fstab.');
  }
  const cleanMount = String(mountPoint || '').trim().replace(/\/+$/, '');
  if (!SAFE_MOUNT_RE.test(cleanMount) || cleanMount.includes('..')) {
    throw new Error(`Refusing to write non-standard mount point "${mountPoint}" to /etc/fstab.`);
  }
  const safeFstype = validateMountFstype(fstype);
  const encodedMount = cleanMount.replace(/ /g, '\\040');
  const newLine = `UUID=${safeUuid} ${encodedMount} ${safeFstype} defaults,nofail,x-systemd.device-timeout=10s 0 2`;

  const lines = String(fstabContent || '').split(/\r?\n/);
  const filtered = [];
  const lowerUuid = safeUuid.toLowerCase();

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      filtered.push(line);
      continue;
    }
    const parts = trimmed.split(/\s+/);
    const lineSpec = String(parts[0] || '');
    const lineMount = decodeMountEscape(parts[1] || '').replace(/\/+$/, '');
    const specUuidMatch = lineSpec.match(/^UUID=(.+)$/i);
    if (specUuidMatch && specUuidMatch[1].toLowerCase() === lowerUuid) {
      continue;
    }
    if (lineMount && lineMount === cleanMount) {
      continue;
    }
    filtered.push(line);
  }

  while (filtered.length > 0 && filtered[filtered.length - 1] === '') {
    filtered.pop();
  }
  filtered.push(newLine);
  return `${filtered.join('\n')}\n`;
}

export function isUnmountedDirOnRootDisk({ targetPath, rootDev, targetDev, procMounts }) {
  const normalized = String(targetPath || '').trim().replace(/\/+$/, '');
  if (!/^\/(?:mnt|media)(?:\/|$)/i.test(normalized)) {
    return false;
  }
  const mounts = Array.isArray(procMounts) ? procMounts : [];
  const hasCoveringMount = mounts.some((m) => {
    const mp = String(m.mountpoint || '').trim().replace(/\/+$/, '');
    if (!mp || mp === '/') return false;
    return normalized === mp || normalized.startsWith(`${mp}/`);
  });
  if (hasCoveringMount) return false;
  if (rootDev !== null && rootDev !== undefined && targetDev !== null && targetDev !== undefined) {
    return rootDev === targetDev;
  }
  // Without device IDs, any /mnt/* or /media/* path with no covering mount is suspicious
  return true;
}
