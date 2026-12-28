import React, { useEffect, useMemo, useState } from 'react';
import { Check, History, Play, Search, Star, X } from 'lucide-react';
import { InstalledAddon, MetaPreview, PersonProfile } from '../types/nuvio';
import { CURATED_COLLECTIONS } from '../data/seedCatalog';
import { searchAddonCatalogs } from '../services/stremio';
import { normalizeSeriesKey, searchRealAnime, unifyAnimeSeriesList } from '../services/xperienceAnime';
import { resolveAnimeAgeRating } from '../utils/ageRating';
import { AgeRatingBadge } from './AgeRatingBadge';
import { MediaImage } from './MediaImage';
import { AnimixLoader, PosterGridSkeleton } from './AnimixLoader';

interface SearchViewProps {
  allKnownMeta: MetaPreview[];
  people: Record<string, PersonProfile>;
  addons: InstalledAddon[];
  searchHistory: string[];
  initialQuery?: string;
  showRatingsOnPosters: boolean;
  showLibraryBadge: boolean;
  isInLibrary: (metaId: string) => boolean;
  onAddSearchHistory: (term: string) => void;
  onRemoveSearchHistory: (term: string) => void;
  onOpenMeta: (meta: MetaPreview) => void;
  onOpenPerson: (personId: string) => void;
}

type SearchFilter = 'Todos' | 'Animes' | 'Filmes' | 'Coleções';

