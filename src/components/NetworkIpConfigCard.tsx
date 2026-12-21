import { Check, Copy, Network, RefreshCw, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { applyNetworkIpConfig } from '../services/serverOsClient';
import {
  ApplyNetworkIpResponse,
  IpAssignmentMode,
  NetworkFirewallData,
  NetworkInterfaceInfo,
} from '../types/serverOs';
import { ConfirmActionModal } from './ConfirmActionModal';

interface NetworkIpConfigCardProps {
  netData: NetworkFirewallData | null;
  onRefresh: () => Promise<void> | void;
  onUpdated: (res: ApplyNetworkIpResponse) => void;
  onBanner: (type: 'ok' | 'err', text: string) => void;
}

const PREFIX_OPTIONS: Array<{ value: number; mask: string }> = [
  { value: 8, mask: '255.0.0.0' },
  { value: 16, mask: '255.255.0.0' },
  { value: 20, mask: '255.255.240.0' },
  { value: 22, mask: '255.255.252.0' },
  { value: 23, mask: '255.255.254.0' },
  { value: 24, mask: '255.255.255.0' },
  { value: 25, mask: '255.255.255.128' },
  { value: 26, mask: '255.255.255.192' },
  { value: 27, mask: '255.255.255.224' },
  { value: 28, mask: '255.255.255.240' },
  { value: 29, mask: '255.255.255.248' },
  { value: 30, mask: '255.255.255.252' },
];

function isValidIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^(?:0|[1-9]\d{0,2})$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function ipToInt(ip: string): number | null {
  if (!isValidIpv4(ip)) return null;
  const [a, b, c, d] = ip.trim().split('.').map(Number);
  return ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
}

function isSameSubnet(a: string, b: string, prefix: number): boolean {
  const ia = ipToInt(a);
  const ib = ipToInt(b);
  if (ia === null || ib === null) return false;
  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  return (ia & mask) === (ib & mask);
}

function isEditableInterface(nic: NetworkInterfaceInfo): boolean {
  if (typeof nic.editable === 'boolean') return nic.editable;
  return !/^(lo|docker\d*|br-|veth|virbr|cni|flannel|wg|tun|tap|tailscale|zt)/i.test(nic.iface);
}

export function NetworkIpConfigCard({
  netData,
  onRefresh,
  onUpdated,
  onBanner,
}: NetworkIpConfigCardProps) {
  const [editingIface, setEditingIface] = useState<string | null>(null);
  const [mode, setMode] = useState<IpAssignmentMode>('dhcp');
  const [address, setAddress] = useState('');
  const [prefixLength, setPrefixLength] = useState(24);
  const [gateway, setGateway] = useState('');
  const [dnsText, setDnsText] = useState('1.1.1.1, 9.9.9.9');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const [copiedMac, setCopiedMac] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const interfaces = netData?.interfaces || [];
  const activeNic = editingIface ? interfaces.find((n) => n.iface === editingIface) || null : null;

  const openEditor = (nic: NetworkInterfaceInfo) => {
    setEditingIface(nic.iface);
    setMode(nic.mode === 'static' ? 'static' : 'dhcp');
    setAddress(nic.ip4 || '');
    setPrefixLength(nic.prefixLength || 24);
    setGateway(
      nic.gateway ||
        (nic.ip4 && isValidIpv4(nic.ip4)
          ? `${nic.ip4.split('.').slice(0, 3).join('.')}.1`
          : '192.168.1.1'),
    );
    const dnsList = nic.dnsServers?.length ? nic.dnsServers : netData?.dnsServers || ['1.1.1.1', '9.9.9.9'];
    setDnsText(dnsList.join(', '));
  };

  const handleCopyMac = async (mac: string, iface: string) => {
    try {
      await navigator.clipboard.writeText(mac);
      setCopiedMac(iface);
      window.setTimeout(() => setCopiedMac(null), 1600);
    } catch {
      onBanner('err', 'Clipboard access was denied. Copy the MAC address manually.');
    }
  };

  const parsedDns = dnsText
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let validationError = '';
  if (activeNic && mode === 'static') {
    if (!isValidIpv4(address)) {
      validationError = 'Enter a valid IPv4 address (e.g. 192.168.1.42).';
    } else if (!isValidIpv4(gateway)) {
      validationError = 'Enter a valid default gateway (e.g. 192.168.1.1).';
    } else if (address.trim() === gateway.trim()) {
      validationError = 'IPv4 address and default gateway cannot be identical.';
    } else if (!isSameSubnet(address, gateway, prefixLength)) {
      validationError = `Gateway ${gateway} is outside subnet ${address}/${prefixLength}.`;
    } else if (parsedDns.some((d) => !isValidIpv4(d))) {
      validationError = 'Each DNS server must be a valid IPv4 address.';
    } else if (parsedDns.length > 4) {
      validationError = 'Enter up to 4 DNS servers.';
    }
  }

  const handleConfirmApply = async () => {
    if (!activeNic) return;
    setApplying(true);
    try {
      const res = await applyNetworkIpConfig({
        iface: activeNic.iface,
        mode,
        address: mode === 'static' ? address.trim() : undefined,
        prefixLength: mode === 'static' ? prefixLength : undefined,
        gateway: mode === 'static' ? gateway.trim() : undefined,
        dnsServers: mode === 'static' ? parsedDns : undefined,
      });
      onBanner('ok', res.message);
      onUpdated(res);
      setConfirmOpen(false);
      setEditingIface(null);
    } catch (err) {
      onBanner('err', err instanceof Error ? err.message : 'Failed to apply network IP configuration.');
    } finally {
      setApplying(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const ipWillChange =
    activeNic && mode === 'static' && address.trim() && address.trim() !== (activeNic.ip4 || '').trim();

  return (
    <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Network className="h-4 w-4 text-[var(--md-primary)]" />
            <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
              Network Interfaces &amp; IP Assignment
            </h3>
          </div>
          <p className="mt-1 text-xs text-[#9E9FA8]">
            Switch physical interfaces between automatic <span className="text-[#E4E2E6]">DHCP</span> and a fixed <span className="text-[#E4E2E6]">Static / Reserved IP</span> (applied via Ubuntu Netplan).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-[#9E9FA8]">
            DNS: {(netData?.dnsServers || []).join(', ') || '1.1.1.1'}
          </span>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            aria-label="Refresh network interfaces"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.11] text-[#E4E2E6] hover:bg-white/[0.18] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {interfaces.map((nic) => {
          const editable = isEditableInterface(nic);
          const isEditing = editingIface === nic.iface;
          const isStatic = nic.mode === 'static';
          return (
            <div
              key={nic.iface}
              className={`rounded-2xl border p-4 transition ${
                isEditing
                  ? 'border-[var(--md-primary)] bg-white/[0.08]'
                  : 'border-white/[0.14] bg-white/[0.055]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-[#E4E2E6]">
                    {nic.iface}
                  </span>
                  {editable ? (
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wider ${
                        isStatic ? 'text-[#C4D0FF]' : 'text-[#A6D5B0]'
                      }`}
                    >
                      {isStatic ? 'Static IP' : 'DHCP'}
                    </span>
                  ) : null}
                </div>
                <span className="rounded-full bg-[#21422C] px-2.5 py-0.5 text-[10px] font-medium text-[#A6D5B0]">
                  {nic.operstate} {nic.speed ? `· ${nic.speed} Mbps` : ''}
                </span>
              </div>

              <div className="mt-2.5 space-y-1 font-mono text-xs text-[#C4C6D0]">
                <div>
                  IPv4: {nic.ip4 || '—'}
                  {nic.ip4 && nic.prefixLength ? `/${nic.prefixLength}` : ''}
                </div>
                {nic.gateway ? <div>Gateway: {nic.gateway}</div> : null}
                <div className="truncate">IPv6: {nic.ip6 || '—'}</div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">MAC: {nic.mac || '—'}</span>
                  {nic.mac ? (
                    <button
                      type="button"
                      onClick={() => void handleCopyMac(nic.mac, nic.iface)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/[0.09] px-2 py-0.5 text-[10px] font-sans font-medium text-[#E4E2E6] hover:bg-white/[0.16] cursor-pointer"
                    >
                      {copiedMac === nic.iface ? (
                        <>
                          <Check className="h-3 w-3 text-[#A6D5B0]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy MAC
                        </>
                      )}
                    </button>
                  ) : null}
                </div>
              </div>

              {editable ? (
                <div className="mt-3 flex items-center justify-end border-t border-white/[0.08] pt-3">
                  <button
                    type="button"
                    onClick={() => (isEditing ? setEditingIface(null) : openEditor(nic))}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                      isEditing
                        ? 'bg-white/[0.14] text-[#E4E2E6]'
                        : 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] hover:opacity-90'
                    }`}
                  >
                    {isEditing ? 'Cancel' : 'Configure IP'}
                  </button>
                </div>
              ) : (
                <p className="mt-3 border-t border-white/[0.08] pt-2.5 text-[11px] text-[#7E808A]">
                  Virtual / container interface (managed automatically)
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Inline DHCP / Static IP Editor */}
      {activeNic && (
        <div className="mt-4 rounded-2xl border border-white/[0.14] bg-black/25 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="font-mono text-sm font-semibold text-[#E4E2E6]">
                Configure {activeNic.iface}
              </h4>
              <p className="mt-0.5 text-[11px] text-[#9E9FA8]">
                Writes <span className="font-mono text-[#C4C6D0]">/etc/netplan/99-aetheros-network.yaml</span> and validates with <span className="font-mono text-[#C4C6D0]">netplan generate</span> before applying.
              </p>
            </div>
            <div
              role="group"
              aria-label="IP assignment mode"
              className="inline-flex rounded-full border border-white/[0.14] bg-white/[0.06] p-1"
            >
              <button
                type="button"
                aria-pressed={mode === 'dhcp'}
                onClick={() => setMode('dhcp')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  mode === 'dhcp'
                    ? 'bg-[var(--md-primary)] text-[var(--md-on-primary)]'
                    : 'text-[#C4C6D0] hover:text-[#E4E2E6]'
                }`}
              >
                DHCP (Auto)
              </button>
              <button
                type="button"
                aria-pressed={mode === 'static'}
                onClick={() => setMode('static')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  mode === 'static'
                    ? 'bg-[var(--md-primary)] text-[var(--md-on-primary)]'
                    : 'text-[#C4C6D0] hover:text-[#E4E2E6]'
                }`}
              >
                Static / Reserved IP
              </button>
            </div>
          </div>

          {mode === 'dhcp' ? (
            <p className="mt-3 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-3 text-xs leading-relaxed text-[#C4C6D0]">
              Your router will assign an IPv4 address, gateway, and DNS servers automatically. To keep the same address while staying on DHCP, copy the MAC address (<span className="font-mono text-[#E4E2E6]">{activeNic.mac || '—'}</span>) and add a <span className="font-semibold text-[#E4E2E6]">DHCP reservation</span> in your router.
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="net-static-ip"
                  className="mb-1 block text-xs font-medium text-[#C4C6D0]"
                >
                  Reserved IPv4 Address
                </label>
                <input
                  id="net-static-ip"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="192.168.1.42"
                  className="min-h-[42px] w-full rounded-xl border border-white/[0.14] bg-white/[0.09] px-3 py-2 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="net-static-prefix"
                  className="mb-1 block text-xs font-medium text-[#C4C6D0]"
                >
                  Subnet Mask / Prefix
                </label>
                <select
                  id="net-static-prefix"
                  value={prefixLength}
                  onChange={(e) => setPrefixLength(Number(e.target.value))}
                  className="min-h-[42px] w-full rounded-xl border border-white/[0.14] bg-[#161920] px-3 py-2 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                >
                  {PREFIX_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      /{opt.value} ({opt.mask})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="net-static-gateway"
                  className="mb-1 block text-xs font-medium text-[#C4C6D0]"
                >
                  Default Gateway
                </label>
                <input
                  id="net-static-gateway"
                  type="text"
                  value={gateway}
                  onChange={(e) => setGateway(e.target.value)}
                  placeholder="192.168.1.1"
                  className="min-h-[42px] w-full rounded-xl border border-white/[0.14] bg-white/[0.09] px-3 py-2 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="net-static-dns"
                  className="mb-1 block text-xs font-medium text-[#C4C6D0]"
                >
                  DNS Servers
                </label>
                <input
                  id="net-static-dns"
                  type="text"
                  value={dnsText}
                  onChange={(e) => setDnsText(e.target.value)}
                  placeholder="1.1.1.1, 9.9.9.9"
                  className="min-h-[42px] w-full rounded-xl border border-white/[0.14] bg-white/[0.09] px-3 py-2 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                />
              </div>
            </div>
          )}

          {validationError && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#FFB4AB]/35 bg-[#3A2326]/70 px-3 py-2 text-xs text-[#FFDAD6]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {!validationError && ipWillChange && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#F2C97D]/35 bg-[#3B2E14]/70 px-3 py-2 text-xs text-[#FFE6B0]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                Your dashboard address will move from <span className="font-mono">{activeNic.ip4}</span> to <span className="font-mono font-semibold">{address.trim()}</span>. Update any bookmarks or router port forwards afterwards.
              </span>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingIface(null)}
              className="min-h-[40px] rounded-full bg-white/[0.11] px-4 text-xs font-medium text-[#E4E2E6] hover:bg-white/[0.18] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={Boolean(validationError) || applying}
              onClick={() => setConfirmOpen(true)}
              className="min-h-[40px] rounded-full bg-[var(--md-primary)] px-5 text-xs font-semibold text-[var(--md-on-primary)] transition hover:opacity-90 disabled:opacity-45 cursor-pointer"
            >
              {mode === 'dhcp' ? 'Switch to DHCP' : 'Apply Static IP'}
            </button>
          </div>
        </div>
      )}

      {netData?.netplanAvailable === false && (
        <p className="mt-3 rounded-2xl border border-[#F2C97D]/25 bg-[#3B2E14]/45 px-3.5 py-2.5 text-[11px] text-[#FFE6B0]">
          Netplan was not detected on this host. You can still copy the MAC address above to configure a DHCP reservation directly in your router.
        </p>
      )}

      <ConfirmActionModal
        isOpen={confirmOpen && Boolean(activeNic)}
        title={
          mode === 'dhcp'
            ? `Switch ${activeNic?.iface} to DHCP?`
            : `Apply Static IP ${address.trim()} on ${activeNic?.iface}?`
        }
        subtitle="Ubuntu Netplan Network Change"
        description={
          mode === 'dhcp'
            ? 'Your server will release its static configuration and request an IPv4 address automatically from your router. If its IP changes, reconnect using the new address.'
            : `AetherOS will validate the Netplan configuration with netplan generate before applying ${address.trim()}/${prefixLength} (gateway ${gateway.trim()}). Make sure this IP is outside your router's dynamic DHCP pool to avoid conflicts.`
        }
        confirmLabel={mode === 'dhcp' ? 'Switch to DHCP' : 'Apply Static IP'}
        tone={ipWillChange || mode === 'dhcp' ? 'danger' : 'warning'}
        busy={applying}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirmApply}
      />
    </div>
  );
}
