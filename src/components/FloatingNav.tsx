import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bell, Bookmark, Compass, Home, Search } from 'lucide-react';
import { AppScreenTab, NavBarStyle, NuvioProfile, ThemeId } from '../types/nuvio';
import { ProfileAvatar } from './ProfileAvatar';

interface FloatingNavProps {
  selectedTab: AppScreenTab;
  onSelectTab: (tab: AppScreenTab) => void;
  navBarStyle: NavBarStyle;
  glowEnabled: boolean;
  themeId: ThemeId;
  activeProfile: NuvioProfile;
  showBrandLogo?: boolean;
  revealAnimating?: boolean;
  unreadNotificationsCount?: number;
  onOpenNotifications?: () => void;
}

const NAV_ITEMS: Array<{ id: AppScreenTab; label: string }> = [
  { id: 'home', label: 'Início' },
  { id: 'search', label: 'Buscar' },
  { id: 'discover', label: 'Descobrir' },
  { id: 'library', label: 'Minha lista' },
];

interface ItemMetric {
  left: number;
  width: number;
  center: number;
}

function renderNavIcon(id: AppScreenTab, active: boolean) {
  const className = 'w-[19px] h-[19px] transition-transform duration-150';
  switch (id) {
    case 'home':
      return (
        <Home
          className={className}
          strokeWidth={active ? 2.2 : 1.75}
          fill={active ? 'currentColor' : 'none'}
        />
      );
    case 'search':
      return <Search className={className} strokeWidth={active ? 2.3 : 1.75} />;
    case 'discover':
      return <Compass className={className} strokeWidth={active ? 2.2 : 1.75} />;
    case 'library':
      return (
        <Bookmark
          className={className}
          strokeWidth={active ? 2.2 : 1.75}
          fill={active ? 'currentColor' : 'none'}
        />
      );
    default:
      return null;
  }
}

interface SlidingNavTrackProps {
  selectedTab: AppScreenTab;
  onSelectTab: (tab: AppScreenTab) => void;
  isCompact: boolean;
  variant: 'mobile' | 'desktop';
  className?: string;
  style?: React.CSSProperties;
}

