import { CheckCircle2, Download, Share } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  className?: string;
}

export function PWAInstallButton({ className = '' }: PWAInstallButtonProps) {
  const { canInstall, isInstalled, isIosSafari, promptInstall } = usePWAInstall();
  const [showIosTip, setShowIosTip] = useState(false);

  if (isInstalled) {
    return (
      <span
        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#A6D5B0]/30 bg-[#1B3324]/70 px-3.5 py-2 text-xs font-medium text-[#C2F1CB] ${className}`}
      >
        <CheckCircle2 className="h-3.5 w-3.5" />
        Installed as App
      </span>
    );
  }

  if (canInstall) {
    return (
      <button
        type="button"
        onClick={() => {
          void promptInstall();
        }}
        className={`inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--md-primary-container)] px-4 py-2 text-xs font-semibold text-[var(--md-on-primary-container)] transition hover:opacity-90 cursor-pointer ${className}`}
      >
        <Download className="h-3.5 w-3.5" />
        Install AetherOS App
      </button>
    );
  }

  if (isIosSafari) {
    return (
      <div className={className}>
        <button
          type="button"
          onClick={() => setShowIosTip((prev) => !prev)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white/[0.11] px-4 py-2 text-xs font-medium text-[#E4E2E6] hover:bg-white/[0.18] cursor-pointer"
        >
          <Share className="h-3.5 w-3.5" />
          Add to Home Screen
        </button>
        {showIosTip && (
          <p className="mt-2 rounded-xl border border-white/[0.12] bg-black/30 px-3 py-2 text-[11px] leading-relaxed text-[#C4C6D0]">
            Tap Safari’s Share button and select <span className="font-semibold text-[#E4E2E6]">Add to Home Screen</span> to launch AetherOS fullscreen.
          </p>
        )}
      </div>
    );
  }

  return null;
}
