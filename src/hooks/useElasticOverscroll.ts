import { useEffect, RefObject } from 'react';

/**
 * Computes a gentle, asymptotically damped rubber-band offset (GPU translate3d only).
 * Always stays strictly bounded by `maxPull` so overscroll never feels exaggerated.
 */
export function computeElasticPull(delta: number, maxPull = 18, resistance = 160): number {
  if (!Number.isFinite(delta) || delta === 0 || maxPull <= 0 || resistance <= 0) {
    return 0;
  }
  const sign = delta < 0 ? -1 : 1;
  const abs = Math.abs(delta);
  const damped = (maxPull * abs) / (abs + resistance);
  return sign * Math.min(maxPull, damped);
}

/**
 * Computes a subtle scale factor for pull-down hero artwork elasticity.
 */
export function computeHeroElasticScale(pullPx: number, maxExtraScale = 0.055): number {
  if (!Number.isFinite(pullPx) || pullPx <= 0 || maxExtraScale <= 0) {
    return 1;
  }
  const ratio = Math.min(1, pullPx / 28);
  return 1 + ratio * maxExtraScale;
}

/**
 * Computes whether a vertical scroll position is at the top or bottom boundary.
 */
export function getVerticalScrollEdges(
  scrollTop: number,
  viewportHeight: number,
  scrollHeight: number,
  epsilon = 2,
): { atTop: boolean; atBottom: boolean } {
  const safeTop = Number.isFinite(scrollTop) ? Math.max(0, scrollTop) : 0;
  const safeViewport = Number.isFinite(viewportHeight) ? Math.max(0, viewportHeight) : 0;
  const safeHeight = Number.isFinite(scrollHeight) ? Math.max(0, scrollHeight) : 0;
  return {
    atTop: safeTop <= epsilon,
    atBottom: safeTop + safeViewport >= safeHeight - epsilon,
  };
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const SPRING_RESET = 'transform 290ms cubic-bezier(0.22, 1.12, 0.36, 1)';

/**
 * Attaches passive, zero-rerender vertical rubber-band elasticity to the main app scroll area.
 * Handles both top and bottom boundaries (including short screens where both apply).
 */
export function useVerticalElasticScroll(
  contentRef: RefObject<HTMLElement | null>,
  options: { disabled?: boolean; maxPull?: number; resistance?: number } = {},
): void {
  const { disabled = false, maxPull = 22, resistance = 160 } = options;

  useEffect(() => {
    const el = contentRef.current;
    if (!el || disabled || typeof window === 'undefined') return;
    if (prefersReducedMotion()) return;

    let startX = 0;
    let startY = 0;
    let pullStartY = 0;
    let lastPull = 0;
    let cachedVh = window.innerHeight;
    let cachedSh = document.documentElement.scrollHeight;
    let lockedAxis: 'none' | 'x' | 'y' = 'none';
    let pullingEdge: 'none' | 'top' | 'bottom' = 'none';
    let ignoredTarget = false;
    let clearTimer: number | null = null;

    const clearInline = () => {
      el.style.transition = '';
      el.style.transform = '';
    };

    const resetTransform = () => {
      if (lastPull === 0) {
        clearInline();
        return;
      }
      lastPull = 0;
      el.style.transition = SPRING_RESET;
      el.style.transform = 'translate3d(0, 0, 0)';
      if (clearTimer !== null) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        clearTimer = null;
        if (lastPull === 0) clearInline();
      }, 320);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      ignoredTarget = Boolean(
        target?.closest('.animix-route-push, [role="dialog"], input, textarea, select, [data-no-elastic="true"]'),
      );
      if (ignoredTarget) return;

      if (clearTimer !== null) {
        window.clearTimeout(clearTimer);
        clearTimer = null;
      }
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      pullStartY = startY;
      cachedVh = window.innerHeight;
      cachedSh = document.documentElement.scrollHeight;
      lockedAxis = 'none';
      pullingEdge = 'none';
      el.style.transition = '';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (ignoredTarget || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (lockedAxis === 'none') {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        lockedAxis = Math.abs(dy) >= Math.abs(dx) * 1.1 ? 'y' : 'x';
      }
      if (lockedAxis !== 'y') return;

      const scrollTop = window.scrollY;
      const atTop = scrollTop <= 2;

      if (pullingEdge === 'none') {
        if (atTop && dy > 0) {
          pullingEdge = 'top';
          pullStartY = t.clientY;
          return;
        }
        if (dy < 0) {
          const { atBottom } = getVerticalScrollEdges(scrollTop, cachedVh, cachedSh);
          if (atBottom) {
            pullingEdge = 'bottom';
            pullStartY = t.clientY;
          }
        }
        return;
      }

      const edgeDelta = t.clientY - pullStartY;
      const validPull =
        pullingEdge === 'top'
          ? atTop && edgeDelta > 0
          : getVerticalScrollEdges(scrollTop, cachedVh, cachedSh).atBottom && edgeDelta < 0;

      if (!validPull) {
        if (lastPull !== 0) {
          lastPull = 0;
          el.style.transform = 'translate3d(0, 0, 0)';
        }
        pullingEdge = 'none';
        return;
      }

      const pull = computeElasticPull(edgeDelta, maxPull, resistance);
      lastPull = pull;
      el.style.transform = `translate3d(0, ${pull.toFixed(2)}px, 0)`;
    };

    const onTouchEnd = () => {
      ignoredTarget = false;
      lockedAxis = 'none';
      pullingEdge = 'none';
      resetTransform();
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      if (clearTimer !== null) window.clearTimeout(clearTimer);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      clearInline();
    };
  }, [contentRef, disabled, maxPull, resistance]);
}