const SlidingNavTrack: React.FC<SlidingNavTrackProps> = ({
  selectedTab,
  onSelectTab,
  isCompact,
  variant,
  className = '',
  style,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const metricsRef = useRef<ItemMetric[]>([]);
  const mountedRef = useRef(false);
  const previewTabRef = useRef<AppScreenTab | null>(null);
  const selectedTabRef = useRef(selectedTab);
  selectedTabRef.current = selectedTab;
  const onSelectTabRef = useRef(onSelectTab);
  onSelectTabRef.current = onSelectTab;

  const dragRef = useRef<{
    active: boolean;
    dragging: boolean;
    pointerId: number;
    startX: number;
    grabOffsetInPill: number;
    activeWidth: number;
    lastNearestId: AppScreenTab | null;
  }>({
    active: false,
    dragging: false,
    pointerId: -1,
    startX: 0,
    grabOffsetInPill: 0,
    activeWidth: 0,
    lastNearestId: null,
  });

  const [previewTab, setPreviewTab] = useState<AppScreenTab | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const measureItems = useCallback(() => {
    const metrics: ItemMetric[] = [];
    for (let i = 0; i < NAV_ITEMS.length; i++) {
      const el = itemRefs.current[i];
      if (!el) continue;
      const left = el.offsetLeft;
      const width = el.offsetWidth;
      metrics.push({ left, width, center: left + width / 2 });
    }
    metricsRef.current = metrics;
    return metrics;
  }, []);

  const positionPillAtTab = useCallback(
    (tabId: AppScreenTab, instant: boolean) => {
      const pill = pillRef.current;
      if (!pill) return;
      const metrics = metricsRef.current.length === NAV_ITEMS.length ? metricsRef.current : measureItems();
      const idx = NAV_ITEMS.findIndex((item) => item.id === tabId);
      if (idx < 0 || !metrics[idx]) {
        pill.style.opacity = '0';
        const prevWidth = parseFloat(pill.style.width || '64') || 64;
        const prevLeft = parseFloat(pill.dataset.x || '6') || 6;
        pill.style.transform = `translate3d(${prevLeft}px, 0, 0) scale(0.88)`;
        pill.style.width = `${prevWidth}px`;
        return;
      }

      const { left, width } = metrics[idx];
      if (instant) {
        const prevTransition = pill.style.transition;
        pill.style.transition = 'none';
        pill.style.width = `${width}px`;
        pill.style.opacity = '1';
        pill.style.transform = `translate3d(${left}px, 0, 0) scale(1)`;
        pill.dataset.x = String(left);
        // força flush para que os próximos slides animem a partir daqui
        void pill.offsetWidth;
        pill.style.transition = prevTransition;
      } else {
        pill.style.width = `${width}px`;
        pill.style.opacity = '1';
        pill.style.transform = `translate3d(${left}px, 0, 0) scale(1)`;
        pill.dataset.x = String(left);
      }
    },
    [measureItems],
  );

  const findNearestTab = useCallback((centerX: number): { id: AppScreenTab; index: number; width: number } => {
    const metrics = metricsRef.current;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < metrics.length; i++) {
      const dist = Math.abs(metrics[i].center - centerX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return {
      id: NAV_ITEMS[bestIdx]?.id ?? 'home',
      index: bestIdx,
      width: metrics[bestIdx]?.width ?? 72,
    };
  }, []);

  const interpolatePillWidth = useCallback((centerX: number): number => {
    const metrics = metricsRef.current;
    if (metrics.length === 0) return 72;
    if (centerX <= metrics[0].center) return metrics[0].width;
    const last = metrics[metrics.length - 1];
    if (centerX >= last.center) return last.width;
    for (let i = 0; i < metrics.length - 1; i++) {
      const a = metrics[i];
      const b = metrics[i + 1];
      if (centerX >= a.center && centerX <= b.center) {
        const span = Math.max(1, b.center - a.center);
        const t = (centerX - a.center) / span;
        return a.width + (b.width - a.width) * t;
      }
    }
    return metrics[0].width;
  }, []);

  useLayoutEffect(() => {
    measureItems();
    positionPillAtTab(selectedTab, !mountedRef.current);
    mountedRef.current = true;
  }, [selectedTab, isCompact, measureItems, positionPillAtTab]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const handleResize = () => {
      if (dragRef.current.dragging) return;
      measureItems();
      positionPillAtTab(selectedTabRef.current, true);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(track);
    return () => ro.disconnect();
  }, [measureItems, positionPillAtTab]);

  const setHoveredTab = useCallback((id: AppScreenTab | null) => {
    if (previewTabRef.current === id) return;
    previewTabRef.current = id;
    setPreviewTab(id);
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const track = trackRef.current;
      const pill = pillRef.current;
      if (!track || !pill) return;

      const metrics = measureItems();
      if (metrics.length === 0) return;

      const rect = track.getBoundingClientRect();
      const pointerX = e.clientX - rect.left;
      const activeIdx = NAV_ITEMS.findIndex((item) => item.id === selectedTabRef.current);
      const nearest = findNearestTab(pointerX);
      const startMetric = activeIdx >= 0 ? metrics[activeIdx] : metrics[nearest.index];

      // Se o toque começou sobre a pílula ativa, mantém o ponto exato de pega; caso contrário prepara para centralizar no dedo
      const insideActive =
        activeIdx >= 0 &&
        pointerX >= startMetric.left &&
        pointerX <= startMetric.left + startMetric.width;

      dragRef.current = {
        active: true,
        dragging: false,
        pointerId: e.pointerId,
        startX: e.clientX,
        grabOffsetInPill: insideActive ? pointerX - startMetric.left : nearest.width / 2,
        activeWidth: insideActive ? startMetric.width : nearest.width,
        lastNearestId: nearest.id,
      };

      try {
        track.setPointerCapture(e.pointerId);
      } catch {
        // fallback silencioso caso o WebView não suporte capture
      }
    },
    [measureItems, findNearestTab],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag.active || drag.pointerId !== e.pointerId) return;
      const track = trackRef.current;
      const pill = pillRef.current;
      if (!track || !pill) return;

      const dx = e.clientX - drag.startX;
      if (!drag.dragging) {
        if (Math.abs(dx) < 5) return;
        drag.dragging = true;
        pill.dataset.dragging = 'true';
        setIsDragging(true);
      }

      const metrics = metricsRef.current;
      if (metrics.length === 0) return;

      const rect = track.getBoundingClientRect();
      const pointerX = e.clientX - rect.left;
      const minLeft = metrics[0].left;
      const last = metrics[metrics.length - 1];
      const pillWidth = interpolatePillWidth(pointerX);
      const maxLeft = last.left + last.width - pillWidth;

      let targetLeft = pointerX - drag.grabOffsetInPill * (pillWidth / Math.max(1, drag.activeWidth));
      // Leve resistência elástica ao passar das bordas da barra
      if (targetLeft < minLeft) {
        targetLeft = minLeft + (targetLeft - minLeft) * 0.22;
      } else if (targetLeft > maxLeft) {
        targetLeft = maxLeft + (targetLeft - maxLeft) * 0.22;
      }

      const pillCenter = targetLeft + pillWidth / 2;
      const nearest = findNearestTab(pillCenter);

      pill.style.opacity = '1';
      pill.style.width = `${pillWidth}px`;
      pill.style.transform = `translate3d(${targetLeft}px, 0, 0) scale(1.06, 1.13)`;
      pill.dataset.x = String(targetLeft);

      if (nearest.id !== drag.lastNearestId) {
        drag.lastNearestId = nearest.id;
        setHoveredTab(nearest.id);
        try {
          navigator.vibrate?.(6);
        } catch {
          // sem suporte a vibração
        }
      } else if (previewTabRef.current !== nearest.id) {
        setHoveredTab(nearest.id);
      }
    },
    [findNearestTab, interpolatePillWidth, setHoveredTab],
  );

  const finishPointer = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const drag = dragRef.current;
      if (!drag.active || drag.pointerId !== e.pointerId) return;

      const track = trackRef.current;
      if (track) {
        try {
          if (track.hasPointerCapture(e.pointerId)) {
            track.releasePointerCapture(e.pointerId);
          }
        } catch {
          // noop
        }
      }

      const wasDragging = drag.dragging;
      const pickedId = drag.lastNearestId;
      drag.active = false;
      drag.dragging = false;
      drag.pointerId = -1;

      const pill = pillRef.current;
      if (pill) {
        pill.dataset.dragging = 'false';
        void pill.offsetWidth;
      }

      setIsDragging(false);
      setHoveredTab(null);

      if (cancelled) {
        positionPillAtTab(selectedTabRef.current, false);
        return;
      }

      let targetId: AppScreenTab | null = pickedId;
      if (!wasDragging && track) {
        const rect = track.getBoundingClientRect();
        const pointerX = e.clientX - rect.left;
        targetId = findNearestTab(pointerX).id;
      }

      if (targetId) {
        positionPillAtTab(targetId, false);
        if (targetId !== selectedTabRef.current) {
          onSelectTabRef.current(targetId);
        }
      } else {
        positionPillAtTab(selectedTabRef.current, false);
      }
    },
    [findNearestTab, positionPillAtTab, setHoveredTab],
  );

  const visualActiveTab = previewTab ?? selectedTab;
  const isMobile = variant === 'mobile';

  return (
    <div
      ref={trackRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointer(e, false)}
      onPointerCancel={(e) => finishPointer(e, true)}
      className={`relative select-none touch-none ${className}`}
      style={style}
    >
      {/* Pílula flutuante única que desliza no toque ou acompanha o dedo ao arrastar */}
      <div
        ref={pillRef}
        data-dragging={isDragging ? 'true' : 'false'}
        aria-hidden="true"
        className="animix-nav-pill"
        style={{ opacity: selectedTab === 'settings' ? 0 : 1 }}
      />

      {NAV_ITEMS.map((item, idx) => {
        const active = visualActiveTab === item.id;
        return (
          <button
            key={item.id}
            ref={(el) => {
              itemRefs.current[idx] = el;
            }}
            type="button"
            onClick={(e) => {
              // Cliques via mouse/toque já foram tratados em pointerup; mantém acessibilidade por teclado
              if (e.detail === 0) {
                onSelectTab(item.id);
              }
            }}
            aria-current={selectedTab === item.id ? 'page' : undefined}
            className={`relative z-10 flex items-center justify-center rounded-full animix-nav-tap cursor-pointer focus:outline-none ${
              isMobile
                ? `flex-1 flex-col gap-0.5 ${isCompact ? 'py-2.5' : 'py-2'}`
                : `gap-2 ${isCompact ? 'px-3.5 py-2' : 'px-4 py-2'}`
            } ${active ? 'text-white' : 'text-[#A3A3A8] hover:text-white'}`}
          >
            <span
              className="transition-transform duration-150"
              style={{
                color: active && item.id !== 'settings' ? 'var(--nuvio-accent)' : undefined,
                transform: active && isDragging ? 'scale(1.08)' : undefined,
              }}
            >
              {renderNavIcon(item.id, active)}
            </span>
            {!isCompact && (
              <span
                className={
                  isMobile
                    ? 'text-[10px] font-medium tracking-tight leading-none whitespace-nowrap'
                    : 'text-[13px] font-medium whitespace-nowrap'
                }
              >
                {item.label}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export const FloatingNav: React.FC<FloatingNavProps> = React.memo(
  ({
    selectedTab,
    onSelectTab,
    navBarStyle,
    glowEnabled,
    activeProfile,
    showBrandLogo = selectedTab === 'home',
    revealAnimating = false,
    unreadNotificationsCount = 0,
    onOpenNotifications,
  }) => {
    const isCompact = navBarStyle === 'compact';
    const isClassic = navBarStyle === 'classic';
    const isSettingsActive = selectedTab === 'settings';

    return (
      <>
        {/* Top Bar minimalista com logo Crimson e acesso único a Perfil e Configurações */}
        <header
          className={`fixed top-0 inset-x-0 z-40 pointer-events-none pt-[var(--safe-top)] bg-gradient-to-b from-[#090909]/88 via-[#090909]/40 to-transparent ${
            revealAnimating ? 'animix-nav-top-reveal' : ''
          }`}
        >
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10 h-14 sm:h-16 flex items-center justify-between gap-4">
            {showBrandLogo ? (
              <button
                type="button"
                onClick={() => onSelectTab('home')}
                className="pointer-events-auto flex items-center group focus:outline-none cursor-pointer"
                aria-label="Animix Início"
              >
                <img
                  src="/assets/brand/animix-logo.png"
                  alt="Animix"
                  className="h-8 sm:h-9 w-auto object-contain drop-shadow-[0_2px_12px_rgba(0,0,0,0.75)] transition-transform duration-200 group-hover:scale-[1.03]"
                />
              </button>
            ) : (
              <div className="w-9 shrink-0" aria-hidden="true" />
            )}

            {/* Navegação desktop em vidro com pílula arrastável */}
            {!isClassic && (
              <nav aria-label="Navegação principal" className="hidden md:flex pointer-events-auto">
                <SlidingNavTrack
                  selectedTab={selectedTab}
                  onSelectTab={onSelectTab}
                  isCompact={isCompact}
                  variant="desktop"
                  className="nuvio-glass rounded-full p-1.5 flex items-center gap-1"
                  style={
                    glowEnabled
                      ? { boxShadow: '0 14px 36px rgba(0,0,0,0.52), 0 0 28px var(--nuvio-accent-glow)' }
                      : undefined
                  }
                />
              </nav>
            )}

            {/* Acesso a Notificações (Minha lista e Configurações), Perfil e Configurações */}
            <div className="pointer-events-auto flex items-center gap-2.5">
              {onOpenNotifications && (selectedTab === 'library' || selectedTab === 'settings') && (
                <button
                  type="button"
                  onClick={onOpenNotifications}
                  className="relative w-9 h-9 rounded-full bg-[#171717]/88 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-white/12 transition cursor-pointer shadow-lg"
                  title="Notificações"
                  aria-label={
                    unreadNotificationsCount > 0
                      ? `Notificações (${unreadNotificationsCount} não lidas)`
                      : 'Notificações'
                  }
                >
                  <Bell className="w-[17px] h-[17px]" strokeWidth={2} />
                  {unreadNotificationsCount > 0 && (
                    <span
                      className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center tabular-nums ring-2 ring-[#090909]"
                      style={{ backgroundColor: 'var(--nuvio-accent)' }}
                    >
                      {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => onSelectTab('settings')}
                className={`w-9 h-9 rounded-full overflow-hidden flex items-center justify-center transition cursor-pointer shadow-lg hover:scale-105 ${
                  isSettingsActive
                    ? 'ring-2 ring-[var(--nuvio-accent)] ring-offset-2 ring-offset-[#090909]'
                    : 'ring-1 ring-white/25'
                }`}
                title={`Perfil e configurações (${activeProfile.name})`}
                aria-label={`Perfil e configurações (${activeProfile.name})`}
              >
                <ProfileAvatar
                  profile={activeProfile}
                  className="w-full h-full rounded-full"
                  textClassName="text-xs font-bold"
                />
              </button>
            </div>
          </div>
        </header>

        {/* Barra clássica desktop */}
        {isClassic && (
          <nav
            aria-label="Navegação clássica"
            className="hidden md:flex fixed top-0 inset-x-0 z-30 pt-[var(--safe-top)] h-[calc(4rem+var(--safe-top))] bg-[#090909]/92 backdrop-blur-xl border-b border-white/10 items-center justify-center gap-2"
          >
            {NAV_ITEMS.map((item) => {
              const active = selectedTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-medium transition cursor-pointer ${
                    active ? 'text-white bg-[var(--nuvio-accent-soft)]' : 'text-[#A3A3A8] hover:text-white'
                  }`}
                >
                  <span style={active && item.id !== 'settings' ? { color: 'var(--nuvio-accent)' } : undefined}>
                    {renderNavIcon(item.id, active)}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Dock flutuante no mobile com pílula deslizante e arrastável */}
        <nav
          aria-label="Navegação mobile"
          className={`md:hidden fixed bottom-[calc(0.75rem+var(--safe-bottom))] inset-x-0 z-40 px-3 flex justify-center pointer-events-none ${
            revealAnimating ? 'animix-nav-bottom-reveal' : ''
          }`}
        >
          <SlidingNavTrack
            selectedTab={selectedTab}
            onSelectTab={onSelectTab}
            isCompact={isCompact}
            variant="mobile"
            className={`pointer-events-auto nuvio-glass rounded-full flex items-center justify-between gap-0.5 ${
              isCompact ? 'px-2 py-1.5 w-full max-w-[292px]' : 'px-2 py-1.5 w-full max-w-[368px]'
            }`}
            style={
              glowEnabled
                ? { boxShadow: '0 14px 36px rgba(0,0,0,0.6), 0 0 24px var(--nuvio-accent-glow)' }
                : undefined
            }
          />
        </nav>
      </>
    );
  },
);
