import { Bell, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  addNotificationEndpoint,
  fetchNotificationSettings,
  removeNotificationEndpoint,
  sendTestNotification,
  updateNotificationSettings,
} from '../services/serverOsClient';
import { AlertEventKey, NotificationSettingsData } from '../types/serverOs';

interface MobileAlertsCardProps {
  onBanner: (type: 'ok' | 'err', text: string) => void;
}

const EVENT_LABELS: { key: AlertEventKey; title: string; desc: string }[] = [
  {
    key: 'containerStopped',
    title: 'Container Stopped / Crashed',
    desc: 'Trigger when a previously running Docker app stops unexpectedly.',
  },
  {
    key: 'highTemp',
    title: 'High CPU / GPU Temperature',
    desc: 'Alert when host CPU or GPU crosses the threshold below.',
  },
  {
    key: 'lowDisk',
    title: 'Low Disk Space',
    desc: 'Alert when primary storage exceeds the usage percentage.',
  },
  {
    key: 'backupFailed',
    title: 'Backup Failure',
    desc: 'Notify immediately when a scheduled or manual app backup fails.',
  },
  {
    key: 'updateAvailable',
    title: 'AetherOS Update Available',
    desc: 'Send a ping when a newer commit is detected on your update branch.',
  },
];

export function MobileAlertsCard({ onBanner }: MobileAlertsCardProps) {
  const [data, setData] = useState<NotificationSettingsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [epName, setEpName] = useState('');
  const [epUrl, setEpUrl] = useState('');
  const [epFormat, setEpFormat] = useState<'json' | 'ntfy'>('json');
  const [allowPrivateLan, setAllowPrivateLan] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchNotificationSettings();
      setData(res);
    } catch (err) {
      onBanner('err', err instanceof Error ? err.message : 'Failed to load alert settings.');
    } finally {
      setLoading(false);
    }
  }, [onBanner]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handlePatch = async (patch: {
    enabled?: boolean;
    events?: Partial<Record<AlertEventKey, boolean>>;
    thresholds?: Partial<NotificationSettingsData['thresholds']>;
  }) => {
    setSaving(true);
    try {
      const next = await updateNotificationSettings(patch);
      setData(next);
    } catch (err) {
      onBanner('err', err instanceof Error ? err.message : 'Failed to update notification settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddEndpoint = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const next = await addNotificationEndpoint({
        name: epName,
        url: epUrl,
        format: epFormat,
        allowPrivateLan,
      });
      setData(next);
      setEpName('');
      setEpUrl('');
      onBanner('ok', 'Push alert endpoint registered.');
    } catch (err) {
      onBanner('err', err instanceof Error ? err.message : 'Endpoint registration blocked.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveEndpoint = async (id: string) => {
    setSaving(true);
    try {
      const next = await removeNotificationEndpoint(id);
      setData(next);
      onBanner('ok', 'Push alert endpoint removed.');
    } catch (err) {
      onBanner('err', err instanceof Error ? err.message : 'Failed to remove endpoint.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    setTesting(true);
    try {
      const res = await sendTestNotification();
      setData(res.settings);
      onBanner(
        res.failed === 0 ? 'ok' : 'err',
        `Test alert sent (${res.sent} delivered, ${res.failed} failed).`,
      );
    } catch (err) {
      onBanner('err', err instanceof Error ? err.message : 'Failed to send test alert.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 text-[var(--md-primary)]" />
              <h3 className="font-display text-base font-semibold text-[#E4E2E6]">
                Mobile Push &amp; Alert Webhooks
              </h3>
            </div>
            <p className="mt-1 text-xs text-[#9E9FA8]">
              Send real-time notifications to your phone via JSON webhooks or <span className="font-mono text-[#E4E2E6]">ntfy</span> topics. Cloud metadata addresses are always blocked; private LAN targets require explicit opt-in below.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(data?.enabled)}
              disabled={saving || !data}
              onClick={() => void handlePatch({ enabled: !data?.enabled })}
              className={`relative h-8 w-14 shrink-0 cursor-pointer rounded-full border transition ${
                data?.enabled
                  ? 'border-[var(--md-primary)] bg-[var(--md-primary)]'
                  : 'border-[#5C5E67] bg-white/[0.11]'
              }`}
              aria-label="Toggle mobile alerts"
            >
              <span
                className={`block h-6 w-6 rounded-full transition-transform ${
                  data?.enabled
                    ? 'translate-x-7 bg-[var(--md-on-primary)]'
                    : 'translate-x-1 bg-[#9E9FA8]'
                }`}
              />
            </button>
            <button
              type="button"
              disabled={testing || !data?.endpoints.length}
              onClick={() => void handleSendTest()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--md-primary)] px-4 py-2 text-xs font-semibold text-[var(--md-on-primary)] disabled:opacity-45 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              {testing ? 'Sending...' : 'Send Test Alert'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadSettings()}
              aria-label="Refresh alert settings"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.11] text-[#E4E2E6] hover:bg-white/[0.18] cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Register Endpoint Form */}
        <form
          onSubmit={handleAddEndpoint}
          className="mt-4 space-y-3 rounded-2xl border border-white/[0.12] bg-black/25 p-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-3">
              <label htmlFor="alert-ep-name" className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                Label
              </label>
              <input
                id="alert-ep-name"
                type="text"
                maxLength={60}
                value={epName}
                onChange={(e) => setEpName(e.target.value)}
                placeholder="e.g. Phone ntfy"
                className="min-h-[44px] w-full rounded-xl border border-white/[0.14] bg-white/[0.09] px-3 py-2 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-6">
              <label htmlFor="alert-ep-url" className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                Webhook or ntfy Topic URL
              </label>
              <input
                id="alert-ep-url"
                type="url"
                required
                value={epUrl}
                onChange={(e) => setEpUrl(e.target.value)}
                placeholder="https://ntfy.sh/your-private-aether-topic"
                className="min-h-[44px] w-full rounded-xl border border-white/[0.14] bg-white/[0.09] px-3 py-2 font-mono text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="alert-ep-format" className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                Payload Format
              </label>
              <select
                id="alert-ep-format"
                value={epFormat}
                onChange={(e) => setEpFormat(e.target.value === 'ntfy' ? 'ntfy' : 'json')}
                className="min-h-[44px] w-full rounded-xl border border-white/[0.14] bg-white/[0.09] px-3 py-2 text-xs text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
              >
                <option value="json">JSON Webhook</option>
                <option value="ntfy">ntfy Topic</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs text-[#C4C6D0]">
              <input
                type="checkbox"
                checked={allowPrivateLan}
                onChange={(e) => setAllowPrivateLan(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--md-primary)]"
              />
              <span>Allow Private LAN / Local ntfy server (RFC1918 / loopback)</span>
            </label>
            <button
              type="submit"
              disabled={saving || !epUrl.trim()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--md-primary-container)] px-5 py-2 text-xs font-semibold text-[var(--md-on-primary-container)] hover:opacity-90 disabled:opacity-45 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Endpoint
            </button>
          </div>
        </form>

        {/* Registered Endpoints */}
        <div className="mt-4 space-y-2">
          {!data?.endpoints.length ? (
            <p className="rounded-2xl border border-dashed border-white/[0.14] px-4 py-4 text-center text-xs text-[#9E9FA8]">
              No push webhook endpoints configured yet.
            </p>
          ) : (
            data.endpoints.map((ep) => (
              <div
                key={ep.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.12] bg-white/[0.045] px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[#E4E2E6]">{ep.name}</span>
                    <span className="rounded-full bg-white/[0.11] px-2 py-0.5 font-mono text-[10px] uppercase text-[#C4C6D0]">
                      {ep.format}
                    </span>
                    {ep.allowPrivateLan && (
                      <span className="rounded-full bg-[#3E2F26] px-2 py-0.5 text-[10px] text-[#F2C97D]">
                        LAN Allowed
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-[#9E9FA8]">{ep.url}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRemoveEndpoint(ep.id)}
                  aria-label={`Remove endpoint ${ep.name}`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#3A2326] px-3.5 text-xs font-medium text-[#FFDAD6] hover:bg-[#4D2D31] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Alert Event Subscriptions & Thresholds */}
      <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
        <h4 className="font-display text-base font-semibold text-[#E4E2E6]">
          Alert Events &amp; Thresholds
        </h4>
        <div className="mt-4 divide-y divide-white/[0.08]">
          {EVENT_LABELS.map((item) => {
            const active = Boolean(data?.events[item.key]);
            return (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#E4E2E6]">{item.title}</p>
                  <p className="mt-0.5 text-[11px] text-[#9E9FA8]">{item.desc}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={active}
                  disabled={saving || !data}
                  onClick={() => void handlePatch({ events: { [item.key]: !active } })}
                  aria-label={`Toggle ${item.title}`}
                  className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full border transition ${
                    active
                      ? 'border-[var(--md-primary)] bg-[var(--md-primary)]'
                      : 'border-[#5C5E67] bg-white/[0.11]'
                  }`}
                >
                  <span
                    className={`block h-5 w-5 rounded-full transition-transform ${
                      active
                        ? 'translate-x-6 bg-[var(--md-on-primary)]'
                        : 'translate-x-0.5 bg-[#9E9FA8]'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-white/[0.1] pt-4 sm:grid-cols-3">
          <div>
            <label htmlFor="thresh-cpu" className="mb-1 block text-[11px] font-medium text-[#C4C6D0]">
              CPU Temp Alert (°C)
            </label>
            <input
              id="thresh-cpu"
              type="number"
              min={50}
              max={110}
              value={data?.thresholds.cpuTempC ?? 85}
              onChange={(e) =>
                setData((prev) =>
                  prev
                    ? {
                        ...prev,
                        thresholds: { ...prev.thresholds, cpuTempC: Number(e.target.value) },
                      }
                    : prev,
                )
              }
              onBlur={() =>
                data && void handlePatch({ thresholds: { cpuTempC: data.thresholds.cpuTempC } })
              }
              className="min-h-[42px] w-full rounded-xl border border-white/[0.14] bg-white/[0.09] px-3 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="thresh-gpu" className="mb-1 block text-[11px] font-medium text-[#C4C6D0]">
              GPU Temp Alert (°C)
            </label>
            <input
              id="thresh-gpu"
              type="number"
              min={50}
              max={110}
              value={data?.thresholds.gpuTempC ?? 83}
              onChange={(e) =>
                setData((prev) =>
                  prev
                    ? {
                        ...prev,
                        thresholds: { ...prev.thresholds, gpuTempC: Number(e.target.value) },
                      }
                    : prev,
                )
              }
              onBlur={() =>
                data && void handlePatch({ thresholds: { gpuTempC: data.thresholds.gpuTempC } })
              }
              className="min-h-[42px] w-full rounded-xl border border-white/[0.14] bg-white/[0.09] px-3 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="thresh-disk" className="mb-1 block text-[11px] font-medium text-[#C4C6D0]">
              Disk Used Alert (%)
            </label>
            <input
              id="thresh-disk"
              type="number"
              min={50}
              max={99}
              value={data?.thresholds.diskUsedPercent ?? 90}
              onChange={(e) =>
                setData((prev) =>
                  prev
                    ? {
                        ...prev,
                        thresholds: {
                          ...prev.thresholds,
                          diskUsedPercent: Number(e.target.value),
                        },
                      }
                    : prev,
                )
              }
              onBlur={() =>
                data &&
                void handlePatch({
                  thresholds: { diskUsedPercent: data.thresholds.diskUsedPercent },
                })
              }
              className="min-h-[42px] w-full rounded-xl border border-white/[0.14] bg-white/[0.09] px-3 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Recent Alert Delivery History */}
      {data && data.history.length > 0 && (
        <div className="rounded-3xl border border-white/[0.14] bg-white/[0.065] p-5">
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
            Recent Alert Deliveries ({data.history.length})
          </h4>
          <div className="space-y-2">
            {data.history.slice(0, 8).map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-2xl border border-white/[0.1] bg-black/25 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#E4E2E6]">{entry.title}</p>
                  <p className="mt-0.5 text-[11px] text-[#9E9FA8]">{entry.message}</p>
                </div>
                <div className="shrink-0 text-right font-mono text-[10px] text-[#C4C6D0]">
                  <span
                    className={
                      entry.failed > 0 ? 'text-[#FFB4AB]' : 'text-[#A6D5B0]'
                    }
                  >
                    {entry.delivered} ok / {entry.failed} err
                  </span>
                  <div className="mt-0.5 text-[#7E808A]">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