/**
 * Attaches passive, zero-rerender horizontal rubber-band elasticity to a scroll track.
 */
export function useHorizontalElasticScroll(
  trackRef: RefObject<HTMLElement | null>,
  maxPull = 16,
): void {
  useEffect(() => {
    const el = trackRef.current;
    if (!el || typeof window === 'undefined') return;
    if (prefersReducedMotion()) return;

    let startX = 0;
    let startY = 0;
    let lastPull = 0;
    let maxScrollX = 0;
    let lockedAxis: 'none' | 'x' | 'y' = 'none';
    let pullingEdge: 'none' | 'start' | 'end' = 'none';
    let clearTimer: number | null = null;

    const resetTransform = () => {
      if (lastPull === 0) return;
      lastPull = 0;
      el.style.transition = SPRING_RESET;
      el.style.transform = 'translate3d(0, 0, 0)';
      if (clearTimer !== null) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        clearTimer = null;
        if (lastPull === 0) {
          el.style.transition = '';
          el.style.transform = '';
        }
      }, 320);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (clearTimer !== null) {
        window.clearTimeout(clearTimer);
        clearTimer = null;
      }
      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      maxScrollX = Math.max(0, el.scrollWidth - el.clientWidth);
      lockedAxis = 'none';
      pullingEdge = 'none';
      el.style.transition = '';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (lockedAxis === 'none') {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        lockedAxis = Math.abs(dx) >= Math.abs(dy) * 1.1 ? 'x' : 'y';
      }
      if (lockedAxis !== 'x') return;

      const scrollLeft = el.scrollLeft;
      const atStart = scrollLeft <= 1;
      const atEnd = scrollLeft >= maxScrollX - 1;

      if (pullingEdge === 'none') {
        if (atStart && dx > 0) {
          pullingEdge = 'start';
          startX = t.clientX;
          return;
        }
        if (atEnd && dx < 0) {
          pullingEdge = 'end';
          startX = t.clientX;
          return;
        }
        return;
      }

      const edgeDelta = t.clientX - startX;
      const validPull =
        (pullingEdge === 'start' && edgeDelta > 0) || (pullingEdge === 'end' && edgeDelta < 0);

      if (!validPull) {
        if (lastPull !== 0) {
          lastPull = 0;
          el.style.transform = 'translate3d(0, 0, 0)';
        }
        pullingEdge = 'none';
        return;
      }

      const pull = computeElasticPull(edgeDelta, maxPull, 165);
      lastPull = pull;
      el.style.transform = `translate3d(${pull.toFixed(2)}px, 0, 0)`;
    };

    const onTouchEnd = () => {
      lockedAxis = 'none';
      pullingEdge = 'none';
      resetTransform();
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      if (clearTimer !== null) window.clearTimeout(clearTimer);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.style.transition = '';
      el.style.transform = '';
    };
  }, [trackRef, maxPull]);
}

/**
 * Attaches a subtle pull-down hero zoom AND bottom rubber-band bounce to DetailsView.
 * Moves only GPU transforms without creating gaps or bright seams between hero and body.
 */
