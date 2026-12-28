import React, { useMemo, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { MetaPreview, PersonProfile } from '../types/nuvio';
import { resolveAnimeAgeRating } from '../utils/ageRating';
import { AgeRatingBadge } from './AgeRatingBadge';
import { MediaImage } from './MediaImage';

interface PersonViewProps {
  person: PersonProfile;
  allKnownMeta: MetaPreview[];
  onClose: () => void;
  onOpenMeta: (meta: MetaPreview) => void;
}

type PersonFilter = 'Todos' | 'Animes' | 'Filmes';

export const PersonView: React.FC<PersonViewProps> = ({
  person,
  allKnownMeta,
  onClose,
  onOpenMeta,
}) => {
  const [filter, setFilter] = useState<PersonFilter>('Todos');

  const initials = person.name
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('');

  const credits = useMemo(() => {
    const list = person.creditIds
      .map((id) => allKnownMeta.find((m) => m.id === id))
      .filter(Boolean) as MetaPreview[];
    return list.filter((item) => {
      if (filter === 'Filmes') return item.type === 'movie';
      if (filter === 'Animes') return item.type === 'series';
      return true;
    });
  }, [person.creditIds, allKnownMeta, filter]);

  return (
    <div className="fixed inset-0 z-[55] bg-[#090909] overflow-y-auto animate-nuvio-sheet">
      <div
        className="px-5 sm:px-8 pt-[calc(1.25rem+var(--safe-top))] pb-8"
        style={{
          background: `radial-gradient(85% 80% at 50% 0%, ${person.tone} 0%, #090909 85%)`,
        }}
      >
        <div className="max-w-3xl mx-auto">
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full glass-chip text-white flex items-center justify-center hover:bg-white/15 transition cursor-pointer"
            aria-label="Voltar"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="flex flex-col items-center text-center mt-5">
            <div
              className="w-28 h-28 rounded-full border-2 border-white/20 overflow-hidden flex items-center justify-center text-4xl font-bold text-white shadow-2xl"
              style={{ backgroundColor: person.tone }}
            >
              {person.photo ? (
                <img src={person.photo} alt={person.name} className="w-full h-full object-cover" />
              ) : (
                initials
              )}
            </div>
            <h1 className="font-display text-[28px] sm:text-[34px] font-bold text-white mt-4 tracking-tight">
              {person.name}
            </h1>
            <span
              className="px-3 py-0.5 rounded-full text-[11.5px] font-semibold mt-1.5"
              style={{
                backgroundColor: 'var(--nuvio-accent-soft)',
                color: 'var(--nuvio-accent)',
              }}
            >
              {person.role}
            </span>
            <p className="text-[12.5px] text-[#A3A3A8] mt-2">{person.born}</p>
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-5 sm:px-8 pb-[calc(3.5rem+var(--safe-bottom))]">
        <section>
          <h2 className="text-[16px] font-semibold text-white mb-2">Biografia</h2>
          <p className="text-[14px] leading-relaxed text-[#D1D1D6]">{person.bio}</p>
        </section>

        <section className="mt-8">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-[17px] font-semibold text-white">Obras</h2>
            <div className="flex gap-1.5">
              {(['Todos', 'Animes', 'Filmes'] as PersonFilter[]).map((f) => {
                const active = filter === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className="px-3 py-1 rounded-full text-[11.5px] font-medium cursor-pointer transition"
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
          </div>

          {credits.length === 0 ? (
            <div className="rounded-2xl bg-[#171717] border border-white/10 p-6 text-center text-[13px] text-[#A3A3A8]">
              Nenhum título nesta categoria.
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {credits.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenMeta(item)}
                  className="cursor-pointer group text-left"
                >
                  <div className="relative nuvio-poster-aspect rounded-xl overflow-hidden border border-white/10 nuvio-grain transition group-hover:border-white/25">
                    <MediaImage
                      src={item.poster || item.background}
                      alt={item.name}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      fallbackLabel={item.name}
                    />
                    <div className="absolute top-2 left-2">
                      <AgeRatingBadge rating={resolveAnimeAgeRating(item)} size="xs" />
                    </div>
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                    <div className="absolute bottom-2 left-2 right-2 text-[11px] font-semibold text-white leading-tight line-clamp-2">
                      {item.name}
                    </div>
                  </div>
                  <div className="text-[11px] text-[#A3A3A8] mt-1.5">
                    {item.year}
                    {item.imdbRating ? ` · ★ ${item.imdbRating.toFixed(1)}` : ''}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
