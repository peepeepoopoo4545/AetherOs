import * as yaml from 'js-yaml';
import type { ComposeFile } from './composeGpu';

export interface ParsedUfwRule {
  num: number;
  to: string;
  action: string;
  from: string;
}

export interface ParsedUfwStatus {
  active: boolean;
  rules: ParsedUfwRule[];
}

export interface ManagedSmbShare {
  name: string;
  path: string;
  readOnly: boolean;
  guestOk: boolean;
  comment: string;
}

export interface ParsedContainerStat {
  id: string;
  cpuPercent: number;
  memoryMb: number;
}

const HOSTNAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,62}$/;
const TIMEZONE_RE = /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){0,3}$/;
const GITHUB_REPO_RE = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
const GITHUB_BRANCH_RE = /^[a-zA-Z0-9_.-]{1,64}$/;
const UFW_SPEC_RE = /^(\d{1,5})(?:\/(tcp|udp))?$/i;
const SMB_NAME_RE = /^[a-zA-Z0-9_-]{1,32}$/;
const CF_TOKEN_RE = /^[A-Za-z0-9+/=._-]{16,4096}$/;

export function extractCloudflareTunnelToken(input: string): string {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw) {
    throw new Error('Please paste a valid Cloudflare Tunnel connector token or install command.');
  }
  if (/[;&|`$<>]/.test(raw)) {
    throw new Error('Cloudflare Tunnel token input contains invalid characters.');
  }

  let candidate = '';
  const flagMatch = raw.match(/--token(?:=|\s+)(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);
  const serviceMatch = raw.match(/service\s+install\s+(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);
  const envMatch = raw.match(/TUNNEL_TOKEN=(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);

  if (flagMatch) {
    candidate = flagMatch[1] || flagMatch[2] || flagMatch[3] || '';
  } else if (serviceMatch) {
    candidate = serviceMatch[1] || serviceMatch[2] || serviceMatch[3] || '';
  } else if (envMatch) {
    candidate = envMatch[1] || envMatch[2] || envMatch[3] || '';
  } else {
    candidate = raw.replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
  }

  if (!CF_TOKEN_RE.test(candidate)) {
    throw new Error(
      'Invalid Cloudflare Tunnel token. Paste either the connector token (eyJ...) or the full cloudflared / docker run command.',
    );
  }
  return candidate;
}

const PROTECTED_APPS_ROOTS = new Set([
  '/',
  '/bin',
  '/boot',
  '/dev',
  '/etc',
  '/lib',
  '/lib32',
  '/lib64',
  '/proc',
  '/root',
  '/run',
  '/sbin',
  '/snap',
  '/sys',
  '/tmp',
  '/usr',
  '/var',
]);

export function validateAppsBaseDir(input: string): string {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw || raw.includes('\0') || /[\r\n]/.test(raw)) {
    throw new Error('App data directory must be a valid absolute path.');
  }
  if (!raw.startsWith('/')) {
    throw new Error('App data directory must start with "/".');
  }
  if (raw.split('/').some((seg) => seg === '..')) {
    throw new Error('App data directory must not contain ".." segments.');
  }
  const normalized = raw.replace(/\/+/g, '/').replace(/\/+$/, '') || '/';
  if (PROTECTED_APPS_ROOTS.has(normalized)) {
    throw new Error(`"${normalized}" is a protected system directory. Choose a subfolder like /opt/server-os/apps or /mnt/pool/apps.`);
  }
  if (/^\/(proc|sys|dev|boot|bin|sbin|lib|lib32|lib64|usr|etc)(\/|$)/.test(normalized)) {
    throw new Error(`"${normalized}" is inside a protected system directory.`);
  }
  return normalized;
}

export function validateHostname(input: string): string {
  const clean = input.trim();
  if (!HOSTNAME_RE.test(clean)) {
    throw new Error('Hostname must be 1–63 alphanumeric characters or hyphens.');
  }
  return clean;
}

export function validateTimezone(input: string): string {
  const clean = input.trim();
  if (!TIMEZONE_RE.test(clean) || clean.includes('..')) {
    throw new Error('Invalid IANA timezone identifier.');
  }
  return clean;
}

export function normalizeGithubRepo(input: string): string {
  let clean = input.trim();
  if (!clean) return '';
  if (clean.startsWith('https://github.com/')) {
    clean = clean.slice('https://github.com/'.length);
  } else if (clean.startsWith('git@github.com:')) {
    clean = clean.slice('git@github.com:'.length);
  }
  clean = clean.replace(/\.git$/i, '').replace(/\/+$/, '');
  const parts = clean.split('/').filter(Boolean);
  if (parts.length >= 2) {
    clean = `${parts[0]}/${parts[1]}`;
  }
  if (!GITHUB_REPO_RE.test(clean) || clean.includes('..')) {
    throw new Error('GitHub repository must be in "owner/repo" format.');
  }
  return clean;
}

export function validateGithubBranch(input: string): string {
  const clean = typeof input === 'string' && input.trim() ? input.trim() : 'main';
  if (!GITHUB_BRANCH_RE.test(clean) || clean.includes('..')) {
    throw new Error('Invalid GitHub branch name.');
  }
  return clean;
}

const GPU_DRIVER_PKG_RE =
  /^(?:nvidia-driver-\d{3}(?:-[a-z0-9]+)*|mesa-va-drivers|intel-media-va-driver(?:-non-free)?|vainfo)$/;

export function parseLspciGpuOutput(
  stdout: string,
): { pciId: string; vendor: 'nvidia' | 'amd' | 'intel'; model: string }[] {
  const gpus: { pciId: string; vendor: 'nvidia' | 'amd' | 'intel'; model: string }[] = [];
  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!/(VGA compatible controller|3D controller|Display controller)/i.test(line)) {
      continue;
    }
    const pciMatch = line.match(/^([0-9a-fA-F:.]+)\s+/);
    const pciId = pciMatch ? pciMatch[1] : '';
    const lower = line.toLowerCase();
    let vendor: 'nvidia' | 'amd' | 'intel' | 'none' = 'none';
    if (lower.includes('nvidia')) vendor = 'nvidia';
    else if (lower.includes('amd') || lower.includes('ati ') || lower.includes('radeon')) vendor = 'amd';
    else if (lower.includes('intel')) vendor = 'intel';

    const afterColon = line
      .replace(/^[0-9a-fA-F:.]+\s+[^:]+:\s*/, '')
      .replace(/\s*\(rev\s+[0-9a-fA-F]+\)\s*$/i, '')
      .trim();
    const brackets = [...afterColon.matchAll(/\[([^\]]+)\]/g)]
      .map((m) => m[1].trim())
      .filter((txt) => !/^[0-9a-fA-F]{4}:[0-9a-fA-F]{4}$/.test(txt));

    let model = afterColon || 'Graphics Controller';
    if (brackets.length > 0) {
      const picked = brackets[brackets.length - 1];
      if (vendor === 'nvidia' && !/nvidia/i.test(picked)) model = `NVIDIA ${picked}`;
      else if (vendor === 'amd' && !/amd|radeon/i.test(picked)) model = `AMD ${picked}`;
      else if (vendor === 'intel' && !/intel/i.test(picked)) model = `Intel ${picked}`;
      else model = picked;
    }

    if (vendor !== 'none') {
      gpus.push({ pciId, vendor, model });
    }
  }
  return gpus;
}

export function isLegacyPascalOrOlderNvidia(model: string): boolean {
  return /\b(GTX\s*(?:9|10)\d{2}|GT\s*(?:7|10)\d{2}|P\d{3,4}|M\d{4}|K\d{4}|Quadro\s*(?:K|M|P)\d|TITAN\s*(?:X|Xp|Z))\b/i.test(
    String(model || ''),
  );
}

export function parseUbuntuDriversOutput(
  stdout: string,
  gpuModel = '',
): { availablePackages: string[]; recommendedPackage: string } {
  const candidates: string[] = [];
  const seen = new Set<string>();
  let recommended = '';

  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const devMatch = line.match(/^driver\s*:\s*([a-z0-9.+-]+)/i);
    if (devMatch) {
      const pkg = devMatch[1].trim().toLowerCase();
      if (GPU_DRIVER_PKG_RE.test(pkg) && !seen.has(pkg)) {
        seen.add(pkg);
        candidates.push(pkg);
        if (/\brecommended\b/i.test(line) && !recommended) {
          recommended = pkg;
        }
      }
      continue;
    }
    const listMatch = line.match(/^([a-z0-9.+-]+)(?:\s*,|\s*$)/i);
    if (listMatch) {
      const pkg = listMatch[1].trim().toLowerCase();
      if (GPU_DRIVER_PKG_RE.test(pkg) && !seen.has(pkg)) {
        seen.add(pkg);
        candidates.push(pkg);
      }
    }
  }

  const legacyNvidia = isLegacyPascalOrOlderNvidia(gpuModel);
  const filtered = legacyNvidia ? candidates.filter((p) => !p.endsWith('-open')) : candidates;
  const pool = filtered.length > 0 ? filtered : candidates;

  if (!recommended || !pool.includes(recommended)) {
    const nonServer = pool.filter((p) => !p.includes('-server'));
    const pickFrom = nonServer.length > 0 ? nonServer : pool;
    recommended =
      [...pickFrom].sort((a, b) => {
        const va = Number((a.match(/(\d{3})/) || [])[1] || 0);
        const vb = Number((b.match(/(\d{3})/) || [])[1] || 0);
        return vb - va;
      })[0] || '';
  }

  return { availablePackages: pool, recommendedPackage: recommended };
}

export function validateUfwPortSpec(spec: string): string {
  const clean = spec.trim().toLowerCase();
  const match = clean.match(UFW_SPEC_RE);
  if (!match) {
    throw new Error('Port must be 1–65535 (optionally followed by /tcp or /udp).');
  }
  const portNum = Number(match[1]);
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    throw new Error('Port number must be between 1 and 65535.');
  }
  return match[2] ? `${portNum}/${match[2]}` : String(portNum);
}

export function parseUfwStatusOutput(stdout: string): ParsedUfwStatus {
  const lines = stdout.split(/\r?\n/);
  const statusLine = lines.find((l) => /^Status:/i.test(l.trim())) || '';
  const active = /\bactive\b/i.test(statusLine) && !/\binactive\b/i.test(statusLine);
  const rules: ParsedUfwRule[] = [];

  for (const line of lines) {
    const match = line.match(/^\[\s*(\d+)\s*\]\s+(.+?)\s+(ALLOW IN|ALLOW OUT|ALLOW|DENY IN|DENY|REJECT IN|REJECT)\s+(.+)$/i);
    if (match) {
      rules.push({
        num: Number(match[1]),
        to: match[2].trim(),
        action: match[3].trim().toUpperCase(),
        from: match[4].trim(),
      });
    }
  }

  return { active, rules };
}

export function validateCustomLaunchUrl(url: string): string {
  const clean = url.trim();
  if (!clean) return '';
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    throw new Error('Custom launch URL must be a valid http:// or https:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Custom launch URL must use http:// or https://.');
  }
  return parsed.toString().replace(/\/$/, '');
}

export function resolveEffectiveWebUrl(params: {
  host: string;
  protocol?: 'http' | 'https';
  primaryPort?: number | null;
  customUrl?: string;
  fallbackPort?: number | null;
}): { webPort: number | null; webUrl: string | null } {
  const custom = params.customUrl?.trim() || '';
  const port = params.primaryPort || params.fallbackPort || null;
  const proto = params.protocol === 'https' ? 'https' : 'http';
  if (custom) {
    return { webPort: port, webUrl: custom };
  }
  return {
    webPort: port,
    webUrl: port ? `${proto}://${params.host}:${port}` : null,
  };
}

