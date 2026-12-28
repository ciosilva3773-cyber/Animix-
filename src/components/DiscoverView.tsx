import React, { useMemo, useState } from 'react';
import { GENRE_CARDS } from '../data/seedCatalog';
import { MetaPreview } from '../types/nuvio';
import {
  AGE_RATING_INFO,
  AGE_RATING_ORDER,
  AgeRatingCode,
  resolveAnimeAgeRating,
} from '../utils/ageRating';
import { AgeRatingBadge } from './AgeRatingBadge';
import { MediaImage } from './MediaImage';

interface DiscoverViewProps {
  allKnownMeta: MetaPreview[];
  showRatingsOnPosters: boolean;
  onOpenMeta: (meta: MetaPreview) => void;
  onSelectGenre: (genre: string) => void;
}

type DiscoverFilter = 'Temporada' | 'Em alta' | 'Animes' | 'Filmes';

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  allKnownMeta,
  showRatingsOnPosters,
  onOpenMeta,
  onSelectGenre,
}) => {
  const [filter, setFilter] = useState<DiscoverFilter>('Temporada');
  const [ageFilter, setAgeFilter] = useState<'all' | AgeRatingCode>('all');

  const currentYear = String(new Date().getFullYear());
  const items = useMemo(() => {
    return allKnownMeta.filter((item) => {
      if (filter === 'Filmes' && item.type !== 'movie') return false;
      if (filter === 'Animes' && item.type !== 'series') return false;
      if (filter === 'Temporada' && !(item.status === 'Simulcast' || item.year === currentYear)) {
        return false;
      }
      if (ageFilter !== 'all' && resolveAnimeAgeRating(item) !== ageFilter) {
        return false;
      }
      return true;
    });
  }, [allKnownMeta, filter, ageFilter, currentYear]);

  return (
    <div className="min-h-screen pt-[calc(4.75rem+var(--safe-top))] pb-[calc(7.5rem+var(--safe-bottom))] md:pb-16 px-4 sm:px-6 lg:px-10 max-w-[1440px] mx-auto animate-nuvio-fade">
      <div className="mb-5">
        <h1 className="font-display text-[26px] sm:text-[34px] font-bold tracking-tight text-white">
          Descobrir
        </h1>
        <p className="text-[13px] text-[#A3A3A8] mt-1">
          Temporadas, estúdios, gêneros e faixa etária
        </p>
      </div>

      {/* Filtros principais */}
      <div className="flex gap-2 overflow-x-auto nuvio-scrollbar-hide mb-3 pb-1">
        {(['Temporada', 'Em alta', 'Animes', 'Filmes'] as DiscoverFilter[]).map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className="px-4 py-1.5 rounded-full text-[12.5px] font-medium cursor-pointer whitespace-nowrap transition"
              style={
                active
                  ? { backgroundColor: '#F5F5F7', color: '#090909' }
                  : {
                      backgroundColor: '#171717',
                      color: '#A3A3A8',
                      border: '1px solid rgba(255,255,255,0.08)',
                    }
              }
            >
              {f}
            </button>
          );
        })}
      </div>

      {/* Filtro por faixa etária */}
      <div className="flex items-center gap-2 overflow-x-auto nuvio-scrollbar-hide mb-6 pb-1">
        <span className="text-[11.5px] font-medium text-[#6E6E73] whitespace-nowrap mr-0.5">
          Faixa etária:
        </span>
        <button
          type="button"
          onClick={() => setAgeFilter('all')}
          className="px-3 py-1 rounded-lg text-[12px] font-medium cursor-pointer whitespace-nowrap transition"
          style={
            ageFilter === 'all'
              ? { backgroundColor: 'var(--nuvio-accent)', color: '#FFFFFF' }
              : {
                  backgroundColor: '#171717',
                  color: '#A3A3A8',
                  border: '1px solid rgba(255,255,255,0.08)',
                }
          }
        >
          Todas
        </button>
        {AGE_RATING_ORDER.map((code) => {
          const active = ageFilter === code;
          const info = AGE_RATING_INFO[code];
          return (
            <button
              key={code}
              type="button"
              onClick={() => setAgeFilter(active ? 'all' : code)}
              title={info.description}
              className={`px-2.5 py-1 rounded-lg text-[12px] font-medium cursor-pointer whitespace-nowrap transition inline-flex items-center gap-1.5 ${
                active
                  ? 'bg-white/15 text-white border border-white/35'
                  : 'bg-[#171717] text-[#A3A3A8] border border-white/8 hover:border-white/20 hover:text-white'
              }`}
            >
              <AgeRatingBadge rating={code} size="xs" />
              <span>{info.titleLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Grade de Gêneros */}
      <section className="mb-8">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {GENRE_CARDS.map((genre) => (
            <button
              key={genre.name}
              type="button"
              onClick={() => onSelectGenre(genre.name)}
              className="h-[88px] rounded-2xl p-4 text-left border border-white/10 hover:border-white/25 transition hover:scale-[1.01] cursor-pointer flex flex-col justify-between"
              style={{ background: genre.grad }}
            >
              <div className="text-[14px] font-semibold text-white leading-tight">
                {genre.name}
              </div>
              <div className="text-[11px] text-white/60">{genre.count}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Grade de pôsteres */}
      <section>
        {items.length === 0 ? (
          <div className="rounded-2xl bg-[#171717] border border-white/10 p-8 text-center">
            <p className="text-[14px] text-white font-medium">
              Nenhum anime encontrado para essa faixa etária neste filtro
            </p>
            <button
              type="button"
              onClick={() => setAgeFilter('all')}
              className="mt-3 text-[12.5px] font-medium cursor-pointer"
              style={{ color: 'var(--nuvio-accent)' }}
            >
              Mostrar todas as faixas etárias
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 items-start gap-3 sm:gap-4">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenMeta(item)}
                className="w-full min-w-0 flex flex-col items-stretch cursor-pointer group text-left"
              >
                <div className="relative w-full aspect-[2/3] rounded-xl overflow-hidden border border-white/10 animix-shimmer nuvio-grain transition duration-300 group-hover:border-white/25">
                  <MediaImage
                    src={item.poster || item.background}
                    alt={item.name}
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    fallbackLabel={item.name}
                  />
                  <div className="absolute top-2 left-2">
                    <AgeRatingBadge rating={resolveAnimeAgeRating(item)} size="xs" />
                  </div>
                  {showRatingsOnPosters && item.imdbRating && (
                    <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-black/65 backdrop-blur text-[10px] font-semibold text-white">
                      ★ {item.imdbRating.toFixed(1)}
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                  <div className="absolute bottom-2 left-2.5 right-2.5">
                    <div className="text-[11.5px] font-semibold text-white leading-tight line-clamp-2">
                      {item.name}
                    </div>
                  </div>
                </div>
                <div className="w-full text-[10.5px] text-[#A3A3A8] mt-1.5 truncate">
                  {item.type === 'series' ? 'Anime' : 'Filme'} · {item.year}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
