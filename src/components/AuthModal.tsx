import { FormEvent, useState } from 'react';
import { KeyRound, ShieldCheck, X } from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  requiresSetup: boolean;
  blocking: boolean;
  isMockMode: boolean;
  onClose: () => void;
  onLogin: (password: string) => Promise<void>;
  onSetup: (password: string) => Promise<void>;
}

export function AuthModal({
  isOpen,
  requiresSetup,
  blocking,
  isMockMode,
  onClose,
  onLogin,
  onSetup,
}: AuthModalProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (requiresSetup) {
      if (password.length < 8) {
        setError('Admin password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password.trim()) {
      setError('Please enter your admin password.');
      return;
    }

    setSubmitting(true);
    try {
      if (requiresSetup) {
        await onSetup(password);
      } else {
        await onLogin(password);
      }
      setPassword('');
      setConfirmPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-md rounded-3xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: 'var(--md-primary-container)',
                color: 'var(--md-on-primary-container)',
              }}
            >
              {requiresSetup ? <ShieldCheck size={18} /> : <KeyRound size={18} />}
            </div>
            <div>
              <h2
                id="auth-modal-title"
                className="font-display text-base font-semibold text-[var(--md-on-surface)]"
              >
                {requiresSetup ? 'Claim Admin Access' : 'AetherOS Administrator Sign-In'}
              </h2>
              <p className="text-xs text-[var(--md-on-surface-variant)]">
                {isMockMode
                  ? 'Preview Mode active (Live mode enforces ADMIN_PASSWORD)'
                  : requiresSetup
                    ? 'Set the initial admin password for this node'
                    : 'Protected by ADMIN_PASSWORD Bearer authentication'}
              </p>
            </div>
          </div>

          {!blocking && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close authentication modal"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-[#282A30] hover:text-[var(--md-on-surface)]"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {isMockMode ? (
          <div className="mt-5 space-y-4">
            <p className="text-xs leading-relaxed text-[var(--md-on-surface-variant)]">
              This workspace is running in Preview Mode (<span className="font-mono text-[var(--md-on-surface)]">VITE_MOCK_MODE=true</span>) with simulated host telemetry, container orchestration, and file storage. When deployed on Ubuntu Server via <span className="font-mono text-[var(--md-on-surface)]">install.sh</span>, all <span className="font-mono text-[var(--md-on-surface)]">/api/*</span> endpoints require your generated <span className="font-mono text-[var(--md-on-surface)]">ADMIN_PASSWORD</span>.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                style={{
                  backgroundColor: 'var(--md-primary)',
                  color: 'var(--md-on-primary)',
                }}
                className="h-9 rounded-full px-5 text-xs font-semibold hover:opacity-90"
              >
                Continue Preview
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="admin-pass-input"
                className="block text-xs font-medium text-[var(--md-on-surface-variant)]"
              >
                {requiresSetup ? 'New Admin Password' : 'Admin Password'}
              </label>
              <input
                id="admin-pass-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                placeholder="Enter admin password"
                className="mt-1.5 h-10 w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318] px-3.5 text-sm text-[var(--md-on-surface)] placeholder:text-[#8E9099] focus:border-[var(--md-primary)] focus:outline-none"
              />
            </div>

            {requiresSetup && (
              <div>
                <label
                  htmlFor="admin-pass-confirm"
                  className="block text-xs font-medium text-[var(--md-on-surface-variant)]"
                >
                  Confirm Password
                </label>
                <input
                  id="admin-pass-confirm"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="mt-1.5 h-10 w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318] px-3.5 text-sm text-[var(--md-on-surface)] placeholder:text-[#8E9099] focus:border-[var(--md-primary)] focus:outline-none"
                />
              </div>
            )}

            {error && <p className="text-xs text-[#FFB4AB]">{error}</p>}

            <div className="flex items-center justify-end gap-2.5">
              {!blocking && (
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 rounded-full bg-[#282A30] px-4 text-xs font-medium text-[var(--md-on-surface)] hover:bg-[#33353C]"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                style={{
                  backgroundColor: 'var(--md-primary)',
                  color: 'var(--md-on-primary)',
                }}
                className="h-9 rounded-full px-5 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? 'Verifying...' : requiresSetup ? 'Claim & Sign In' : 'Sign In'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