export function validateSmbShareName(name: string): string {
  const clean = name.trim();
  if (!SMB_NAME_RE.test(clean)) {
    throw new Error('Share name must be 1–32 letters, numbers, hyphens, or underscores.');
  }
  return clean;
}

export function parseAetherSmbShares(smbConf: string): ManagedSmbShare[] {
  const shares: ManagedSmbShare[] = [];
  const blockRe =
    /# --- AETHEROS_SHARE_START:([a-zA-Z0-9_-]+) ---\r?\n([\s\S]*?)# --- AETHEROS_SHARE_END:\1 ---/g;

  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(smbConf)) !== null) {
    const name = match[1];
    const body = match[2];
    const pathMatch = body.match(/^\s*path\s*=\s*(.+)$/m);
    const readOnlyMatch = body.match(/^\s*read only\s*=\s*(yes|no)/im);
    const guestMatch = body.match(/^\s*guest ok\s*=\s*(yes|no)/im);
    const commentMatch = body.match(/^\s*comment\s*=\s*(.+)$/m);
    shares.push({
      name,
      path: pathMatch ? pathMatch[1].trim() : '',
      readOnly: readOnlyMatch ? readOnlyMatch[1].toLowerCase() === 'yes' : false,
      guestOk: guestMatch ? guestMatch[1].toLowerCase() === 'yes' : false,
      comment: commentMatch ? commentMatch[1].trim() : `AetherOS share (${name})`,
    });
  }
  return shares;
}

