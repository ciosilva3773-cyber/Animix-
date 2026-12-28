import React, { useMemo } from 'react';
import {
  CheckCircle2,
  Clock,
  Film,
  Flame,
  LogIn,
  LogOut,
  Sparkles,
  Star,
  Tv,
} from 'lucide-react';
import type { User } from '../services/firebase';
import {
  LibraryItem,
  MetaPreview,
  NuvioProfile,
  ProfileWatchStats,
} from '../types/nuvio';
import { computeProfileStats, formatWatchDuration } from '../utils/profileStats';
import { AnimixLoader } from './AnimixLoader';
import { ProfileAvatar } from './ProfileAvatar';

interface ProfileStatsPanelProps {
  activeProfile: NuvioProfile;
  cloudUser: User | null;
  authReady: boolean;
  cloudSyncing: boolean;
  lastSyncedAt: number | null;
  library: LibraryItem[];
  watchedIds: string[];
  allKnownMeta: MetaPreview[];
  watchStats: ProfileWatchStats;
  onSignInCloud: () => void;
  onSignOutCloud: () => void;
  onOpenProfileSwitcher: () => void;
  onSelectGenre?: (genre: string) => void;
}

export const ProfileStatsPanel: React.FC<ProfileStatsPanelProps> = ({
  activeProfile,
  cloudUser,
  authReady,
  cloudSyncing,
  lastSyncedAt,
  library,
  watchedIds,
  allKnownMeta,
  watchStats,
  onSignInCloud,
  onSignOutCloud,
  onOpenProfileSwitcher,
  onSelectGenre,
}) => {
  const stats = useMemo(
    () => computeProfileStats({ library, watchedIds, allKnownMeta, watchStats }),
    [library, watchedIds, allKnownMeta, watchStats],
  );

  const durationLabel = useMemo(
    () => formatWatchDuration(stats.totalSeconds),
    [stats.totalSeconds],
  );

  const maxGenreWeight = useMemo(() => {
    if (stats.topGenres.length === 0) return 1;
    return Math.max(1, stats.topGenres[0].watchSeconds);
  }, [stats.topGenres]);

  const topGenre = stats.topGenres[0];

  return (
    <section
      aria-label="Perfil e estatísticas"
      className="rounded-3xl bg-[#171717] border border-white/10 overflow-hidden mb-4"
    >
      {/* 1. Identidade integrada: Conta na nuvem + Perfil ativo */}
      <div className="p-4 sm:p-5 flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={onOpenProfileSwitcher}
              className="relative shrink-0 rounded-full group cursor-pointer focus:outline-none"
              title="Alterar imagem ou trocar de perfil"
              aria-label="Alterar imagem ou trocar de perfil"
            >
              <ProfileAvatar
                profile={activeProfile}
                fallbackImageUrl={cloudUser?.photoURL ?? undefined}
                className="w-13 h-13 rounded-full border border-white/15 shadow-lg transition group-hover:scale-105"
                textClassName="text-[18px] font-bold"
              />
              {cloudUser && !activeProfile.avatarUrl && (
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white ring-2 ring-[#171717] absolute -right-0.5 -bottom-0.5"
                  style={{ backgroundColor: activeProfile.avatarColorHex }}
                  title={`Perfil ativo: ${activeProfile.name}`}
                >
                  {activeProfile.initials.slice(0, 1)}
                </span>
              )}
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-display text-[17px] font-bold text-white truncate">
                  {activeProfile.name}
                </span>
                {cloudUser &&
                  (cloudSyncing ? (
                    <AnimixLoader variant="inline" className="shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#22c55e] shrink-0" />
                  ))}
              </div>
              <div className="text-[12px] text-[#A3A3A8] truncate mt-0.5">
                {cloudUser ? cloudUser.email : activeProfile.tag ?? 'Perfil local'}
              </div>
              <div className="text-[11px] text-[#6E6E73] truncate mt-0.5">
                {cloudUser
                  ? cloudSyncing
                    ? 'Sincronizando na nuvem...'
                    : lastSyncedAt
                      ? `${cloudUser.displayName || 'Conta Google'} · Sincronizado`
                      : cloudUser.displayName || 'Conta Google conectada'
                  : 'Entre com Google para sincronizar na nuvem'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenProfileSwitcher}
              className="h-8 px-3 rounded-full text-[12px] font-medium bg-white/10 text-white hover:bg-white/15 transition cursor-pointer whitespace-nowrap"
            >
              Trocar
            </button>
            {cloudUser && (
              <button
                type="button"
                onClick={onSignOutCloud}
                className="h-8 px-2.5 rounded-full text-[12px] font-medium bg-white/[0.06] text-[#A3A3A8] hover:text-white hover:bg-white/12 transition inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                title="Sair da conta Google"
                aria-label="Sair da conta Google"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            )}
          </div>
        </div>

        {!cloudUser && (
          <button
            type="button"
            disabled={!authReady || cloudSyncing}
            onClick={onSignInCloud}
            className="w-full nv-btn-primary h-10 px-4 rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {cloudSyncing ? (
              <AnimixLoader variant="inline" />
            ) : (
              <LogIn className="w-4 h-4" />
            )}
            Entrar com Google
          </button>
        )}
      </div>

      {/* 2. Estatísticas reais de exibição */}
      <div className="px-4 sm:px-5 py-4 border-t border-white/[0.08] space-y-4">
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#A3A3A8]">
              <Clock className="w-3.5 h-3.5 text-[var(--nuvio-accent)] shrink-0" />
              <span>Tempo real assistido</span>
            </div>
            <div className="mt-1 flex items-baseline gap-2 flex-wrap">
              <span className="font-display text-[30px] sm:text-[34px] font-bold tracking-tight text-white leading-none tabular-nums">
                {durationLabel.primary}
              </span>
              <span className="text-[11.5px] text-[#8E8E93] tabular-nums">
                {durationLabel.detail}
              </span>
            </div>
          </div>

          {topGenre && (
            <button
              type="button"
              onClick={() => onSelectGenre?.(topGenre.genre)}
              className="text-left rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/8 px-3 py-1.5 transition cursor-pointer shrink-0"
            >
              <div className="text-[10px] text-[#A3A3A8] flex items-center gap-1">
                <Flame className="w-3 h-3 text-[var(--nuvio-accent)]" />
                Gênero favorito
              </div>
              <div className="text-[13px] font-semibold text-white mt-0.5 leading-tight">
                {topGenre.genre}{' '}
                <span className="text-[11px] font-normal text-[#8E8E93] tabular-nums">
                  {topGenre.percentage}%
                </span>
              </div>
            </button>
          )}
        </div>

        <div className="grid grid-cols-4 gap-2">
          <div className="rounded-xl bg-black/30 border border-white/[0.06] px-2.5 py-2 text-center">
            <div className="flex items-center justify-center gap-1 text-[10.5px] text-[#8E8E93]">
              <Tv className="w-3 h-3 shrink-0" />
              <span className="truncate">Eps</span>
            </div>
            <div className="mt-0.5 text-[15px] font-semibold text-white tabular-nums leading-tight">
              {stats.episodesWatched.toLocaleString('pt-BR')}
            </div>
          </div>

          <div className="rounded-xl bg-black/30 border border-white/[0.06] px-2.5 py-2 text-center">
            <div className="flex items-center justify-center gap-1 text-[10.5px] text-[#8E8E93]">
              <Film className="w-3 h-3 shrink-0" />
              <span className="truncate">Filmes</span>
            </div>
            <div className="mt-0.5 text-[15px] font-semibold text-white tabular-nums leading-tight">
              {stats.moviesCompleted.toLocaleString('pt-BR')}
            </div>
          </div>

          <div className="rounded-xl bg-black/30 border border-white/[0.06] px-2.5 py-2 text-center">
            <div className="flex items-center justify-center gap-1 text-[10.5px] text-[#8E8E93]">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span className="truncate">Concl.</span>
            </div>
            <div className="mt-0.5 text-[15px] font-semibold text-white tabular-nums leading-tight">
              {stats.completedCount.toLocaleString('pt-BR')}
            </div>
          </div>

          <div className="rounded-xl bg-black/30 border border-white/[0.06] px-2.5 py-2 text-center">
            <div className="flex items-center justify-center gap-1 text-[10.5px] text-[#8E8E93]">
              <Star className="w-3 h-3 shrink-0" />
              <span className="truncate">Média</span>
            </div>
            <div className="mt-0.5 text-[15px] font-semibold text-white tabular-nums leading-tight">
              {stats.averageRating !== null
                ? stats.averageRating.toFixed(1).replace('.', ',')
                : '—'}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Gêneros favoritos (baseados exclusivamente no tempo real reproduzido) */}
      <div className="px-4 sm:px-5 py-4 border-t border-white/[0.08]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-[13px] font-semibold text-white">Gêneros favoritos</h2>
          <span className="text-[10.5px] text-[#6E6E73]">
            {stats.topGenres.length > 0 ? 'Baseado no tempo real assistido' : ''}
          </span>
        </div>

        {stats.topGenres.length === 0 ? (
          <div className="rounded-xl bg-black/25 border border-dashed border-white/10 px-4 py-4 text-center">
            <p className="text-[12px] text-[#A3A3A8]">
              Nenhum minuto assistido contabilizado ainda.
            </p>
            <p className="text-[11px] text-[#6E6E73] mt-1">
              O contador soma apenas o tempo real com o vídeo reproduzindo no player.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {stats.topGenres.map((entry, idx) => {
              const barPct = Math.max(8, Math.round((entry.watchSeconds / maxGenreWeight) * 100));
              const isTop = idx === 0;
              const timeText = formatWatchDuration(entry.watchSeconds).primary;

              return (
                <button
                  key={entry.genre}
                  type="button"
                  onClick={() => onSelectGenre?.(entry.genre)}
                  className="w-full text-left group cursor-pointer"
                  title={`Explorar animes de ${entry.genre}`}
                >
                  <div className="flex items-center justify-between gap-3 text-[12px] mb-1">
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`text-[11px] font-semibold tabular-nums w-4 shrink-0 ${
                          isTop ? 'text-[var(--nuvio-accent)]' : 'text-[#6E6E73]'
                        }`}
                      >
                        {idx + 1}.
                      </span>
                      <span
                        className={`truncate transition-colors group-hover:text-white ${
                          isTop ? 'text-white font-semibold' : 'text-[#D1D1D6]'
                        }`}
                      >
                        {entry.genre}
                      </span>
                    </span>
                    <span className="text-[11px] text-[#8E8E93] tabular-nums shrink-0 whitespace-nowrap">
                      {timeText} · {entry.percentage}%
                    </span>
                  </div>

                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500 ease-out"
                      style={{
                        width: `${barPct}%`,
                        backgroundColor: isTop
                          ? 'var(--nuvio-accent)'
                          : `rgba(255,255,255,${Math.max(0.22, 0.52 - idx * 0.07)})`,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
