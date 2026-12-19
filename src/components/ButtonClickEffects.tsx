import { useEffect } from 'react';

interface ButtonClickEffectsProps {
  enabled: boolean;
}

const INTERACTIVE_SELECTOR =
  'button, [role="button"], [role="switch"], [role="tab"], a[href]';

export function ButtonClickEffects({ enabled }: ButtonClickEffectsProps) {
  useEffect(() => {
    if (!enabled || typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }

    const activeContainers = new Set<HTMLElement>();
    const timers = new Set<number>();

    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      if (document.documentElement.dataset.animations === 'off') return;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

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

      const timer = window.setTimeout(() => {
        container.remove();
        activeContainers.delete(container);
        timers.delete(timer);
      }, 540);
      timers.add(timer);
    };

    document.addEventListener('pointerdown', handlePointerDown, {
      capture: true,
      passive: true,
    });

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      timers.forEach((t) => window.clearTimeout(t));
      activeContainers.forEach((el) => el.remove());
    };
  }, [enabled]);

  return null;
}
