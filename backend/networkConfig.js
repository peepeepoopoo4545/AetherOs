import * as yaml from 'js-yaml';

export const NETPLAN_DROPIN_FILENAME = '99-aetheros-network.yaml';

const IFACE_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_.:-]{0,14}$/;
const VIRTUAL_IFACE_RE =
  /^(lo|docker\d*|br-|veth|virbr|cni|flannel|wg|tun|tap|tailscale|zt|dummy|sit|gre|ip6tnl)/i;
const IPV4_OCTET_RE = /^(?:0|[1-9]\d{0,2})$/;

export function isEditableNetworkInterface(ifaceName) {
  const name = typeof ifaceName === 'string' ? ifaceName.trim() : '';
  if (!name || !IFACE_NAME_RE.test(name)) return false;
  if (VIRTUAL_IFACE_RE.test(name)) return false;
  return true;
}

export function isValidIpv4Syntax(ip) {
  if (typeof ip !== 'string') return false;
  const trimmed = ip.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!IPV4_OCTET_RE.test(part)) return false;
    const num = Number(part);
    if (!Number.isInteger(num) || num < 0 || num > 255) return false;
  }
  return true;
}

export function ipv4ToInt(ip) {
  if (!isValidIpv4Syntax(ip)) return null;
  const [a, b, c, d] = ip.trim().split('.').map(Number);
  return (((a << 24) | (b << 16) | (c << 8) | d) >>> 0);
}

export function validatePrefixLength(prefix) {
  const num = Number(prefix);
  if (!Number.isInteger(num) || num < 8 || num > 30) {
    throw new Error('Subnet prefix must be an integer between 8 and 30 (e.g. 24 for 255.255.255.0).');
  }
  return num;
}

export function prefixToNetmask(prefix) {
  const p = validatePrefixLength(prefix);
  const mask = (0xffffffff << (32 - p)) >>> 0;
  return [
    (mask >>> 24) & 255,
    (mask >>> 16) & 255,
    (mask >>> 8) & 255,
    mask & 255,
  ].join('.');
}

export function isSameIpv4Subnet(ipA, ipB, prefixLength) {
  const a = ipv4ToInt(ipA);
  const b = ipv4ToInt(ipB);
  if (a === null || b === null) return false;
  const p = validatePrefixLength(prefixLength);
  const mask = (0xffffffff << (32 - p)) >>> 0;
  return (a & mask) === (b & mask);
}

export function validateHostIpv4(ip, label = 'IPv4 address') {
  const clean = typeof ip === 'string' ? ip.trim() : '';
  if (!isValidIpv4Syntax(clean)) {
    throw new Error(`${label} must be a valid IPv4 address (e.g. 192.168.1.42).`);
  }
  const first = Number(clean.split('.')[0]);
  if (clean === '0.0.0.0' || clean === '255.255.255.255') {
    throw new Error(`${label} cannot be ${clean}.`);
  }
  if (first === 127) {
    throw new Error(`${label} cannot be a loopback address (127.x.x.x).`);
  }
  if (first >= 224) {
    throw new Error(`${label} cannot be a multicast or reserved address (${clean}).`);
  }
  return clean;
}

export function validateDnsServers(rawDns) {
  const list = Array.isArray(rawDns)
    ? rawDns
    : typeof rawDns === 'string'
      ? rawDns.split(/[\s,;]+/)
      : [];
  const cleaned = [];
  const seen = new Set();
  for (const item of list) {
    const val = String(item || '').trim();
    if (!val) continue;
    if (!isValidIpv4Syntax(val) || val === '0.0.0.0' || val === '255.255.255.255') {
      throw new Error(`Invalid DNS server IPv4 address: "${val}".`);
    }
    if (!seen.has(val)) {
      seen.add(val);
      cleaned.push(val);
    }
  }
  if (cleaned.length > 4) {
    throw new Error('Specify up to 4 DNS servers.');
  }
  return cleaned;
}

export function validateNetworkConfigInput(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const iface = typeof raw.iface === 'string' ? raw.iface.trim() : '';
  if (!isEditableNetworkInterface(iface)) {
    throw new Error(`Interface "${iface || 'unknown'}" cannot be edited (loopback or virtual interface).`);
  }

  const mode = String(raw.mode || '').trim().toLowerCase();
  if (mode !== 'dhcp' && mode !== 'static') {
    throw new Error('IP assignment mode must be "dhcp" or "static".');
  }

  if (mode === 'dhcp') {
    return {
      iface,
      mode: 'dhcp',
      address: '',
      prefixLength: 24,
      gateway: '',
      dnsServers: [],
    };
  }

  const address = validateHostIpv4(raw.address, 'IPv4 address');
  const prefixLength = validatePrefixLength(raw.prefixLength ?? 24);
  const gateway = validateHostIpv4(raw.gateway, 'Default gateway');
  if (address === gateway) {
    throw new Error('IPv4 address and default gateway cannot be identical.');
  }
  if (!isSameIpv4Subnet(address, gateway, prefixLength)) {
    throw new Error(
      `Default gateway (${gateway}) is not inside subnet ${address}/${prefixLength} (${prefixToNetmask(prefixLength)}).`,
    );
  }
  const intAddr = ipv4ToInt(address);
  const mask = (0xffffffff << (32 - prefixLength)) >>> 0;
  const networkInt = (intAddr & mask) >>> 0;
  const broadcastInt = (networkInt | (~mask >>> 0)) >>> 0;
  if (intAddr === networkInt || intAddr === broadcastInt) {
    throw new Error(
      `IPv4 address (${address}) cannot be the network or broadcast address for /${prefixLength}.`,
    );
  }

  const dnsServers = validateDnsServers(raw.dnsServers);

  return {
    iface,
    mode: 'static',
    address,
    prefixLength,
    gateway,
    dnsServers,
  };
}

