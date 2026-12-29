import React from 'react';
import { Bookmark, Compass, Home, Search } from 'lucide-react';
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
}

const NAV_ITEMS: Array<{ id: AppScreenTab; label: string }> = [
  { id: 'home', label: 'Início' },
  { id: 'search', label: 'Buscar' },
  { id: 'discover', label: 'Descobrir' },
  { id: 'library', label: 'Minha lista' },
];

export const FloatingNav: React.FC<FloatingNavProps> = ({
  selectedTab,
  onSelectTab,
  navBarStyle,
  glowEnabled,
  activeProfile,
  showBrandLogo = selectedTab === 'home',
}) => {
  const isCompact = navBarStyle === 'compact';
  const isClassic = navBarStyle === 'classic';
  const isSettingsActive = selectedTab === 'settings';

  const renderIcon = (id: AppScreenTab, active: boolean) => {
    const className = 'w-[19px] h-[19px]';
    switch (id) {
      case 'home':
        return <Home className={className} strokeWidth={active ? 2.2 : 1.75} fill={active ? 'currentColor' : 'none'} />;
      case 'search':
        return <Search className={className} strokeWidth={active ? 2.3 : 1.75} />;
      case 'discover':
        return <Compass className={className} strokeWidth={active ? 2.2 : 1.75} />;
      case 'library':
        return <Bookmark className={className} strokeWidth={active ? 2.2 : 1.75} fill={active ? 'currentColor' : 'none'} />;
      default:
        return null;
    }
  };

  return (
    <>
      {/* Top Bar minimalista com logo Crimson e acesso único a Perfil e Configurações */}
      <header className="fixed top-0 inset-x-0 z-40 pointer-events-none pt-[var(--safe-top)] bg-gradient-to-b from-[#090909]/88 via-[#090909]/40 to-transparent">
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

          {/* Navegação desktop em vidro */}
          {!isClassic && (
            <nav
              aria-label="Navegação principal"
              className="hidden md:flex pointer-events-auto nuvio-glass rounded-full p-1.5 items-center gap-1"
              style={glowEnabled ? { boxShadow: '0 14px 36px rgba(0,0,0,0.52), 0 0 28px var(--nuvio-accent-glow)' } : undefined}
            >
              {NAV_ITEMS.map((item) => {
                const active = selectedTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    className={`relative flex items-center gap-2 rounded-full transition-all duration-200 cursor-pointer ${
                      isCompact ? 'px-3.5 py-2' : 'px-4 py-2'
                    } ${active ? 'text-white' : 'text-[#A3A3A8] hover:text-white hover:bg-white/5'}`}
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--nuvio-accent-soft)',
                            boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.1)',
                          }
                        : undefined
                    }
                  >
                    <span style={active && item.id !== 'settings' ? { color: 'var(--nuvio-accent)' } : undefined}>
                      {renderIcon(item.id, active)}
                    </span>
                    {!isCompact && (
                      <span className="text-[13px] font-medium whitespace-nowrap">{item.label}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Acesso único a Perfil e Configurações */}
          <div className="pointer-events-auto flex items-center">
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
                  {renderIcon(item.id, active)}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Dock flutuante em vidro no mobile (4 abas) */}
      <nav
        aria-label="Navegação mobile"
        className="md:hidden fixed bottom-[calc(0.75rem+var(--safe-bottom))] inset-x-0 z-40 px-3 flex justify-center pointer-events-none"
      >
        <div
          className={`pointer-events-auto nuvio-glass rounded-full flex items-center justify-between gap-0.5 transition-all duration-300 ${
            isCompact ? 'px-2 py-1.5 w-full max-w-[292px]' : 'px-2 py-1.5 w-full max-w-[368px]'
          }`}
          style={glowEnabled ? { boxShadow: '0 14px 36px rgba(0,0,0,0.6), 0 0 24px var(--nuvio-accent-glow)' } : undefined}
        >
          {NAV_ITEMS.map((item) => {
            const active = selectedTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 rounded-full transition-all duration-200 cursor-pointer ${
                  isCompact ? 'py-2.5' : 'py-2'
                } ${active ? 'text-white' : 'text-[#A3A3A8] hover:text-white'}`}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--nuvio-accent-soft)',
                        boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.08)',
                      }
                    : undefined
                }
              >
                <span style={active && item.id !== 'settings' ? { color: 'var(--nuvio-accent)' } : undefined}>
                  {renderIcon(item.id, active)}
                </span>
                {!isCompact && (
                  <span className="text-[10px] font-medium tracking-tight leading-none whitespace-nowrap">
                    {item.label}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