export const SearchView: React.FC<SearchViewProps> = ({
  allKnownMeta,
  people,
  addons,
  searchHistory,
  initialQuery = '',
  showRatingsOnPosters,
  showLibraryBadge,
  isInLibrary,
  onAddSearchHistory,
  onRemoveSearchHistory,
  onOpenMeta,
  onOpenPerson,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<SearchFilter>('Todos');
  const [remoteResults, setRemoteResults] = useState<MetaPreview[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setRemoteResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const [anilistRes, addonRes] = await Promise.allSettled([
          searchRealAnime(trimmed),
          searchAddonCatalogs(addons, trimmed),
        ]);
        const merged: MetaPreview[] = [];
        const seenIds = new Set<string>();
        const seenTitles = new Set<string>();
        const addResult = (m: MetaPreview) => {
          const normTitle = m.type === 'series'
            ? normalizeSeriesKey(m.name)
            : m.name
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .toLowerCase()
                .trim();
          if (seenIds.has(m.id) || (normTitle && seenTitles.has(normTitle))) return;
          seenIds.add(m.id);
          if (normTitle) seenTitles.add(normTitle);
          merged.push(m);
        };
        (anilistRes.status === 'fulfilled' ? anilistRes.value : []).forEach(addResult);
        (addonRes.status === 'fulfilled' ? addonRes.value : []).forEach(addResult);
        if (!cancelled) setRemoteResults(unifyAnimeSeriesList(merged));
      } catch {
        if (!cancelled) setRemoteResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 360);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, addons]);

  const peopleList = useMemo(() => Object.values(people), [people]);

  const matchedPeople = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return peopleList.filter(
      (p) => p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q),
    );
  }, [query, peopleList]);

  const filteredItems = useMemo(() => {
    const normalizeText = (value: string) =>
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();

    const q = normalizeText(query);
    const matchesFilter = (item: MetaPreview) =>
      filter === 'Todos' ||
      filter === 'Coleções' ||
      (filter === 'Filmes' && item.type === 'movie') ||
      (filter === 'Animes' && item.type === 'series');

    if (!q) {
      return allKnownMeta.filter(matchesFilter);
    }

    const matchesLocal = (item: MetaPreview) =>
      normalizeText(item.name).includes(q) ||
      (item.altTitles?.some((t) => normalizeText(t).includes(q)) ?? false) ||
      item.genres.some((g) => normalizeText(g).includes(q)) ||
      (item.studios?.some((s) => normalizeText(s).includes(q)) ?? false) ||
      Boolean(item.description && normalizeText(item.description).includes(q));

    // Mantém os resultados ao vivo da API na ordem de relevância e complementa com o cache local
    const merged = new Map<string, MetaPreview>();
    remoteResults.forEach((item) => {
      if (matchesFilter(item)) merged.set(item.id, item);
    });
    allKnownMeta.forEach((item) => {
      if (!merged.has(item.id) && matchesFilter(item) && matchesLocal(item)) {
        merged.set(item.id, item);
      }
    });

    return unifyAnimeSeriesList(Array.from(merged.values()));
  }, [allKnownMeta, remoteResults, query, filter]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) onAddSearchHistory(query.trim());
  };

  return (
    <div className="min-h-screen pt-[calc(4.75rem+var(--safe-top))] pb-[calc(7.5rem+var(--safe-bottom))] md:pb-16 px-4 sm:px-6 lg:px-10 max-w-[1440px] mx-auto animate-nuvio-fade">
      <div className="max-w-3xl">
        <h1 className="font-display text-[26px] sm:text-[34px] font-bold tracking-tight text-white mb-4">
          Buscar
        </h1>

        <form onSubmit={handleSubmit} className="flex items-center gap-3 h-12 px-4 rounded-2xl bg-[#171717] border border-white/10 focus-within:border-white/25 transition">
          <Search className="w-4.5 h-4.5 text-[#A3A3A8] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Animes, filmes, seiyuu, estúdios..."
            className="flex-1 bg-transparent text-[14px] text-white placeholder-[#6E6E73] outline-none min-w-0"
          />
          {searching && <AnimixLoader variant="inline" className="shrink-0" />}
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-[12px] text-[#A3A3A8] hover:text-white cursor-pointer"
            >
              Limpar
            </button>
          )}
        </form>

        {/* Chips de filtro */}
        <div className="flex gap-2 mt-4 overflow-x-auto nuvio-scrollbar-hide pb-1">
          {(['Todos', 'Animes', 'Filmes', 'Coleções'] as SearchFilter[]).map((f) => {
            const active = filter === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className="px-4 py-1.5 rounded-full text-[12.5px] font-medium cursor-pointer whitespace-nowrap transition"
                style={
                  active
                    ? { backgroundColor: 'var(--nuvio-accent)', color: '#fff' }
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

      {/* Buscas recentes & Atores/diretores */}
      {!query.trim() && (
        <div className="mt-7 space-y-7">
          {searchHistory.length > 0 && (
            <section>
              <div className="text-[13px] font-semibold text-white/90 mb-2.5">
                Buscas recentes
              </div>
              <div className="flex flex-wrap gap-2">
                {searchHistory.map((term) => (
                  <div
                    key={term}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] bg-[#171717] border border-white/10 text-white/85"
                  >
                    <button
                      type="button"
                      onClick={() => setQuery(term)}
                      className="inline-flex items-center gap-1.5 hover:text-white cursor-pointer"
                    >
                      <History className="w-3 h-3 text-[#A3A3A8]" />
                      {term}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveSearchHistory(term)}
                      className="text-[#6E6E73] hover:text-white cursor-pointer"
                      aria-label={`Remover ${term}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {peopleList.length > 0 && (
            <section>
              <div className="text-[13px] font-semibold text-white/90 mb-3">
                Seiyuu e diretores
              </div>
              <div className="flex gap-4 overflow-x-auto nuvio-scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0 pb-1">
                {peopleList.map((person) => {
                  const initials = person.name
                    .split(' ')
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join('');
                  return (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => onOpenPerson(person.id)}
                      className="shrink-0 w-[84px] text-center cursor-pointer group"
                    >
                      <div
                        className="w-16 h-16 mx-auto rounded-full border border-white/15 overflow-hidden flex items-center justify-center text-sm font-bold text-white transition group-hover:scale-105 group-hover:border-[var(--nuvio-accent)] shadow-lg"
                        style={{ backgroundColor: person.tone }}
                      >
                        {person.photo ? (
                          <img src={person.photo} alt={person.name} className="w-full h-full object-cover" />
                        ) : (
                          initials
                        )}
                      </div>
                      <div className="text-[12px] font-medium text-white/90 mt-2 truncate">
                        {person.name.split(' ')[0]}
                      </div>
                      <div className="text-[10.5px] text-[#6E6E73] truncate">{person.role}</div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Pessoas correspondentes */}
      {matchedPeople.length > 0 && (
        <section className="mt-7">
          <div className="text-[13px] font-semibold text-[#A3A3A8] mb-3">Pessoas</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {matchedPeople.map((person) => {
              const initials = person.name
                .split(' ')
                .map((w) => w[0])
                .slice(0, 2)
                .join('');
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => onOpenPerson(person.id)}
                  className="nv-card rounded-2xl p-3 flex items-center gap-3 text-left cursor-pointer"
                >
                  <div
                    className="w-11 h-11 rounded-full overflow-hidden flex items-center justify-center text-xs font-bold text-white border border-white/15 shrink-0"
                    style={{ backgroundColor: person.tone }}
                  >
                    {person.photo ? (
                      <img src={person.photo} alt={person.name} className="w-full h-full object-cover" />
                    ) : (
                      initials
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-white truncate">
                      {person.name}
                    </div>
                    <div className="text-[11.5px] text-[#A3A3A8] truncate">{person.role}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Coleções quando filtro Coleções */}
      {filter === 'Coleções' && (
        <section className="mt-7">
          <div className="text-[13px] font-semibold text-[#A3A3A8] mb-3">Coleções</div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {CURATED_COLLECTIONS.map((col) => (
              <button
                key={col.id}
                type="button"
                onClick={() => {
                  setFilter('Todos');
                  setQuery(col.genreQuery);
                }}
                className="rounded-2xl p-4 text-left border border-white/10 hover:border-white/25 transition cursor-pointer"
                style={{ background: col.grad }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[14.5px] font-semibold text-white">{col.title}</span>
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: col.dot }} />
                </div>
                <div className="text-[11.5px] text-white/60 mt-1">{col.sub}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Principais buscas / Resultados em grade de pôsteres */}
      <section className="mt-7">
        <div className="flex items-center justify-between mb-3.5">
          <h2 className="text-[14px] sm:text-[15px] font-semibold text-white/90">
            {query.trim() ? `Resultados (${filteredItems.length})` : 'Principais buscas'}
          </h2>
        </div>

        {searching && filteredItems.length === 0 ? (
          <div className="space-y-4">
            <AnimixLoader variant="inline" label="Consultando catálogo de animes..." />
            <PosterGridSkeleton count={12} />
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-2xl bg-[#171717] border border-white/10 p-8 text-center">
            <p className="text-[14px] text-white font-medium">Nenhum anime encontrado</p>
            <p className="text-[12.5px] text-[#A3A3A8] mt-1">
              Tente outro nome, gênero ou estúdio para buscar no catálogo ao vivo.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 items-start gap-x-3 gap-y-5 sm:gap-x-4 sm:gap-y-6">
            {filteredItems.map((item) => {
              const saved = isInLibrary(item.id);
              const rating = item.ratings?.mal ?? item.imdbRating;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (query.trim()) onAddSearchHistory(query.trim());
                    onOpenMeta(item);
                  }}
                  className="group w-full min-w-0 flex flex-col items-stretch text-left cursor-pointer focus:outline-none"
                >
                  <div className="relative w-full aspect-[2/3] rounded-xl overflow-hidden animix-shimmer border border-white/10 transition-all duration-300 group-hover:border-white/35 group-hover:shadow-[0_12px_28px_rgba(0,0,0,0.65)] nuvio-grain">
                    <MediaImage
                      src={item.poster || item.background}
                      alt={item.name}
                      className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
                      fallbackLabel={item.name}
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/15 opacity-60 group-hover:opacity-90 transition-opacity duration-300" />

                    <div className="absolute top-2 left-2 flex items-center gap-1">
                      <AgeRatingBadge rating={resolveAnimeAgeRating(item)} size="xs" />
                      {showLibraryBadge && saved && (
                        <div
                          className="w-5 h-5 rounded-full flex items-center justify-center text-white shadow-md"
                          style={{ backgroundColor: 'var(--nuvio-accent)' }}
                          title="Na Minha lista"
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </div>
                      )}
                    </div>

                    {showRatingsOnPosters && rating && (
                      <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-md border border-white/10 text-[10px] font-semibold text-white inline-flex items-center gap-0.5">
                        <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                        {rating.toFixed(1)}
                      </div>
                    )}

                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                      <span className="w-10 h-10 rounded-full bg-black/65 backdrop-blur-md border border-white/25 text-white flex items-center justify-center shadow-xl">
                        <Play className="w-4 h-4 fill-white ml-0.5" />
                      </span>
                    </div>
                  </div>

                  <div className="w-full mt-2 px-0.5">
                    <div className="text-[12.5px] sm:text-[13px] font-semibold text-white leading-snug line-clamp-2 group-hover:text-white/95">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-[#A3A3A8] mt-0.5 truncate">
                      {item.type === 'series' ? 'Anime' : 'Filme'}
                      {item.year ? ` · ${item.year}` : ''}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