const VIRTUAL_IFACE_RE = /^(?:lo|docker\d*|br-|veth|virbr|tun|tap)/i;
const IPV4_CIDR_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/;

export interface NetworkInterfaceLike {
  iface?: string;
  ifaceName?: string;
  name?: string;
  internal?: boolean;
  ip4?: string;
  operstate?: string;
}

export interface UfwSmbRuleCheck {
  allowed: boolean;
  restrictedFrom: string | null;
  warning: string | null;
}

export function isVirtualNetworkInterface(name: string): boolean {
  return VIRTUAL_IFACE_RE.test(String(name || '').trim());
}

export function selectPrimaryIpAddress(interfaces: NetworkInterfaceLike[] | null | undefined): string {
  const list = Array.isArray(interfaces) ? interfaces : [];
  const isPhysicalIpv4 = (iface: NetworkInterfaceLike) =>
    Boolean(
      iface &&
        !iface.internal &&
        iface.ip4 &&
        !isVirtualNetworkInterface(iface.iface || iface.ifaceName || iface.name || ''),
    );

  const activePhysical = list.find((iface) => isPhysicalIpv4(iface) && iface.operstate === 'up');
  if (activePhysical?.ip4) return activePhysical.ip4;

  const anyPhysical = list.find(isPhysicalIpv4);
  if (anyPhysical?.ip4) return anyPhysical.ip4;

  const activeFallback = list.find(
    (iface) => iface && !iface.internal && iface.ip4 && iface.operstate === 'up',
  );
  if (activeFallback?.ip4) return activeFallback.ip4;

  const anyNonInternal = list.find((iface) => iface && !iface.internal && iface.ip4);
  return anyNonInternal?.ip4 || '127.0.0.1';
}