export function useHeroElasticPull(
  rootRef: RefObject<HTMLElement | null>,
  artworkRef: RefObject<HTMLElement | null>,
  bodyRef?: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    const root = rootRef.current;
    const artwork = artworkRef.current;
    if (!root || !artwork || typeof window === 'undefined') return;
    if (prefersReducedMotion()) return;

    const scroller = root.closest('.animix-route-push') as HTMLElement | null;

    let startX = 0;
    let startY = 0;
    let pullStartY = 0;
    let cachedVh = scroller ? scroller.clientHeight : window.innerHeight;
    let cachedSh = scroller ? scroller.scrollHeight : document.documentElement.scrollHeight;
    let pullingEdge: 'none' | 'top' | 'bottom' = 'none';
    let lastPull = 0;
    let clearTimer: number | null = null;

    const clearInline = () => {
      artwork.style.transition = '';
      artwork.style.transform = '';
      root.style.transition = '';
      root.style.transform = '';
      if (bodyRef?.current) {
        bodyRef.current.style.transition = '';
        bodyRef.current.style.transform = '';
      }
    };

    const reset = () => {
      if (lastPull === 0) {
        clearInline();
        return;
      }
      lastPull = 0;
      artwork.style.transition = SPRING_RESET;
      artwork.style.transform = 'scale(1) translate3d(0, 0, 0)';
      root.style.transition = SPRING_RESET;
      root.style.transform = 'translate3d(0, 0, 0)';
      if (clearTimer !== null) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        clearTimer = null;
        if (lastPull === 0) clearInline();
      }, 320);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (clearTimer !== null) {
        window.clearTimeout(clearTimer);
        clearTimer = null;
      }
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      pullStartY = startY;
      cachedVh = scroller ? scroller.clientHeight : window.innerHeight;
      cachedSh = scroller ? scroller.scrollHeight : document.documentElement.scrollHeight;
      pullingEdge = 'none';
      artwork.style.transition = '';
      root.style.transition = '';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      const scrollTop = scroller ? scroller.scrollTop : window.scrollY;
      const { atTop, atBottom } = getVerticalScrollEdges(scrollTop, cachedVh, cachedSh);

      if (pullingEdge === 'none') {
        if (Math.abs(dy) < 6 || Math.abs(dy) <= Math.abs(dx) * 1.1) return;
        if (atTop && dy > 0) {
          pullingEdge = 'top';
          pullStartY = t.clientY;
          return;
        }
        if (atBottom && dy < 0) {
          pullingEdge = 'bottom';
          pullStartY = t.clientY;
          return;
        }
        return;
      }

      const delta = t.clientY - pullStartY;
      if (pullingEdge === 'top') {
        if (!atTop || delta <= 0) {
          if (lastPull !== 0) {
            lastPull = 0;
            artwork.style.transform = 'scale(1) translate3d(0, 0, 0)';
            root.style.transform = 'translate3d(0, 0, 0)';
          }
          if (delta <= 0) pullingEdge = 'none';
          return;
        }
        // Only zoom artwork in place + gently nudge whole container downward so ZERO seam can open
        const pull = computeElasticPull(delta, 20, 175);
        const scale = computeHeroElasticScale(pull, 0.055);
        lastPull = pull;
        artwork.style.transform = `scale(${scale.toFixed(4)}) translate3d(0, 0, 0)`;
        root.style.transform = `translate3d(0, ${(pull * 0.45).toFixed(2)}px, 0)`;
        return;
      }

      if (pullingEdge === 'bottom') {
        if (!atBottom || delta >= 0) {
          if (lastPull !== 0) {
            lastPull = 0;
            root.style.transform = 'translate3d(0, 0, 0)';
          }
          if (delta >= 0) pullingEdge = 'none';
          return;
        }
        const pull = computeElasticPull(delta, 20, 175);
        lastPull = pull;
        root.style.transform = `translate3d(0, ${pull.toFixed(2)}px, 0)`;
      }
    };

    const onTouchEnd = () => {
      pullingEdge = 'none';
      reset();
    };

    const target: EventTarget = scroller ?? root;
    target.addEventListener('touchstart', onTouchStart as EventListener, { passive: true });
    target.addEventListener('touchmove', onTouchMove as EventListener, { passive: true });
    target.addEventListener('touchend', onTouchEnd as EventListener, { passive: true });
    target.addEventListener('touchcancel', onTouchEnd as EventListener, { passive: true });

    return () => {
      if (clearTimer !== null) window.clearTimeout(clearTimer);
      target.removeEventListener('touchstart', onTouchStart as EventListener);
      target.removeEventListener('touchmove', onTouchMove as EventListener);
      target.removeEventListener('touchend', onTouchEnd as EventListener);
      target.removeEventListener('touchcancel', onTouchEnd as EventListener);
      clearInline();
    };
  }, [rootRef, artworkRef, bodyRef]);
}
