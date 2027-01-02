import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Film } from 'lucide-react';
import {
  ArtworkEnrichmentResult,
  isMetahubPosterUrl,
  peekCachedArtwork,
  resolveOfficialArtwork,
} from '../services/artworkEnrichment';
import { resolveHighResCoverUrl } from '../services/xperienceAnime';
import { MetaPreview } from '../types/nuvio';
import { resolveAnimeAgeRating } from '../utils/ageRating';
import { isUnreleasedAnime } from '../utils/animeStatus';
import { AgeRatingBadge } from './AgeRatingBadge';

interface PosterCoverProps {
  item: MetaPreview;
  className?: string;
  imageClassName?: string;
  priority?: boolean;
  enrichArtwork?: boolean;
  showAgeRating?: boolean;
}

/**
 * Capa oficial HD no estilo Nuvio com barreira atômica:
 * 1) Resolve metadados de arte e logo (via cache ou Promise controlada) ANTES de baixar a imagem — evitando baixar duas capas.
 * 2) Baixa 1 única capa em alta definição (Metahub large / Kitsu original / AniList extraLarge).
 * 3) Se for pôster limpo com logo PNG oficial, mantém a onda de carregamento até a capa E o logo terminarem juntos.
 * 4) Revela tudo de uma só vez e remove a onda imediatamente após carregar.
 */
const successfullyLoadedPosterCache = new Set<string>();
const sharedObserverCallbacks = new WeakMap<Element, () => void>();
let sharedPosterObserver: IntersectionObserver | null = null;

function observePosterVisibility(el: Element, onVisible: () => void): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    onVisible();
    return () => {};
  }
  if (!sharedPosterObserver) {
    sharedPosterObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const cb = sharedObserverCallbacks.get(entry.target);
          sharedObserverCallbacks.delete(entry.target);
          sharedPosterObserver?.unobserve(entry.target);
          cb?.();
        }
      },
      { rootMargin: '360px 0px' },
    );
  }
  sharedObserverCallbacks.set(el, onVisible);
  sharedPosterObserver.observe(el);
  return () => {
    sharedObserverCallbacks.delete(el);
    sharedPosterObserver?.unobserve(el);
  };
}