export function parsePdbeditAccountFlags(stdout: string): {
  found: boolean;
  disabled: boolean;
  flags: string;
} {
  const raw = String(stdout || '');
  const flagsMatch = raw.match(/^\s*Account\s+Flags\s*:\s*\[([^\]]*)\]/im);
  if (!flagsMatch) {
    return { found: false, disabled: false, flags: '' };
  }
  const flags = flagsMatch[1].trim();
  return {
    found: true,
    disabled: /D/i.test(flags),
    flags,
  };
}

function isValidIpv4OrCidr(source: string): boolean {
  const match = IPV4_CIDR_RE.exec(String(source || '').trim());
  if (!match) return false;
  const octets = match.slice(1, 5).map(Number);
  if (octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return false;
  if (match[5] !== undefined) {
    const prefix = Number(match[5]);
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
  }
  return true;
}

export function ensureGlobalSmbSettings(
  smbConf: string,
  options: { requireGuestMap?: boolean } = {},
): string {
  const requireGuestMap = Boolean(options.requireGuestMap);
  const raw = String(smbConf || '');
  const globalHeaderRe = /^\s*\[global\]\s*(?:[#;].*)?$/im;
  const sectionHeaderRe = /^\s*\[[^\]]+\]\s*(?:[#;].*)?$/;
  const hasGlobal = globalHeaderRe.test(raw);
  if (!hasGlobal) {
    const lines = [
      '[global]',
      '   workgroup = WORKGROUP',
      '   server min protocol = SMB2',
      '   disable netbios = no',
      ...(requireGuestMap ? ['   map to guest = bad user', '   usershare allow guests = yes'] : []),
    ];
    const trimmed = raw.trim();
    return trimmed ? `${lines.join('\n')}\n\n${trimmed}\n` : `${lines.join('\n')}\n`;
  }

  const lines = raw.split(/\r?\n/);
  const globalStart = lines.findIndex((l) => /^\s*\[global\]\s*(?:[#;].*)?$/i.test(l));
  let globalEnd = lines.length;
  for (let i = globalStart + 1; i < lines.length; i++) {
    if (sectionHeaderRe.test(lines[i])) {
      globalEnd = i;
      break;
    }
  }

  const section = lines.slice(globalStart + 1, globalEnd);
  const setOrReplaceDirective = (key: string, value: string) => {
    const keyRe = new RegExp(`^\\s*${key.replace(/\s+/g, '\\s+')}\\s*=`, 'i');
    const idx = section.findIndex((l) => keyRe.test(l));
    if (idx >= 0) {
      section[idx] = `   ${key} = ${value}`;
    } else {
      section.push(`   ${key} = ${value}`);
    }
  };
  const hasActiveDirective = (key: string) => {
    const keyRe = new RegExp(`^\\s*${key.replace(/\s+/g, '\\s+')}\\s*=`, 'i');
    return section.some((l) => keyRe.test(l));
  };

  if (!hasActiveDirective('workgroup')) {
    setOrReplaceDirective('workgroup', 'WORKGROUP');
  }
  const minProtoIdx = section.findIndex((l) => /^\s*server\s+min\s+protocol\s*=/i.test(l));
  if (minProtoIdx >= 0 && /\b(core|lanman1|nt1)\b/i.test(section[minProtoIdx])) {
    section[minProtoIdx] = '   server min protocol = SMB2';
  } else if (minProtoIdx < 0) {
    setOrReplaceDirective('server min protocol', 'SMB2');
  }
  const disableNbIdx = section.findIndex((l) => /^\s*disable\s+netbios\s*=/i.test(l));
  if (disableNbIdx >= 0 && /\byes\b/i.test(section[disableNbIdx])) {
    section[disableNbIdx] = '   disable netbios = no';
  }
  if (requireGuestMap) {
    setOrReplaceDirective('map to guest', 'bad user');
    if (!hasActiveDirective('usershare allow guests')) {
      setOrReplaceDirective('usershare allow guests', 'yes');
    }
  }

  return [
    ...lines.slice(0, globalStart + 1),
    ...section,
    ...lines.slice(globalEnd),
  ].join('\n');
}

export function inspectUfwSmbRules(ufwStatus: ParsedUfwStatus | null | undefined): UfwSmbRuleCheck {
  if (!ufwStatus || !ufwStatus.active) {
    return { allowed: true, restrictedFrom: null, warning: null };
  }
  const rules = Array.isArray(ufwStatus.rules) ? ufwStatus.rules : [];
  let matchedRestrictedFrom: string | null = null;

  for (const rule of rules) {
    const action = String(rule.action || '').trim().toUpperCase();
    if (action !== 'ALLOW' && action !== 'ALLOW IN') continue;

    const rawTo = String(rule.to || '').trim();
    const rawFrom = String(rule.from || '').trim();
    if (/\(v6\)/i.test(rawTo) || /\(v6\)/i.test(rawFrom)) continue;

    const toLower = rawTo.toLowerCase();
    const targetsSmb =
      /^samba(?:\s|$)/i.test(toLower) ||
      /^445(?:\/tcp)?(?:\s|$)/i.test(toLower) ||
      /^microsoft-ds(?:\s|$)/i.test(toLower);
    if (!targetsSmb) continue;

    const cleanFrom = rawFrom.replace(/\s+#.*$/, '').trim();
    if (/^anywhere$/i.test(cleanFrom)) {
      return { allowed: true, restrictedFrom: null, warning: null };
    }
    if (isValidIpv4OrCidr(cleanFrom)) {
      matchedRestrictedFrom = matchedRestrictedFrom || cleanFrom;
    }
  }

  if (matchedRestrictedFrom) {
    return {
      allowed: true,
      restrictedFrom: matchedRestrictedFrom,
      warning: `UFW allows SMB only from ${matchedRestrictedFrom}. If your PC has a different IP or subnet, update the rule to match your LAN.`,
    };
  }

  return { allowed: false, restrictedFrom: null, warning: null };
}

export function checkUfwAllowsSmb(ufwStatus: ParsedUfwStatus | null | undefined): boolean {
  return inspectUfwSmbRules(ufwStatus).allowed;
}

export function upsertAetherSmbShare(smbConf: string, share: ManagedSmbShare): string {
  const safeName = validateSmbShareName(share.name);
  const cleaned = removeAetherSmbShare(smbConf, safeName).trimEnd();
  const isReadOnly = Boolean(share.readOnly);
  const isGuestOk = Boolean(share.guestOk);
  const block = [
    `# --- AETHEROS_SHARE_START:${safeName} ---`,
    `[${safeName}]`,
    `   comment = ${(share.comment || `AetherOS share (${safeName})`).replace(/[\r\n]/g, ' ')}`,
    `   path = ${share.path.replace(/[\r\n]/g, '')}`,
    `   available = yes`,
    `   browseable = yes`,
    `   writable = ${isReadOnly ? 'no' : 'yes'}`,
    `   read only = ${isReadOnly ? 'yes' : 'no'}`,
    `   guest ok = ${isGuestOk ? 'yes' : 'no'}`,
    ...(isGuestOk
      ? [`   public = yes`, `   force user = nobody`]
      : [`   valid users = aether`, `   force user = aether`, `   force group = aether`]),
    `   create mask = 0664`,
    `   force create mode = 0664`,
    `   directory mask = 0775`,
    `   force directory mode = 0775`,
    `# --- AETHEROS_SHARE_END:${safeName} ---`,
  ].join('\n');

  return cleaned ? `${cleaned}\n\n${block}\n` : `${block}\n`;
}

export function removeAetherSmbShare(smbConf: string, shareName: string): string {
  const safeName = validateSmbShareName(shareName);
  const blockRe = new RegExp(
    `\\r?\\n?# --- AETHEROS_SHARE_START:${safeName} ---[\\s\\S]*?# --- AETHEROS_SHARE_END:${safeName} ---\\r?\\n?`,
    'g',
  );
  return smbConf.replace(blockRe, '\n').replace(/\n{3,}/g, '\n\n');
}

function parseMemUnitToMb(rawValue: string): number {
  const match = rawValue.trim().match(/^([\d.]+)\s*(B|KiB|MiB|GiB|TiB|KB|MB|GB|TB|kB)?$/i);
  if (!match) return 0;
  const num = Number(match[1]);
  if (!Number.isFinite(num)) return 0;
  const unit = (match[2] || 'B').toLowerCase();
  switch (unit) {
    case 'b':
      return Math.round(num / (1024 * 1024));
    case 'kib':
    case 'kb':
      return Math.round(num / 1024);
    case 'mib':
    case 'mb':
      return Math.round(num);
    case 'gib':
    case 'gb':
      return Math.round(num * 1024);
    case 'tib':
    case 'tb':
      return Math.round(num * 1024 * 1024);
    default:
      return Math.round(num);
  }
}

export function parseDockerStatsOutput(stdout: string): Map<string, ParsedContainerStat> {
  const map = new Map<string, ParsedContainerStat>();
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const [idPart, cpuPart, memPart] = line.split('|');
    if (!idPart) continue;
    const id = idPart.trim();
    const cpuPercent = Math.round((parseFloat((cpuPart || '0').replace('%', '')) || 0) * 10) / 10;
    const memUsedStr = (memPart || '0MiB').split('/')[0] || '0MiB';
    const memoryMb = parseMemUnitToMb(memUsedStr);
    map.set(id, { id, cpuPercent, memoryMb });
  }
  return map;
}

export function updateEnvFileContent(
  existingContent: string,
  updates: Record<string, string>,
): string {
  const lines = existingContent ? existingContent.split(/\r?\n/) : [];
  const handled = new Set<string>();
  const nextLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) {
      return line;
    }
    const eqIdx = line.indexOf('=');
    const key = line.slice(0, eqIdx).trim();
    if (Object.prototype.hasOwnProperty.call(updates, key)) {
      handled.add(key);
      const safeVal = String(updates[key]).replace(/[\r\n]/g, '');
      return `${key}=${safeVal}`;
    }
    return line;
  });

  for (const [key, value] of Object.entries(updates)) {
    if (!handled.has(key)) {
      const safeVal = String(value).replace(/[\r\n]/g, '');
      nextLines.push(`${key}=${safeVal}`);
    }
  }

  return `${nextLines.join('\n').replace(/\n+$/, '')}\n`;
}

export function applyResourceLimitsToCompose(
  yamlContent: string,
  limits: { memoryLimitMb?: number | null; cpuLimit?: number | null },
  targetServiceName?: string,
): string {
  const parsed = yaml.load(yamlContent) as ComposeFile | null;
  if (!parsed || typeof parsed !== 'object' || !parsed.services || typeof parsed.services !== 'object') {
    throw new Error('Docker Compose YAML must define a valid "services" mapping.');
  }

  const keys = Object.keys(parsed.services);
  if (keys.length === 0) throw new Error('Docker Compose YAML contains no services.');
  const targetKey = targetServiceName && parsed.services[targetServiceName] ? targetServiceName : keys[0];
  const service = parsed.services[targetKey];
  if (!service || typeof service !== 'object') {
    throw new Error('Target service definition is invalid.');
  }

  const memMb = limits.memoryLimitMb && limits.memoryLimitMb > 0 ? Math.round(limits.memoryLimitMb) : null;
  const cpus = limits.cpuLimit && limits.cpuLimit > 0 ? Number(limits.cpuLimit.toFixed(2)) : null;

  if (memMb !== null || cpus !== null) {
    service.deploy = service.deploy ?? {};
    service.deploy.resources = service.deploy.resources ?? {};
    const existingLimits = { ...(service.deploy.resources.limits || {}) };
    if (memMb !== null) {
      existingLimits.memory = `${memMb}M`;
    } else {
      delete existingLimits.memory;
    }
    if (cpus !== null) {
      existingLimits.cpus = String(cpus);
    } else {
      delete existingLimits.cpus;
    }
    if (Object.keys(existingLimits).length > 0) {
      service.deploy.resources.limits = existingLimits;
    } else {
      delete service.deploy.resources.limits;
    }
  } else if (service.deploy?.resources?.limits) {
    delete service.deploy.resources.limits;
    if (Object.keys(service.deploy.resources).length === 0) {
      delete service.deploy.resources;
    }
    if (Object.keys(service.deploy).length === 0) {
      delete service.deploy;
    }
  }

  return yaml.dump(parsed, {
    indent: 2,
    lineWidth: 100,
    noRefs: true,
    sortKeys: false,
  });
}