export function parseIpRouteDefaultGateway(stdout) {
  const lines = String(stdout || '').split(/\r?\n/);
  const byIface = {};
  let primary = { iface: '', gateway: '' };
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const match = line.match(/^default\s+via\s+(\d+\.\d+\.\d+\.\d+)\s+dev\s+([^\s]+)/i);
    if (!match) continue;
    const gateway = match[1];
    const iface = match[2];
    if (!byIface[iface]) byIface[iface] = gateway;
    if (!primary.iface) primary = { iface, gateway };
  }
  return { primary, byIface };
}

export function parseIpAddrPrefix(stdout) {
  const byIface = {};
  const lines = String(stdout || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const match = rawLine.trim().match(/^\d+:\s+([^\s@]+)[^\n]*?\binet\s+(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})\b/);
    if (!match) continue;
    const iface = match[1];
    const address = match[2];
    const prefixLength = Number(match[3]);
    if (!byIface[iface] && Number.isInteger(prefixLength)) {
      byIface[iface] = { address, prefixLength };
    }
  }
  return byIface;
}

export function parseNetplanConfig(yamlContent, targetIface = '') {
  let parsed;
  try {
    parsed = yaml.load(yamlContent);
  } catch {
    return { renderer: 'networkd', interfaces: {} };
  }
  const network = parsed && typeof parsed === 'object' ? parsed.network : null;
  if (!network || typeof network !== 'object') {
    return { renderer: 'networkd', interfaces: {} };
  }

  const renderer = network.renderer === 'NetworkManager' ? 'NetworkManager' : 'networkd';
  const interfaces = {};

  for (const section of ['ethernets', 'wifis']) {
    const entries = network[section];
    if (!entries || typeof entries !== 'object') continue;
    for (const [iface, def] of Object.entries(entries)) {
      if (!def || typeof def !== 'object') continue;
      if (targetIface && iface !== targetIface) continue;

      const isDhcp = def.dhcp4 === true;
      const addrList = Array.isArray(def.addresses) ? def.addresses : [];
      const firstCidr = addrList.find((a) => typeof a === 'string' && a.includes('/')) || '';
      const [addrPart = '', prefixPart = ''] = firstCidr.split('/');
      const prefixNum = Number(prefixPart);

      let gateway = '';
      if (Array.isArray(def.routes)) {
        const defaultRoute = def.routes.find(
          (r) => r && typeof r === 'object' && (r.to === 'default' || r.to === '0.0.0.0/0') && typeof r.via === 'string',
        );
        if (defaultRoute) gateway = defaultRoute.via.trim();
      }
      if (!gateway && typeof def.gateway4 === 'string') {
        gateway = def.gateway4.trim();
      }

      const dnsServers =
        def.nameservers && Array.isArray(def.nameservers.addresses)
          ? def.nameservers.addresses.map((d) => String(d).trim()).filter(isValidIpv4Syntax)
          : [];

      const mode = !isDhcp && isValidIpv4Syntax(addrPart) ? 'static' : 'dhcp';
      interfaces[iface] = {
        mode,
        address: isValidIpv4Syntax(addrPart) ? addrPart : '',
        prefixLength: Number.isInteger(prefixNum) && prefixNum >= 8 && prefixNum <= 30 ? prefixNum : 24,
        gateway,
        dnsServers,
        section,
      };
    }
  }

  return { renderer, interfaces };
}

export function buildAetherNetplanYaml(validatedConfig, { existingYaml = '', renderer = 'networkd' } = {}) {
  const safe = validateNetworkConfigInput(validatedConfig);
  const existing = existingYaml ? parseNetplanConfig(existingYaml) : { renderer, interfaces: {} };

  let baseDoc = {
    network: {
      version: 2,
      renderer: existing.renderer || (renderer === 'NetworkManager' ? 'NetworkManager' : 'networkd'),
    },
  };

  if (existingYaml) {
    try {
      const parsed = yaml.load(existingYaml);
      if (parsed && typeof parsed === 'object' && parsed.network && typeof parsed.network === 'object') {
        baseDoc = parsed;
        baseDoc.network.version = 2;
        if (!baseDoc.network.renderer) {
          baseDoc.network.renderer = renderer === 'NetworkManager' ? 'NetworkManager' : 'networkd';
        }
      }
    } catch {
      // Fall back to fresh doc if existing drop-in is unreadable
    }
  }

  const section = /^wl/i.test(safe.iface) && baseDoc.network.wifis?.[safe.iface] ? 'wifis' : 'ethernets';
  if (!baseDoc.network[section] || typeof baseDoc.network[section] !== 'object') {
    baseDoc.network[section] = {};
  }

  if (safe.mode === 'dhcp') {
    baseDoc.network[section][safe.iface] = {
      dhcp4: true,
    };
  } else {
    const entry = {
      dhcp4: false,
      addresses: [`${safe.address}/${safe.prefixLength}`],
      routes: [
        {
          to: 'default',
          via: safe.gateway,
        },
      ],
    };
    if (safe.dnsServers.length > 0) {
      entry.nameservers = {
        addresses: [...safe.dnsServers],
      };
    }
    baseDoc.network[section][safe.iface] = entry;
  }

  return yaml.dump(baseDoc, {
    indent: 2,
    lineWidth: 100,
    noRefs: true,
    sortKeys: false,
  });
}
