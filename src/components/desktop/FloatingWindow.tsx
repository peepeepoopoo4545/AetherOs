import { ExternalLink, Maximize2, Minimize2, Minus, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import {
  clampWindowRect,
  computeSnappedRect,
  detectSnapEdge,
  SnapEdge,
  WindowRect,
} from '../../utils/desktopState';

export interface FloatingWindowProps {
  id: string;
  title: string;
  icon: React.ReactNode;
  rect: WindowRect;
  zIndex: number;
  isFocused: boolean;
  isMaximized: boolean;
  snapEdge: SnapEdge;
  externalUrl?: string | null;
  onFocus: (id: string) => void;
  onClose: (id: string) => void;
  onMinimize: (id: string) => void;
  onToggleMaximize: (id: string) => void;
  onUpdateRect: (id: string, next: WindowRect, snappedEdge?: SnapEdge) => void;
  onSnapPreview: (edge: SnapEdge) => void;
  children: React.ReactNode;
}

const TOP_BAR_H = 52;
const DOCK_H = 78;

export function FloatingWindow({
  id,
  title,
  icon,
  rect,
  zIndex,
  isFocused,
  isMaximized,
  snapEdge,
  externalUrl,
  onFocus,
  onClose,
  onMinimize,
  onToggleMaximize,
  onUpdateRect,
  onSnapPreview,
  children,
}: FloatingWindowProps) {
  const dragRef = useRef<{
    kind: 'move' | 'resize-r' | 'resize-b' | 'resize-br';
    startX: number;
    startY: number;
    origin: WindowRect;
  } | null>(null);
  const [isInteracting, setIsInteracting] = useState(false);

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      const state = dragRef.current;
      if (!state) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;

      if (state.kind === 'move') {
        const edge = detectSnapEdge(e.clientX, vw);
        onSnapPreview(edge);
        const next = clampWindowRect(
          {
            ...state.origin,
            x: state.origin.x + dx,
            y: state.origin.y + dy,
          },
          vw,
          vh,
          TOP_BAR_H,
          DOCK_H,
        );
        onUpdateRect(id, next, null);
        return;
      }

      let nextW = state.origin.width;
      let nextH = state.origin.height;
      if (state.kind === 'resize-r' || state.kind === 'resize-br') {
        nextW = state.origin.width + dx;
      }
      if (state.kind === 'resize-b' || state.kind === 'resize-br') {
        nextH = state.origin.height + dy;
      }
      const next = clampWindowRect(
        {
          ...state.origin,
          width: nextW,
          height: nextH,
        },
        vw,
        vh,
        TOP_BAR_H,
        DOCK_H,
      );
      onUpdateRect(id, next, null);
    };

    const handleUp = (e: PointerEvent) => {
      const state = dragRef.current;
      if (!state) return;
      dragRef.current = null;
      setIsInteracting(false);
      if (state.kind === 'move') {
        const edge = detectSnapEdge(e.clientX, window.innerWidth);
        onSnapPreview(null);
        if (edge) {
          const snapped = computeSnappedRect(
            edge,
            window.innerWidth,
            window.innerHeight,
            TOP_BAR_H,
            DOCK_H,
          );
          onUpdateRect(id, snapped, edge);
        }
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [id, onSnapPreview, onUpdateRect]);

  const startMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, a')) return;
    onFocus(id);
    if (isMaximized) return;
    dragRef.current = {
      kind: 'move',
      startX: e.clientX,
      startY: e.clientY,
      origin: rect,
    };
    setIsInteracting(true);
  };

  const startResize =
    (kind: 'resize-r' | 'resize-b' | 'resize-br') =>
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || isMaximized) return;
      e.stopPropagation();
      onFocus(id);
      dragRef.current = {
        kind,
        startX: e.clientX,
        startY: e.clientY,
        origin: rect,
      };
      setIsInteracting(true);
    };

  const windowStyle: React.CSSProperties = isMaximized
    ? {
        left: 8,
        top: TOP_BAR_H + 6,
        width: 'calc(100vw - 16px)',
        height: `calc(100vh - ${TOP_BAR_H + DOCK_H + 10}px)`,
        zIndex,
      }
    : {
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
        zIndex,
      };

  return (
    <section
      role="region"
      aria-label={title}
      data-testid={`desktop-window-${id}`}
      data-snap-edge={snapEdge || ''}
      style={windowStyle}
      onMouseDown={() => onFocus(id)}
      className={`fixed flex flex-col overflow-hidden rounded-2xl border backdrop-blur-2xl transition-[box-shadow,border-color] duration-150 ${
        isFocused
          ? 'border-white/[0.28] bg-[#0e1422]/88 shadow-[0_28px_80px_-20px_rgba(0,0,0,0.85)]'
          : 'border-white/[0.14] bg-[#0d121f]/74 shadow-[0_18px_50px_-20px_rgba(0,0,0,0.72)]'
      }`}
    >
      {/* Window Title Bar */}
      <div
        onPointerDown={startMove}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('button, a')) return;
          onToggleMaximize(id);
        }}
        className={`flex h-10 shrink-0 select-none items-center justify-between gap-2 border-b px-3 ${
          isMaximized ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
        } ${
          isFocused
            ? 'border-white/[0.14] bg-white/[0.06]'
            : 'border-white/[0.08] bg-white/[0.025]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-[var(--md-primary)]">
            {icon}
          </span>
          <span className="truncate text-xs font-semibold text-white/95">{title}</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {externalUrl && /^https?:\/\//i.test(externalUrl) && (
            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open in New Tab"
              className="mr-1 inline-flex h-6 items-center gap-1 rounded-md border border-white/[0.12] bg-white/[0.06] px-2 text-[11px] font-medium text-white/80 transition hover:bg-white/[0.14] hover:text-white"
            >
              <ExternalLink size={11} aria-hidden="true" />
              <span className="hidden sm:inline">Open in New Tab</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => onMinimize(id)}
            aria-label={`Minimize ${title}`}
            className="flex h-6 w-6 items-center justify-center rounded-md text-white/70 transition hover:bg-white/[0.14] hover:text-white cursor-pointer"
          >
            <Minus size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onToggleMaximize(id)}
            aria-label={isMaximized ? `Restore ${title}` : `Maximize ${title}`}
            className="flex h-6 w-6 items-center justify-center rounded-md text-white/70 transition hover:bg-white/[0.14] hover:text-white cursor-pointer"
          >
            {isMaximized ? (
              <Minimize2 size={12} aria-hidden="true" />
            ) : (
              <Maximize2 size={12} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onClose(id)}
            aria-label={`Close ${title}`}
            className="flex h-6 w-6 items-center justify-center rounded-md text-white/70 transition hover:bg-[#ff5f57]/85 hover:text-white cursor-pointer"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Window Content */}
      <div
        className={`relative min-h-0 flex-1 overflow-auto ${
          isInteracting ? 'pointer-events-none select-none' : ''
        }`}
      >
        {children}
      </div>

      {/* Resize Handles */}
      {!isMaximized && (
        <>
          <div
            aria-hidden="true"
            onPointerDown={startResize('resize-r')}
            className="absolute bottom-3 right-0 top-10 w-1.5 cursor-ew-resize"
          />
          <div
            aria-hidden="true"
            onPointerDown={startResize('resize-b')}
            className="absolute bottom-0 left-3 right-3 h-1.5 cursor-ns-resize"
          />
          <div
            aria-hidden="true"
            onPointerDown={startResize('resize-br')}
            className="absolute bottom-0 right-0 h-3.5 w-3.5 cursor-nwse-resize"
          />
        </>
      )}
    </section>
  );
}
