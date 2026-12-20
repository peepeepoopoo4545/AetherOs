import { CheckCircle2, Loader2, RefreshCw, Sparkles, XCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { IS_MOCK_MODE, pollHealthUntilReady, runSystemUpdate } from '../services/serverOsClient';
import { StreamProgressEvent, SystemVersionInfo } from '../types/serverOs';

interface SystemUpdateModalProps {
  isOpen: boolean;
  versionInfo: SystemVersionInfo | null;
  onClose: () => void;
  onCompleted: () => void;
  onOpenWhatsNew?: () => void;
}

const UPDATE_STAGES = [
  { id: 'pulling', label: 'Pulling latest changes from GitHub...' },
  { id: 'installing', label: 'Installing dependencies...' },
  { id: 'building', label: 'Rebuilding UI...' },
  { id: 'restarting', label: 'Restarting AetherOS...' },
];

export function SystemUpdateModal({
  isOpen,
  versionInfo,
  onClose,
  onCompleted,
  onOpenWhatsNew,
}: SystemUpdateModalProps) {
  const [currentStep, setCurrentStep] = useState<string>('pulling');
  const [events, setEvents] = useState<StreamProgressEvent[]>([]);
  const [failedMessage, setFailedMessage] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const startedRef = useRef(false);
  const versionInfoRef = useRef(versionInfo);
  const onCompletedRef = useRef(onCompleted);
  versionInfoRef.current = versionInfo;
  onCompletedRef.current = onCompleted;

  useEffect(() => {
    if (!isOpen) {
      startedRef.current = false;
      setEvents([]);
      setFailedMessage(null);
      setFinished(false);
      setCurrentStep('pulling');
      return;
    }
    if (startedRef.current) return;
    startedRef.current = true;

    let cancelled = false;
    const execute = async () => {
      try {
        const info = versionInfoRef.current;
        let previousBootId: string | undefined;
        if (!IS_MOCK_MODE) {
          try {
            const h = await fetch('/api/health', { cache: 'no-store' });
            if (h.ok) {
              const hd = (await h.json().catch(() => null)) as { bootId?: string } | null;
              if (hd?.bootId) previousBootId = hd.bootId;
            }
          } catch {
            // Fall back to stream event bootId or offline transition check
          }
        }
        const last = await runSystemUpdate(
          (ev) => {
            if (cancelled) return;
            if (ev.bootId) previousBootId = ev.bootId;
            setCurrentStep(ev.step);
            setEvents((prev) => [...prev, ev]);
            if (ev.error || ev.step === 'error') {
              setFailedMessage(ev.message || 'Update encountered an error.');
            }
          },
          info ? { repo: info.repo, branch: info.branch } : undefined,
        );

        if (cancelled) return;
        if (last?.error || last?.step === 'error') return;

        setCurrentStep('restarting');
        const healthy = await pollHealthUntilReady(60000, last?.bootId || previousBootId);
        if (cancelled) return;
        if (!healthy) {
          setFailedMessage('Server restart timed out while waiting for /api/health.');
          return;
        }
        setFinished(true);
        onCompletedRef.current();
        if (!IS_MOCK_MODE) {
          window.setTimeout(() => window.location.reload(), 900);
        }
      } catch (err) {
        if (!cancelled) {
          setFailedMessage(err instanceof Error ? err.message : 'Update failed.');
        }
      }
    };

    execute();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const activeIdx = Math.max(
    0,
    UPDATE_STAGES.findIndex((s) => s.id === currentStep),
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#05080f]/56 p-4 backdrop-blur-lg"
      role="dialog"
      aria-modal="true"
      aria-label="Updating AetherOS"
    >
      <div className="w-full max-w-lg rounded-3xl liquid-glass-sheet p-6 ">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
            {failedMessage ? (
              <XCircle className="h-6 w-6 text-[#FFB4AB]" />
            ) : finished ? (
              <CheckCircle2 className="h-6 w-6 text-[#A6D5B0]" />
            ) : (
              <RefreshCw className="h-6 w-6 animate-spin" />
            )}
          </div>
          <div>
            <h2 className="font-display text-lg font-semibold text-[#E4E2E6]">
              {failedMessage
                ? 'System Update Failed'
                : finished
                  ? 'AetherOS Updated Successfully'
                  : 'Updating AetherOS from GitHub'}
            </h2>
            <p className="text-xs text-[#9E9FA8]">
              {versionInfo?.repo ? `${versionInfo.repo} (${versionInfo.branch})` : 'Preserving .env, apps, and overrides'}
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-2.5">
          {UPDATE_STAGES.map((stage, idx) => {
            const isDone = finished || (!failedMessage && idx < activeIdx);
            const isActive = !finished && !failedMessage && idx === activeIdx;
            return (
              <div
                key={stage.id}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-xs transition ${
                  isDone
                    ? 'border-[#A6D5B0]/25 bg-[#1B3324]/70 text-[#C2F1CB]'
                    : isActive
                      ? 'border-[var(--md-primary)]/40 bg-white/[0.11] text-[#E4E2E6]'
                      : 'border-white/[0.14] bg-white/[0.055] text-[#7E808A]'
                }`}
              >
                {isDone ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#A6D5B0]" />
                ) : isActive ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--md-primary)]" />
                ) : (
                  <Sparkles className="h-4 w-4 shrink-0 opacity-40" />
                )}
                <span className="font-medium">{stage.label}</span>
              </div>
            );
          })}
        </div>

        {events.length > 0 && (
          <div className="mt-4 max-h-28 overflow-y-auto rounded-2xl border border-white/[0.14] bg-black/30 p-3 font-mono text-[11px] text-[#9E9FA8]">
            {events.map((ev, i) => (
              <div key={i} className={ev.error ? 'text-[#FFB4AB]' : ''}>
                [{ev.step}] {ev.message}
              </div>
            ))}
          </div>
        )}

        {failedMessage && (
          <div className="mt-4 rounded-2xl border border-[#FFB4AB]/30 bg-[#3A2326] px-4 py-3 text-xs text-[#FFDAD6]">
            {failedMessage}
          </div>
        )}

        {(finished || failedMessage) && (
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            {finished && onOpenWhatsNew && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenWhatsNew();
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-primary-container)] px-4 py-2 text-xs font-semibold text-[var(--md-on-primary-container)] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                View What&rsquo;s New
              </button>
            )}
            {finished && !IS_MOCK_MODE && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-full bg-[var(--md-primary)] px-5 py-2 text-xs font-semibold text-[var(--md-on-primary)] cursor-pointer"
              >
                Reload Now
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-white/[0.11] px-5 py-2 text-xs font-medium text-[#E4E2E6] hover:bg-white/[0.19] cursor-pointer"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
