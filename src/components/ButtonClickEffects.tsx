import { useEffect } from 'react';

interface ButtonClickEffectsProps {
  enabled: boolean;
}

const INTERACTIVE_SELECTOR =
  'button, [role="button"], [role="switch"], [role="tab"], a[href]';

const SPOTLIGHT_SELECTOR =
  '.liquid-glass-interactive, article.liquid-glass, main section article';

export function ButtonClickEffects({ enabled }: ButtonClickEffectsProps) {
  useEffect(() => {
    if (!enabled || typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }

    const activeContainers = new Set<HTMLElement>();
    const timers = new Set<number>();
    let rafId: number | null = null;
    let pendingPointer: { x: number; y: number; target: Element | null } | null = null;

    const animationsDisabled = () =>
      document.documentElement.dataset.animations === 'off' ||
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      if (animationsDisabled()) return;

      const rawTarget = event.target as Element | null;
      const target = rawTarget?.closest?.(INTERACTIVE_SELECTOR) as HTMLElement | null;
      if (!target) return;
      if (
        (target as HTMLButtonElement).disabled ||
        target.getAttribute('aria-disabled') === 'true'
      ) {
        return;
      }

      const rect = target.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) return;

      const computed = window.getComputedStyle(target);
      const container = document.createElement('span');
      container.className = 'ui-click-effect-host';
      container.setAttribute('aria-hidden', 'true');
      container.style.left = `${rect.left}px`;
      container.style.top = `${rect.top}px`;
      container.style.width = `${rect.width}px`;
      container.style.height = `${rect.height}px`;
      container.style.borderRadius = computed.borderRadius;

      const ripple = document.createElement('span');
      ripple.className = 'ui-click-ripple';
      const diameter = Math.max(rect.width, rect.height) * 2.15;
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      ripple.style.width = `${diameter}px`;
      ripple.style.height = `${diameter}px`;
      ripple.style.left = `${x - diameter / 2}px`;
      ripple.style.top = `${y - diameter / 2}px`;

      container.appendChild(ripple);
      document.body.appendChild(container);
      activeContainers.add(container);

      const ring = document.createElement('span');
      ring.className = 'ui-click-ring';
      ring.setAttribute('aria-hidden', 'true');
      ring.style.left = `${rect.left}px`;
      ring.style.top = `${rect.top}px`;
      ring.style.width = `${rect.width}px`;
      ring.style.height = `${rect.height}px`;
      ring.style.borderRadius = computed.borderRadius;
      document.body.appendChild(ring);
      activeContainers.add(ring);

      const timer = window.setTimeout(() => {
        container.remove();
        ring.remove();
        activeContainers.delete(container);
        activeContainers.delete(ring);
        timers.delete(timer);
      }, 540);
      timers.add(timer);
    };

    const flushSpotlight = () => {
      rafId = null;
      if (!pendingPointer || animationsDisabled()) return;
      const { x, y, target } = pendingPointer;
      pendingPointer = null;
      const card = target?.closest?.(SPOTLIGHT_SELECTOR) as HTMLElement | null;
      if (!card) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--pointer-x', `${x - rect.left}px`);
      card.style.setProperty('--pointer-y', `${y - rect.top}px`);
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      if (animationsDisabled()) return;
      pendingPointer = {
        x: event.clientX,
        y: event.clientY,
        target: event.target as Element | null,
      };
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushSpotlight);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, {
      capture: true,
      passive: true,
    });
    document.addEventListener('pointermove', handlePointerMove, {
      passive: true,
    });

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('pointermove', handlePointerMove);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      timers.forEach((t) => window.clearTimeout(t));
      activeContainers.forEach((el) => el.remove());
    };
  }, [enabled]);

  return null;
}
