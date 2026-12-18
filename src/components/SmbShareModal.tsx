import { Check, Copy, FolderLock, Network, Trash2, X } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { deleteSmbShare, fetchSmbShares, saveSmbShare } from '../services/serverOsClient';
import { SmbShareListResponse } from '../types/serverOs';

interface SmbShareModalProps {
  isOpen: boolean;
  folderPath: string | null;
  onClose: () => void;
}

function defaultShareNameFromPath(folderPath: string): string {
  const leaf = folderPath.split('/').filter(Boolean).pop() || 'shared';
  return leaf.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 28) || 'shared';
}

export function SmbShareModal({ isOpen, folderPath, onClose }: SmbShareModalProps) {
  const [shareState, setShareState] = useState<SmbShareListResponse | null>(null);
  const [shareName, setShareName] = useState('');
  const [comment, setComment] = useState('');
  const [readOnly, setReadOnly] = useState(false);
  const [guestOk, setGuestOk] = useState(false);
  const [smbPassword, setSmbPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [removingName, setRemovingName] = useState<string | null>(null);
  const [uncResult, setUncResult] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setUncResult(null);
    setSmbPassword('');
    if (folderPath) {
      const defName = defaultShareNameFromPath(folderPath);
      setShareName(defName);
      setComment(`AetherOS share (${defName})`);
    }
    fetchSmbShares()
      .then((res) => setShareState(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load SMB shares.'));
  }, [isOpen, folderPath]);

  if (!isOpen || !folderPath) return null;

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await saveSmbShare({
        shareName,
        folderPath,
        readOnly,
        guestOk,
        comment,
        smbPassword: smbPassword.trim() || undefined,
      });
      setShareState(res.state);
      setUncResult(res.uncPath);
      setSmbPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to configure SMB share.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteShare = async (name: string) => {
    setRemovingName(name);
    setError(null);
    try {
      const updated = await deleteSmbShare(name);
      setShareState(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove SMB share.');
    } finally {
      setRemovingName(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Network Share (SMB)"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[var(--md-outline-variant)] bg-[#1E1F25] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--md-outline-variant)] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
              <Network className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-[#E4E2E6]">
                Network Share (SMB / Samba)
              </h2>
              <p className="font-mono text-xs text-[#9E9FA8]">{folderPath}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SMB modal"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#282A30] text-[#C4C6D0] hover:bg-[#33353C]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {error && (
            <div className="rounded-2xl border border-[#FFB4AB]/30 bg-[#3A2326] px-4 py-3 text-xs text-[#FFDAD6]">
              {error}
            </div>
          )}

          {uncResult && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#A6D5B0]/30 bg-[#1B3324] px-4 py-3 text-xs text-[#C2F1CB]">
              <div>
                <p className="font-medium">SMB Share Active — Mount from Windows, macOS, or Linux:</p>
                <p className="mt-1 font-mono text-sm font-semibold text-white">{uncResult}</p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(uncResult, 'new')}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#2D5D3B] px-3.5 py-1.5 text-xs font-medium text-[#C2F1CB]"
              >
                {copiedKey === 'new' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'new' ? 'Copied' : 'Copy Path'}
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-[var(--md-outline-variant)] bg-[#1A1B20] p-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">Share Name</label>
                <input
                  type="text"
                  required
                  value={shareName}
                  onChange={(e) => setShareName(e.target.value)}
                  placeholder="media-pool"
                  className="w-full rounded-xl border border-[var(--md-outline-variant)] bg-[#282A30] px-3.5 py-2.5 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">
                  Samba Password (user: <span className="font-mono text-[#E4E2E6]">aether</span>)
                </label>
                <input
                  type="password"
                  value={smbPassword}
                  onChange={(e) => setSmbPassword(e.target.value)}
                  placeholder="Optional (min 4 chars to set/update)"
                  className="w-full rounded-xl border border-[var(--md-outline-variant)] bg-[#282A30] px-3.5 py-2.5 text-sm text-[#E4E2E6] placeholder:text-[#7E808A] focus:border-[var(--md-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#C4C6D0]">Description</label>
              <input
                type="text"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="w-full rounded-xl border border-[var(--md-outline-variant)] bg-[#282A30] px-3.5 py-2 text-sm text-[#E4E2E6] focus:border-[var(--md-primary)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-5 pt-1">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#E4E2E6]">
                <input
                  type="checkbox"
                  checked={readOnly}
                  onChange={(e) => setReadOnly(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--md-primary)]"
                />
                Read-only share
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#E4E2E6]">
                <input
                  type="checkbox"
                  checked={guestOk}
                  onChange={(e) => setGuestOk(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--md-primary)]"
                />
                Allow guest access (no credentials)
              </label>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--md-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--md-on-primary)] transition hover:opacity-90 disabled:opacity-50"
              >
                <FolderLock className="h-3.5 w-3.5" />
                {saving ? 'Applying Samba Config...' : 'Create / Update SMB Share'}
              </button>
            </div>
          </form>

          {/* Existing Shares List */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
                Active AetherOS SMB Shares ({shareState?.shares.length ?? 0})
              </h3>
              {shareState && (
                <span className="text-[11px] text-[#9E9FA8]">
                  smbd: {shareState.running ? 'Running' : shareState.installed ? 'Stopped' : 'Installs on first share'}
                </span>
              )}
            </div>

            {!shareState || shareState.shares.length === 0 ? (
              <div className="rounded-2xl border border-[var(--md-outline-variant)] bg-[#1A1B20] p-4 text-center text-xs text-[#9E9FA8]">
                No managed SMB shares configured yet.
              </div>
            ) : (
              <div className="space-y-2">
                {shareState.shares.map((s) => {
                  const unc = `\\\\${shareState.serverIp}\\${s.name}`;
                  return (
                    <div
                      key={s.name}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--md-outline-variant)] bg-[#1A1B20] px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#E4E2E6]">{unc}</span>
                          <span className="rounded-full bg-[#282A30] px-2 py-0.5 text-[10px] text-[#C4C6D0]">
                            {s.readOnly ? 'Read-Only' : 'Read/Write'}
                          </span>
                          {s.guestOk && (
                            <span className="rounded-full bg-[#282A30] px-2 py-0.5 text-[10px] text-[#C4C6D0]">
                              Guest OK
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-[#9E9FA8]">{s.path}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopy(unc, s.name)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#282A30] px-3 py-1.5 text-[11px] text-[#E4E2E6] hover:bg-[#33353C]"
                        >
                          {copiedKey === s.name ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                          {copiedKey === s.name ? 'Copied' : 'Copy'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteShare(s.name)}
                          disabled={removingName === s.name}
                          aria-label={`Delete share ${s.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#3A2326] text-[#FFB4AB] hover:bg-[#4D2D31]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
