import { FormEvent, useEffect, useState } from 'react';
import { AlertTriangle, Eraser, Loader2, X } from 'lucide-react';
import {
  BlockDevice,
  FormatDriveFilesystem,
  FormatDriveResponse,
} from '../types/serverOs';
import { formatAndMountDrive } from '../services/serverOsClient';

interface DriveFormatModalProps {
  device: BlockDevice | null;
  defaultLabel?: string;
  onClose: () => void;
  onSuccess: (res: FormatDriveResponse) => void;
}

const FILESYSTEM_OPTIONS: Array<{
  value: FormatDriveFilesystem;
  label: string;
  hint: string;
  maxLabel: number;
}> = [
  { value: 'ext4', label: 'ext4', hint: 'Linux / Docker', maxLabel: 16 },
  { value: 'xfs', label: 'xfs', hint: 'Large media', maxLabel: 12 },
  { value: 'btrfs', label: 'btrfs', hint: 'Snapshots', maxLabel: 15 },
  { value: 'exfat', label: 'exFAT', hint: 'Cross-platform', maxLabel: 15 },
  { value: 'ntfs', label: 'NTFS', hint: 'Windows', maxLabel: 15 },
];

const WHOLE_DISK_RE = /^\/dev\/(?:sd[a-z]+|nvme[0-9]+n[0-9]+|vd[a-z]+|hd[a-z]+|mmcblk[0-9]+)$/;

function deriveParentDisk(devicePath: string): string {
  if (WHOLE_DISK_RE.test(devicePath)) return devicePath;
  return devicePath.replace(/p?\d+$/, '');
}

function sanitizeLabelPreview(raw: string, maxLen: number): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return cleaned || 'data';
}

function buildMountPreview(label: string): string {
  const clean = label
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `/mnt/${clean || 'storage'}`;
}

