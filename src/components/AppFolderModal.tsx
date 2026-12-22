import React, { useEffect, useRef, useState } from 'react';
import { FolderPlus, Pencil, X } from 'lucide-react';
import { AppFolderColor } from '../types/serverOs';
import {
  FOLDER_COLOR_SWATCHES,
  MAX_FOLDER_NAME_LENGTH,
  sanitizeFolderName,
  VALID_FOLDER_COLORS,
} from '../utils/appFolders';

interface AppFolderModalProps {
  open: boolean;
  mode: 'create' | 'rename';
  initialName?: string;
  initialColor?: AppFolderColor;
  onClose: () => void;
  onSave: (name: string, color: AppFolderColor) => void;
}

export function AppFolderModal({
  open,
  mode,
  initialName = '',
  initialColor = 'lavender',
  onClose,
  onSave,
}: AppFolderModalProps) {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState<AppFolderColor>(initialColor);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setColor(initialColor);
    setError(null);
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => window.clearTimeout(id);
  }, [open, initialName, initialColor]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const cleaned = sanitizeFolderName(name);
      onSave(cleaned, color);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enter a valid folder name.');
    }
  };

  const isCreate = mode === 'create';

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-folder-modal-title"
      onClick={onClose}
    >
      <div
        className="liquid-glass w-full max-w-md border border-white/15 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10 text-[var(--md-primary)]">
              {isCreate ? <FolderPlus size={18} aria-hidden="true" /> : <Pencil size={18} aria-hidden="true" />}
            </div>
            <div>
              <h2
                id="app-folder-modal-title"
                className="font-display text-base font-semibold text-white"
              >
                {isCreate ? 'New Folder' : 'Rename Folder'}
              </h2>
              <p className="text-xs text-[var(--md-on-surface-variant)]">
                {isCreate
                  ? 'Group related apps together and drag containers right in.'
                  : 'Update the folder label or accent dot.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-white/65 transition hover:bg-white/10 hover:text-white cursor-pointer"
            aria-label="Close folder dialog"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="app-folder-name-input"
              className="mb-1.5 flex items-center justify-between text-xs font-medium text-white/85"
            >
              <span>Folder name</span>
              <span className="font-mono text-[11px] tabular-nums text-white/45">
                {name.length}/{MAX_FOLDER_NAME_LENGTH}
              </span>
            </label>
            <input
              ref={inputRef}
              id="app-folder-name-input"
              data-testid="folder-name-input"
              type="text"
              value={name}
              maxLength={MAX_FOLDER_NAME_LENGTH}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g., Media & TV, AI Lab, Downloads"
              className="liquid-glass-input h-10 w-full px-3.5 text-sm text-white placeholder:text-white/40"
            />
            {error && (
              <p className="mt-1.5 text-xs text-[#FFABA2]" role="alert">
                {error}
              </p>
            )}
          </div>

          <div>
            <span className="mb-2 block text-xs font-medium text-white/85">Accent color</span>
            <div className="flex flex-wrap items-center gap-2">
              {VALID_FOLDER_COLORS.map((key) => {
                const swatch = FOLDER_COLOR_SWATCHES[key];
                const selected = color === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setColor(key)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs transition cursor-pointer ${
                      selected
                        ? 'border-white/50 bg-white/15 text-white'
                        : 'border-white/10 bg-white/[0.04] text-white/70 hover:border-white/25 hover:text-white'
                    }`}
                    aria-pressed={selected}
                    aria-label={`${swatch.label} folder color`}
                  >
                    <span className={`h-2.5 w-2.5 rounded-full ${swatch.dot}`} aria-hidden="true" />
                    <span>{swatch.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="liquid-glass-btn h-9 px-4 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="folder-save-btn"
              className="liquid-glass-accent-btn h-9 px-4 text-xs font-semibold cursor-pointer"
            >
              {isCreate ? 'Create Folder' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
