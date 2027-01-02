import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Check, History, Play, Search, Star, X } from 'lucide-react';
import { InstalledAddon, MetaPreview, PersonProfile } from '../types/nuvio';
import { searchAddonCatalogs } from '../services/stremio';
import { normalizeSeriesKey, unifyAnimeSeriesList } from '../services/xperienceAnime';
import { resolveAnimeAgeRating } from '../utils/ageRating';
import { AgeRatingBadge } from './AgeRatingBadge';
import { PosterCover } from './PosterCover';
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

type SearchFilter = 'Todos' | 'Animes' | 'Filmes';
const SEARCH_PAGE_SIZE = 36;

export const SearchView: React.FC<SearchViewProps> = React.memo(({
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
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilter] = useState<SearchFilter>('Todos');
  const [visibleLimit, setVisibleLimit] = useState(SEARCH_PAGE_SIZE);
  const [remoteResults, setRemoteResults] = useState<MetaPreview[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setVisibleLimit(SEARCH_PAGE_SIZE);
  }, [deferredQuery, filter]);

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
        const addonRes = await searchAddonCatalogs(addons, trimmed);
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
        (addonRes ?? []).forEach(addResult);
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
    const q = deferredQuery.trim().toLowerCase();
    if (!q) return [];
    return peopleList.filter(
      (p) => p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q),
    );
  }, [deferredQuery, peopleList]);

  const filteredItems = useMemo(() => {
    const normalizeText = (value: string) =>
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();

    const q = normalizeText(deferredQuery);
    const matchesFilter = (item: MetaPreview) =>
      filter === 'Todos' ||
      (filter === 'Filmes' && item.type === 'movie') ||
      (filter === 'Animes' && item.type === 'series');

    if (!q) {
      return allKnownMeta.filter(matchesFilter);
    }

    const isEligibleMainAnime = (item: MetaPreview) => {
      if (item.formatLabel === 'CURTA' || item.formatLabel === 'MÚSICA' || item.formatLabel === 'ESPECIAL') {
        return false;
      }
      if (item.type !== 'movie' && item.runtimeMinutes !== undefined && item.runtimeMinutes > 0 && item.runtimeMinutes < 12) {
        return false;
      }
      if (
        /\b(live[\s._-]*on[\s._-]*stage|stage[\s._-]*play|mini[\s._-]*anime|bonus\s+content|picture\s+drama|abridged|reaction|minecraft|special\s+preview|fan\s+wai\s+pian|tebie\s+pian|zhaoxiangguan\s+de\s+richang)\b/i.test(
          item.name,
        )
      ) {
        return false;
      }
      return true;
    };

    const matchesLocal = (item: MetaPreview) =>
      isEligibleMainAnime(item) &&
      (normalizeText(item.name).includes(q) ||
        (item.altTitles?.some((t) => normalizeText(t).includes(q)) ?? false) ||
        item.genres.some((g) => normalizeText(g).includes(q)) ||
        (item.studios?.some((s) => normalizeText(s).includes(q)) ?? false));

    // Mantém os resultados ao vivo da API na ordem de relevância e complementa com o cache local
    const merged = new Map<string, MetaPreview>();
    remoteResults.forEach((item) => {
      if (matchesFilter(item) && isEligibleMainAnime(item)) merged.set(item.id, item);
    });
    allKnownMeta.forEach((item) => {
      if (!merged.has(item.id) && matchesFilter(item) && matchesLocal(item)) {
        merged.set(item.id, item);
      }
    });

    return unifyAnimeSeriesList(Array.from(merged.values()));
  }, [allKnownMeta, remoteResults, deferredQuery, filter]);

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleLimit),
    [filteredItems, visibleLimit],
  );
  const remainingItems = Math.max(0, filteredItems.length - visibleItems.length);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) onAddSearchHistory(query.trim());
  };

  return (
    <div className="min-h-screen pt-[calc(4.75rem+var(--safe-top))] pb-[calc(7.5rem+var(--safe-bottom))] md:pb-16 px-4 sm:px-6 lg:px-10 max-w-[1440px] mx-auto">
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
          {(['Todos', 'Animes', 'Filmes'] as SearchFilter[]).map((f) => {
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
          <>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 items-start gap-x-2 gap-y-5 -mx-0.5 sm:mx-0 sm:gap-x-3 sm:gap-y-6">
              {visibleItems.map((item) => {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (query.trim()) onAddSearchHistory(query.trim());
                      onOpenMeta(item);
                    }}
                    className="animix-grid-card group w-full min-w-0 flex flex-col items-stretch text-left cursor-pointer focus:outline-none animix-card-press"
                  >
                    <PosterCover
                      item={item}
                      className="aspect-[2/3] rounded-xl"
                      imageClassName="object-center md:transition-transform md:duration-300 md:ease-out md:group-hover:scale-[1.03]"
                    />

                    <div className="w-full mt-2 px-0.5">
                      <div className="text-[12.5px] font-semibold text-white leading-snug line-clamp-2 group-hover:text-white/95">
                        {item.name}
                      </div>
                      {item.year && (
                        <div className="text-[11px] text-[#A3A3A8] mt-0.5 truncate tabular-nums">
                          {item.year}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
            {remainingItems > 0 && (
              <div className="pt-6 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + SEARCH_PAGE_SIZE)}
                  className="h-10 px-5 rounded-full bg-[#171717] border border-white/12 text-[12.5px] font-semibold text-white hover:bg-[#222226] transition cursor-pointer active:scale-[0.98]"
                >
                  Mostrar mais ({remainingItems} restantes)
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
});