export function DriveFormatModal({
  device,
  defaultLabel = '',
  onClose,
  onSuccess,
}: DriveFormatModalProps) {
  const [filesystem, setFilesystem] = useState<FormatDriveFilesystem>('ext4');
  const [label, setLabel] = useState('');
  const [repartitionDisk, setRepartitionDisk] = useState(true);
  const [confirmText, setConfirmText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!device) return;
    const isWhole = WHOLE_DISK_RE.test(device.path);
    setFilesystem('ext4');
    setLabel(sanitizeLabelPreview(defaultLabel || device.label || device.name || 'data', 16));
    setRepartitionDisk(isWhole ? true : false);
    setConfirmText('');
    setSubmitting(false);
    setErrorMsg(null);
  }, [device, defaultLabel]);

  useEffect(() => {
    if (!device) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [device, submitting, onClose]);

  if (!device) return null;

  const isWhole = WHOLE_DISK_RE.test(device.path);
  const parentDisk = deriveParentDisk(device.path);
  const effectiveTarget = repartitionDisk || isWhole ? parentDisk : device.path;
  const fsMeta = FILESYSTEM_OPTIONS.find((f) => f.value === filesystem) ?? FILESYSTEM_OPTIONS[0];
  const cleanLabel = sanitizeLabelPreview(label, fsMeta.maxLabel);
  const mountPreview = buildMountPreview(cleanLabel);
  const isConfirmed = confirmText.trim() === effectiveTarget;

  const targetPartitionPreview =
    repartitionDisk || isWhole
      ? /^\/dev\/(?:nvme|mmcblk)/.test(parentDisk)
        ? `${parentDisk}p1`
        : `${parentDisk}1`
      : device.path;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isConfirmed || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await formatAndMountDrive({
        device: device.path,
        filesystem,
        label: cleanLabel,
        repartitionDisk: repartitionDisk || isWhole,
        confirmDevice: confirmText.trim(),
      });
      onSuccess(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to wipe and format drive.');
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-format-title"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#05080f]/68 p-4 backdrop-blur-md"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="liquid-glass-sheet w-full max-w-lg overflow-hidden rounded-3xl border border-[#FFB4AB]/30 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.12] bg-[#3A2326]/55 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFB4AB]/15 text-[#FFB4AB]">
              <AlertTriangle size={19} aria-hidden="true" />
            </div>
            <div>
              <h2
                id="drive-format-title"
                className="font-display text-base font-semibold text-white"
              >
                Wipe, Repartition &amp; Mount
              </h2>
              <p className="text-xs text-[#FFDAD6]/85">
                All existing data on <span className="font-mono font-semibold">{effectiveTarget}</span> will be permanently erased.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close wipe and format dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/65 hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-[#FFB4AB]/35 bg-[#3A2326] px-3.5 py-2.5 text-xs text-[#FFDAD6]"
            >
              {errorMsg}
            </div>
          )}

          {/* Target summary */}
          <div className="rounded-2xl border border-white/[0.12] bg-white/[0.04] px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono font-semibold text-white">{device.path}</span>
              <span className="text-[var(--md-on-surface-variant)]">
                {device.model || 'Block Storage Device'}
              </span>
            </div>
          </div>

          {/* Repartition option */}
          <label
            className={`flex items-start gap-2.5 rounded-2xl border border-white/[0.12] bg-white/[0.04] p-3 text-xs ${
              isWhole ? 'opacity-80' : 'cursor-pointer hover:bg-white/[0.07]'
            }`}
          >
            <input
              type="checkbox"
              data-testid="format-repartition-checkbox"
              checked={repartitionDisk || isWhole}
              disabled={isWhole || submitting}
              onChange={(e) => {
                setRepartitionDisk(e.target.checked);
                setConfirmText('');
              }}
              className="mt-0.5 h-4 w-4 shrink-0 appearance-auto rounded accent-[#FFB4AB]"
            />
            <span className="min-w-0">
              <span className="block font-semibold text-white">
                Repartition entire disk with fresh GPT table ({parentDisk})
              </span>
              <span className="mt-0.5 block text-[11px] text-[var(--md-on-surface-variant)]">
                {isWhole
                  ? 'Required for whole disks — creates a single primary partition using 100% of capacity.'
                  : repartitionDisk
                    ? `Erases all partitions on ${parentDisk} and creates a fresh ${targetPartitionPreview}.`
                    : `Only wipes and reformats partition ${device.path} without touching other partitions on ${parentDisk}.`}
              </span>
            </span>
          </label>

          {/* Filesystem & Label */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="format-filesystem-select"
                className="mb-1.5 block text-xs font-medium text-white/85"
              >
                Filesystem
              </label>
              <select
                id="format-filesystem-select"
                data-testid="format-filesystem-select"
                value={filesystem}
                disabled={submitting}
                onChange={(e) => setFilesystem(e.target.value as FormatDriveFilesystem)}
                className="h-10 w-full rounded-2xl border border-white/[0.16] bg-[#141722] px-3 text-xs text-white focus:border-[var(--md-primary)] focus:outline-none"
              >
                {FILESYSTEM_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.hint})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="format-label-input"
                className="mb-1.5 flex items-center justify-between text-xs font-medium text-white/85"
              >
                <span>Volume label</span>
                <span className="font-mono text-[10px] text-white/45">
                  max {fsMeta.maxLabel}
                </span>
              </label>
              <input
                id="format-label-input"
                data-testid="format-label-input"
                type="text"
                value={label}
                maxLength={fsMeta.maxLabel}
                disabled={submitting}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="media-pool"
                className="h-10 w-full rounded-2xl border border-white/[0.16] bg-black/35 px-3 font-mono text-xs text-white placeholder:text-white/40 focus:border-[var(--md-primary)] focus:outline-none"
              />
            </div>
          </div>

          {/* Planned steps */}
          <div className="rounded-2xl border border-white/[0.1] bg-black/30 px-3.5 py-2.5 text-[11px] text-[var(--md-on-surface-variant)]">
            <span className="block font-semibold text-white/85">Planned actions:</span>
            <ol className="mt-1 list-decimal space-y-0.5 pl-4 font-mono">
              {device.mountpoint && <li>Unmount {device.mountpoint}</li>}
              <li>Wipe signatures on {effectiveTarget}</li>
              {(repartitionDisk || isWhole) && <li>Create fresh GPT partition ({targetPartitionPreview})</li>}
              <li>
                Format {targetPartitionPreview} as {filesystem} (label &ldquo;{cleanLabel}&rdquo;)
              </li>
              <li>Mount at {mountPreview}</li>
            </ol>
          </div>

          {/* Typed confirmation */}
          <div>
            <label
              htmlFor="format-confirm-input"
              className="mb-1.5 block text-xs font-medium text-white/85"
            >
              Type <span className="font-mono font-semibold text-[#FFDAD6]">{effectiveTarget}</span> to confirm
            </label>
            <input
              id="format-confirm-input"
              data-testid="format-confirm-input"
              type="text"
              value={confirmText}
              disabled={submitting}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={effectiveTarget}
              autoComplete="off"
              className="h-10 w-full rounded-2xl border border-[#FFB4AB]/35 bg-black/35 px-3 font-mono text-xs text-white placeholder:text-white/30 focus:border-[#FFB4AB] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="liquid-glass-btn h-9 px-4 text-xs font-medium disabled:opacity-40 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="format-confirm-submit-btn"
              disabled={!isConfirmed || submitting}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#C94A4A] px-4 text-xs font-semibold text-white transition hover:bg-[#D85A5A] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                  <span>Wiping &amp; Mounting...</span>
                </>
              ) : (
                <>
                  <Eraser size={13} aria-hidden="true" />
                  <span>Wipe, Format &amp; Mount</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
