import {
  Check,
  Copy,
  KeyRound,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { CURRENT_APP_VERSION } from '../data/changelog';
import {
  createPairedDevice,
  fetchPairedDevices,
  revokePairedDevice,
} from '../services/serverOsClient';
import { CreatePairedDeviceResponse, DeviceTokenScope, PairedDevice } from '../types/serverOs';
import { ConfirmActionModal } from './ConfirmActionModal';
import { PWAInstallButton } from './PWAInstallButton';

interface MobileDevicesCardProps {
  onBanner: (type: 'ok' | 'err', text: string) => void;
}

export function MobileDevicesCard({ onBanner }: MobileDevicesCardProps) {
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [hostname, setHostname] = useState('');
  const [serverVersion, setServerVersion] = useState(CURRENT_APP_VERSION);
  const [loading, setLoading] = useState(false);

  const [deviceName, setDeviceName] = useState('');
  const [localUrl, setLocalUrl] = useState('');
  const [remoteUrl, setRemoteUrl] = useState('');
  const [scope, setScope] = useState<DeviceTokenScope>('admin');
  const [serverId, setServerId] = useState('');
  const [creating, setCreating] = useState(false);

  const [pairingResult, setPairingResult] = useState<CreatePairedDeviceResponse | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedField, setCopiedField] = useState<'token' | 'payload' | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<PairedDevice | null>(null);
  const [revoking, setRevoking] = useState(false);

  const loadDevices = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchPairedDevices();
      setDevices(res.devices);
      setHostname(res.hostname);
      setServerId(res.serverId || '');
      setServerVersion(res.version || CURRENT_APP_VERSION);
      setLocalUrl((prev) => prev || res.suggestedLocalUrl || window.location.origin);
    } catch (err) {
      onBanner('err', err instanceof Error ? err.message : 'Failed to load paired devices.');
    } finally {
      setLoading(false);
    }
  }, [onBanner]);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  const handlePair = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await createPairedDevice({
        name: deviceName,
        localUrl,
        remoteUrl,
        scope,
      });
      const payloadJson = JSON.stringify(created.pairingPayload);
      const dataUrl = await QRCode.toDataURL(payloadJson, {
        width: 280,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0B0E14',
          light: '#FFFFFF',
        },
      });
      setQrDataUrl(dataUrl);
      setPairingResult(created);
      setDeviceName('');
      setDevices((prev) => [
        {
          id: created.id,
          name: created.name,
          scope: created.scope || scope,
          createdAt: created.createdAt,
          lastUsedAt: created.lastUsedAt,
        },
        ...prev,
      ]);
      onBanner('ok', `Paired device token created for "${created.name}" (${(created.scope || scope) === 'readonly' ? 'read-only' : 'full access'}). Scan or copy the pairing code now — the token is shown only once.`);
    } catch (err) {
      onBanner('err', err instanceof Error ? err.message : 'Failed to create device token.');
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async (text: string, field: 'token' | 'payload') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      onBanner('err', 'Clipboard access was denied. Copy the value manually.');
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await revokePairedDevice(revokeTarget.id);
      setDevices((prev) => prev.filter((d) => d.id !== revokeTarget.id));
      onBanner(
        'ok',
        `Revoked "${revokeTarget.name}". Active REST and WebSocket terminal sessions for this device are closed.`,
      );
      setRevokeTarget(null);
    } catch (err) {
      onBanner('err', err instanceof Error ? err.message : 'Failed to revoke device token.');
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <Smartphone className="h-4 w-4 text-[var(--md-primary)]" />
            <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
              Mobile Devices &amp; QR Pairing
            </h3>
          </div>
          <p className="mt-1 text-xs text-[#9E9FA8]">
            Create named, revocable tokens so your phone or companion app connects securely without typing your admin password. Only SHA-256 token hashes are stored on disk.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadDevices()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-white/[0.11] px-3.5 py-2 text-xs font-medium text-[#E4E2E6] hover:bg-white/[0.18] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Create Paired Device Form */}
      <form
        onSubmit={handlePair}
        className="mt-4 space-y-4 rounded-2xl border border-white/[0.12] bg-black/25 p-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="pair-device-name"
              className="mb-1.5 block text-xs font-medium text-[#C4C6D0]"
            >
              Device Name
            </label>
            <input
              id="pair-device-name"
              type="text"
              required
              maxLength={60}
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="e.g. iPhone 16, Pixel 9"
              className="min-h-[44px] w-full rounded-xl border border-white/[0.14] bg-white/[0.09] px-3.5 py-2 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="pair-device-scope"
              className="mb-1.5 block text-xs font-medium text-[#C4C6D0]"
            >
              Access Scope
            </label>
            <select
              id="pair-device-scope"
              value={scope}
              onChange={(e) => setScope(e.target.value === 'readonly' ? 'readonly' : 'admin')}
              className="min-h-[44px] w-full rounded-xl border border-white/[0.14] bg-[#161920] px-3.5 py-2 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
            >
              <option value="admin">Admin — Full control &amp; terminal</option>
              <option value="readonly">Read-only — Stats, apps, logs &amp; widgets</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="pair-local-url"
              className="mb-1.5 block text-xs font-medium text-[#C4C6D0]"
            >
              Local LAN URL (Home)
            </label>
            <input
              id="pair-local-url"
              type="url"
              value={localUrl}
              onChange={(e) => setLocalUrl(e.target.value)}
              placeholder="http://192.168.1.10:8080"
              className="min-h-[44px] w-full rounded-xl border border-white/[0.14] bg-white/[0.09] px-3.5 py-2 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="pair-remote-url"
              className="mb-1.5 block text-xs font-medium text-[#C4C6D0]"
            >
              Remote Tunnel URL (Optional)
            </label>
            <input
              id="pair-remote-url"
              type="url"
              value={remoteUrl}
              onChange={(e) => setRemoteUrl(e.target.value)}
              placeholder="https://aether.yourdomain.com"
              className="min-h-[44px] w-full rounded-xl border border-white/[0.14] bg-white/[0.09] px-3.5 py-2 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] leading-relaxed text-[#9E9FA8]">
            {scope === 'readonly' ? (
              <>
                <span className="font-medium text-[#E4E2E6]">Read-only tokens</span> can view telemetry, apps, logs, drives, health, and home-screen widgets — mutations, file writes, power actions, and terminal access are blocked.
              </>
            ) : (
              <>
                The QR code lets your phone prefer the <span className="text-[#E4E2E6]">Local LAN URL</span> at home and fall back to the <span className="text-[#E4E2E6]">Remote URL</span> when away.
              </>
            )}
          </p>
          <button
            type="submit"
            disabled={creating || !deviceName.trim()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--md-primary)] px-5 py-2 text-xs font-semibold text-[var(--md-on-primary)] transition hover:opacity-90 disabled:opacity-45 cursor-pointer"
          >
            <QrCode className="h-4 w-4" />
            {creating ? 'Generating QR...' : 'Pair Device & Generate QR'}
          </button>
        </div>
      </form>

      {/* Active Paired Devices List */}
      <div className="mt-5">
        <div className="mb-2.5 flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
            Paired Devices ({devices.length})
          </h4>
          <span className="font-mono text-[11px] text-[#7E808A]">
            {hostname ? `${hostname} · v${serverVersion}` : `v${serverVersion}`}
            {serverId ? ` · ${serverId.slice(0, 8)}` : ''}
          </span>
        </div>

        {devices.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/[0.14] px-4 py-5 text-center text-xs text-[#9E9FA8]">
            No mobile devices paired yet. Create one above to scan a QR pairing code.
          </p>
        ) : (
          <div className="space-y-2.5">
            {devices.map((dev) => (
              <div
                key={dev.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.12] bg-white/[0.045] px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
                    <KeyRound className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-[#E4E2E6]">{dev.name}</p>
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wider ${
                          dev.scope === 'readonly' ? 'text-[#FFE6B0]' : 'text-[#A6D5B0]'
                        }`}
                      >
                        {dev.scope === 'readonly' ? 'Read-only' : 'Admin'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#9E9FA8]">
                      Paired {new Date(dev.createdAt).toLocaleDateString()} · Last used:{' '}
                      {dev.lastUsedAt ? new Date(dev.lastUsedAt).toLocaleString() : 'Never'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRevokeTarget(dev)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#3A2326] px-3.5 py-2 text-xs font-medium text-[#FFDAD6] hover:bg-[#4D2D31] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Revoke
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cloudflare Access Companion Tip */}
      <p className="mt-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#9E9FA8]">
        Using <span className="font-semibold text-[#E4E2E6]">Cloudflare Access</span> in front of your tunnel? Configure your mobile companion app with custom <span className="font-mono text-[#C4C6D0]">CF-Access-Client-Id</span> and <span className="font-mono text-[#C4C6D0]">CF-Access-Client-Secret</span> headers so requests pass through automatically.
      </p>

      {/* One-Time QR Pairing Modal */}
      {pairingResult && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-pairing-title"
          className="fixed inset-0 z-[75] flex items-center justify-center bg-[#05080f]/68 p-4 backdrop-blur-md"
        >
          <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-3xl liquid-glass-sheet p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="qr-pairing-title"
                  className="font-display text-lg font-semibold text-[#E4E2E6]"
                >
                  Pair “{pairingResult.name}”
                </h2>
                <p className="mt-0.5 text-xs text-[#9E9FA8]">
                  Scan this QR code in your AetherOS mobile companion app, or copy the fallback token / JSON below.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close QR pairing dialog"
                onClick={() => {
                  setPairingResult(null);
                  setQrDataUrl('');
                }}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.11] text-[#C4C6D0] hover:bg-white/[0.18] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-[240px_1fr] md:items-start">
              <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.14] bg-white p-3.5">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR pairing code for ${pairingResult.name}`}
                    className="h-48 w-48 object-contain md:h-52 md:w-52"
                  />
                ) : (
                  <div className="flex h-48 w-48 items-center justify-center text-xs text-slate-600 md:h-52 md:w-52">
                    Generating QR code...
                  </div>
                )}
              </div>

              <div className="min-w-0 space-y-2.5 rounded-2xl border border-white/[0.12] bg-black/30 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#9E9FA8]">Access Scope</span>
                  <span className={`font-semibold ${pairingResult.scope === 'readonly' ? 'text-[#FFE6B0]' : 'text-[#A6D5B0]'}`}>
                    {pairingResult.scope === 'readonly' ? 'Read-only (View & Widgets)' : 'Admin (Full Control)'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#9E9FA8]">Server ID</span>
                  <span className="max-w-[65%] truncate font-mono text-[#E4E2E6]">
                    {pairingResult.pairingPayload.serverId || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#9E9FA8]">Local URL</span>
                  <span className="truncate font-mono text-[#E4E2E6]">
                    {pairingResult.pairingPayload.localUrl || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#9E9FA8]">Remote URL</span>
                  <span className="truncate font-mono text-[#E4E2E6]">
                    {pairingResult.pairingPayload.remoteUrl || '—'}
                  </span>
                </div>
                <div className="border-t border-white/[0.08] pt-2.5">
                  <label
                    htmlFor="qr-fallback-token"
                    className="mb-1 block text-[11px] font-medium text-[#9E9FA8]"
                  >
                    Manual Fallback — One-time Token
                  </label>
                  <input
                    id="qr-fallback-token"
                    type="text"
                    readOnly
                    value={pairingResult.token}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full rounded-xl border border-white/[0.12] bg-black/40 px-3 py-2 font-mono text-[11px] text-[#C4D0FF] focus:border-[var(--md-primary)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="qr-fallback-json"
                    className="mb-1 block text-[11px] font-medium text-[#9E9FA8]"
                  >
                    Manual Fallback — Pairing JSON (emulators / no camera)
                  </label>
                  <textarea
                    id="qr-fallback-json"
                    readOnly
                    rows={4}
                    value={JSON.stringify(pairingResult.pairingPayload, null, 2)}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full resize-none rounded-xl border border-white/[0.12] bg-black/40 px-3 py-2 font-mono text-[11px] leading-relaxed text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[#F2C97D]/35 bg-[#3B2E14]/70 px-3.5 py-2.5 text-xs text-[#FFE6B0]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Copy or scan this device token now. For security, AetherOS stores only its hash and <span className="font-semibold">will never display it again</span>.
              </span>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(pairingResult.token, 'token')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white/[0.11] px-4 text-xs font-medium text-[#E4E2E6] hover:bg-white/[0.18] cursor-pointer"
              >
                {copiedField === 'token' ? <Check className="h-3.5 w-3.5 text-[#A6D5B0]" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedField === 'token' ? 'Token Copied' : 'Copy Token'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleCopy(JSON.stringify(pairingResult.pairingPayload, null, 2), 'payload')
                }
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white/[0.11] px-4 text-xs font-medium text-[#E4E2E6] hover:bg-white/[0.18] cursor-pointer"
              >
                {copiedField === 'payload' ? <Check className="h-3.5 w-3.5 text-[#A6D5B0]" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedField === 'payload' ? 'JSON Copied' : 'Copy Pairing JSON'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPairingResult(null);
                  setQrDataUrl('');
                }}
                className="min-h-[44px] rounded-full bg-[var(--md-primary)] px-5 text-xs font-semibold text-[var(--md-on-primary)] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        isOpen={Boolean(revokeTarget)}
        title={`Revoke "${revokeTarget?.name || ''}"?`}
        subtitle="Immediate Device Token Revocation"
        description="This immediately invalidates the device token for both REST API calls and live WebSocket terminal sessions. You can pair the device again later with a new QR code."
        confirmLabel="Revoke Device"
        tone="danger"
        busy={revoking}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={handleConfirmRevoke}
      />
    </div>
  );
}