export const PosterCover: React.FC<PosterCoverProps> = React.memo(({
  item,
  className = '',
  imageClassName = '',
  priority = false,
  enrichArtwork = true,
  showAgeRating = true,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const logoImgRef = useRef<HTMLImageElement | null>(null);

  const initialCache = useMemo(
    () => peekCachedArtwork(item),
    [item.id, item.kitsuId, item.logo, item.background, item.poster, item.name],
  );

  // Só precisa esperar resolução se não houver cache e nem logo/IMDb já disponíveis
  const needsRemoteResolve = Boolean(enrichArtwork && !initialCache);

  const [enriched, setEnriched] = useState<ArtworkEnrichmentResult | null>(() => initialCache);
  const [resolved, setResolved] = useState<boolean>(() => !needsRemoteResolve);
  const [isVisible, setIsVisible] = useState<boolean>(priority || !needsRemoteResolve);

  useEffect(() => {
    const cached = peekCachedArtwork(item);
    setEnriched(cached);
    setResolved(!(enrichArtwork && !cached));
  }, [item.id, item.kitsuId, item.logo, enrichArtwork]);

  useEffect(() => {
    if (priority || isVisible) return;
    const node = containerRef.current;
    if (!node) {
      setIsVisible(true);
      return;
    }
    return observePosterVisibility(node, () => setIsVisible(true));
  }, [priority, isVisible]);

  // Resolve 1 única vez quando entra próximo da viewport (mantendo a onda até resolver)
  useEffect(() => {
    if (!enrichArtwork || !isVisible || resolved) return;

    let cancelled = false;
    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) setResolved(true);
    }, 3200);

    void resolveOfficialArtwork(item)
      .then((res) => {
        if (cancelled) return;
        if (res) setEnriched(res);
      })
      .finally(() => {
        window.clearTimeout(safetyTimer);
        if (!cancelled) setResolved(true);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
    };
  }, [enrichArtwork, isVisible, resolved, item]);

  // Lista ordenada de fallback em HD — somente o primeiro candidato é baixado inicialmente
  const candidates = useMemo(() => {
    const list: string[] = [];
    const push = (url?: string) => {
      const upgraded = resolveHighResCoverUrl(url);
      if (upgraded && !list.includes(upgraded)) list.push(upgraded);
    };
    push(enriched?.metahubPoster);
    push(item.posterHd);
    push(item.poster);
    push(enriched?.kitsuPoster);
    push(enriched?.metahubPosterFallback);
    push(item.background);
    return list;
  }, [
    enriched?.metahubPoster,
    enriched?.metahubPosterFallback,
    enriched?.kitsuPoster,
    item.posterHd,
    item.poster,
    item.background,
  ]);

  const [candidateIdx, setCandidateIdx] = useState(0);
  const initialActiveCandidate = candidates[0];
  const [loadedSrc, setLoadedSrc] = useState<string | null>(() =>
    initialActiveCandidate && successfullyLoadedPosterCache.has(initialActiveCandidate)
      ? initialActiveCandidate
      : null,
  );
  const [failedAll, setFailedAll] = useState(false);

  const [loadedLogoSrc, setLoadedLogoSrc] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [logoTimedOut, setLogoTimedOut] = useState(false);

  const candidatesSignature = candidates.join('|');
  useEffect(() => {
    setCandidateIdx(0);
    setFailedAll(false);
    const first = candidates[0];
    if (first && successfullyLoadedPosterCache.has(first)) {
      setLoadedSrc(first);
    }
  }, [item.id, candidatesSignature]);

  useEffect(() => {
    setLogoFailed(false);
    setLogoTimedOut(false);
    const nextLogo = enriched?.logo || item.logo;
    if (nextLogo && successfullyLoadedPosterCache.has(nextLogo)) {
      setLoadedLogoSrc(nextLogo);
    }
  }, [item.id, enriched?.logo, item.logo]);

  const activeSrc = resolved ? candidates[candidateIdx] : undefined;
  const posterReady = Boolean(
    activeSrc && (loadedSrc === activeSrc || successfullyLoadedPosterCache.has(activeSrc)),
  );
  const activeIsMetahub = isMetahubPosterUrl(activeSrc);
  const rawLogoUrl = !logoFailed ? enriched?.logo || item.logo : undefined;
  const needsLogoOverlay = Boolean(resolved && activeSrc && !activeIsMetahub && rawLogoUrl);
  const logoReady =
    !needsLogoOverlay ||
    logoFailed ||
    logoTimedOut ||
    Boolean(
      rawLogoUrl &&
        (loadedLogoSrc === rawLogoUrl || successfullyLoadedPosterCache.has(rawLogoUrl)),
    );

  // Timeout de segurança para logo externa lenta não segurar o pôster indefinidamente
  useEffect(() => {
    if (!needsLogoOverlay || logoReady) return;
    const t = window.setTimeout(() => setLogoTimedOut(true), 2800);
    return () => window.clearTimeout(t);
  }, [needsLogoOverlay, logoReady, rawLogoUrl]);

  // Detecta imagens já em cache do navegador imediatamente
  useEffect(() => {
    if (!resolved) return;
    if (!activeSrc) {
      setFailedAll(true);
      return;
    }
    if (successfullyLoadedPosterCache.has(activeSrc)) {
      setLoadedSrc(activeSrc);
      return;
    }
    const img = imgRef.current;
    if (img && img.complete) {
      if (img.naturalWidth > 0) {
        successfullyLoadedPosterCache.add(activeSrc);
        setLoadedSrc(activeSrc);
      } else if (candidateIdx + 1 < candidates.length) {
        setCandidateIdx((prev) => prev + 1);
      } else {
        setFailedAll(true);
      }
    }
  }, [resolved, activeSrc, candidateIdx, candidates.length]);

  useEffect(() => {
    if (!needsLogoOverlay || !rawLogoUrl) return;
    if (successfullyLoadedPosterCache.has(rawLogoUrl)) {
      setLoadedLogoSrc(rawLogoUrl);
      return;
    }
    const img = logoImgRef.current;
    if (img && img.complete) {
      if (img.naturalWidth > 0) {
        successfullyLoadedPosterCache.add(rawLogoUrl);
        setLoadedLogoSrc(rawLogoUrl);
      } else {
        setLogoFailed(true);
      }
    }
  }, [needsLogoOverlay, rawLogoUrl]);

  const bothReady = posterReady && logoReady;
  const showShimmer = !failedAll && (!resolved || !bothReady);

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden bg-[#161619] border border-white/8 transition-colors duration-150 group-hover:border-white/25 ${
        showShimmer ? 'animix-shimmer' : ''
      } ${className}`}
    >
      {resolved && (failedAll || !activeSrc) ? (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-[#1f1f24] via-[#17171b] to-[#111114] text-center p-3 select-none"
          aria-label={item.name}
        >
          <Film className="w-5 h-5 text-[var(--nuvio-text-subtle)] mb-1.5" strokeWidth={1.5} />
          <span className="font-display text-[11px] font-semibold text-[var(--nuvio-text-muted)] line-clamp-2">
            {item.name}
          </span>
        </div>
      ) : resolved && activeSrc ? (
        <>
          <img
            ref={imgRef}
            src={activeSrc}
            alt={item.name}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={priority ? 'high' : undefined}
            referrerPolicy="no-referrer"
            onLoad={() => {
              if (activeSrc) successfullyLoadedPosterCache.add(activeSrc);
              setLoadedSrc(activeSrc);
            }}
            onError={() => {
              if (candidateIdx + 1 < candidates.length) {
                setCandidateIdx((prev) => prev + 1);
              } else {
                setFailedAll(true);
              }
            }}
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-150 ease-out ${
              bothReady ? 'opacity-100' : 'opacity-0'
            } ${imageClassName}`}
          />

          {needsLogoOverlay && rawLogoUrl && (
            <>
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 bottom-0 h-[52%] bg-gradient-to-t from-black/85 via-black/35 to-transparent transition-opacity duration-150 ease-out ${
                  bothReady ? 'opacity-100' : 'opacity-0'
                }`}
              />
              <div
                className={`pointer-events-none absolute inset-x-2 bottom-2 flex items-end justify-center transition-opacity duration-150 ease-out ${
                  bothReady ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <img
                  ref={logoImgRef}
                  src={rawLogoUrl}
                  alt=""
                  aria-hidden="true"
                  loading={priority ? 'eager' : 'lazy'}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onLoad={() => {
                    if (rawLogoUrl) successfullyLoadedPosterCache.add(rawLogoUrl);
                    setLoadedLogoSrc(rawLogoUrl);
                  }}
                  onError={() => setLogoFailed(true)}
                  className="max-h-[44px] sm:max-h-[52px] w-auto max-w-[92%] object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.92)]"
                />
              </div>
            </>
          )}
        </>
      ) : null}

      {showAgeRating && (
        <>
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute top-0 left-0 w-12 h-12 z-10 bg-[radial-gradient(circle_at_14px_14px,rgba(0,0,0,0.34)_0%,rgba(0,0,0,0.1)_46%,transparent_74%)] transition-opacity duration-150 ease-out ${
              bothReady || (resolved && (failedAll || !activeSrc)) ? 'opacity-100' : 'opacity-0'
            }`}
          />
          <div
            className={`pointer-events-none absolute top-1.5 left-1.5 sm:top-2 sm:left-2 z-20 transition-opacity duration-150 ease-out ${
              bothReady || (resolved && (failedAll || !activeSrc)) ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <AgeRatingBadge rating={resolveAnimeAgeRating(item)} size="xs" />
          </div>
        </>
      )}
      {isUnreleasedAnime(item) && (
        <div
          className={`pointer-events-none absolute top-1.5 right-1.5 sm:top-2 sm:right-2 z-20 px-1.5 py-0.5 rounded-md bg-black/85 border border-amber-400/55 text-[9.5px] sm:text-[10px] font-bold tracking-tight text-amber-300 shadow-sm transition-opacity duration-150 ease-out ${
            bothReady || (resolved && (failedAll || !activeSrc)) ? 'opacity-100' : 'opacity-0'
          }`}
        >
          Em breve
        </div>
      )}
    </div>
  );
});
