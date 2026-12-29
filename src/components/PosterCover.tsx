import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Film } from 'lucide-react';
import {
  isMetahubPosterUrl,
  peekCachedArtwork,
  resolveOfficialArtwork,
} from '../services/artworkEnrichment';
import { MetaPreview } from '../types/nuvio';

interface PosterCoverProps {
  item: MetaPreview;
  className?: string;
  imageClassName?: string;
  priority?: boolean;
  /** Permite buscar logo / pôster oficial com título na arte em segundo plano quando faltar */
  enrichArtwork?: boolean;
}

/**
 * Capa oficial no estilo Nuvio:
 * 1) Prioriza pôster oficial com título/logo já integrado na arte (Metahub).
 * 2) Caso a capa base seja limpa sem texto, aplica o logo oficial transparente da obra (Fanart.tv / Metahub).
 * 3) Exibe a onda de carregamento somente enquanto a imagem está baixando e remove imediatamente ao concluir.
 */
export const PosterCover: React.FC<PosterCoverProps> = ({
  item,
  className = '',
  imageClassName = '',
  priority = false,
  enrichArtwork = true,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const initialCache = useMemo(() => peekCachedArtwork(item), [item.id, item.kitsuId, item.logo, item.background, item.poster, item.name]);
  const [enriched, setEnriched] = useState(() => initialCache);
  const [isVisible, setIsVisible] = useState(priority);

  useEffect(() => {
    setEnriched(peekCachedArtwork(item));
  }, [item.id, item.kitsuId, item.logo]);

  // Só dispara busca de logo/pôster oficial quando o card se aproxima da viewport
  useEffect(() => {
    if (priority || isVisible) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '260px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [priority, isVisible]);

  useEffect(() => {
    if (!enrichArtwork || !isVisible) return;
    const hasMetahub = Boolean(enriched?.metahubPoster || isMetahubPosterUrl(item.poster) || isMetahubPosterUrl(item.posterHd));
    const hasLogo = Boolean(enriched?.logo || item.logo);
    if (hasMetahub && hasLogo) return;

    let cancelled = false;
    void resolveOfficialArtwork(item).then((res) => {
      if (!cancelled && res) {
        setEnriched(res);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [enrichArtwork, isVisible, item.id, item.kitsuId, item.logo, item.poster, item.posterHd, enriched?.metahubPoster, enriched?.logo]);

  const candidates = useMemo(() => {
    const list: string[] = [];
    const push = (url?: string) => {
      const trimmed = url?.trim();
      if (trimmed && !list.includes(trimmed)) list.push(trimmed);
    };
    // Prioridade 1: pôster oficial com título/logo na arte (Metahub)
    push(enriched?.metahubPoster);
    // Prioridade 2: capa oficial HD / padrão
    push(item.posterHd);
    push(item.poster);
    push(enriched?.kitsuPoster);
    push(item.background);
    return list;
  }, [enriched?.metahubPoster, enriched?.kitsuPoster, item.posterHd, item.poster, item.background]);

  const [candidateIdx, setCandidateIdx] = useState(0);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedAll, setFailedAll] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const candidatesSignature = candidates.join('|');
  useEffect(() => {
    setCandidateIdx(0);
    setFailedAll(false);
  }, [item.id, candidatesSignature]);

  const activeSrc = candidates[candidateIdx];
  const isLoaded = Boolean(activeSrc && loadedSrc === activeSrc);
  const activeIsMetahub = isMetahubPosterUrl(activeSrc);
  const logoUrl = !logoFailed ? enriched?.logo || item.logo : undefined;
  const shouldOverlayLogo = Boolean(isLoaded && !activeIsMetahub && logoUrl);

  useEffect(() => {
    setLogoFailed(false);
  }, [item.id, enriched?.logo, item.logo]);

  // Reconhece imagens já cacheadas pelo navegador para remover a onda na hora
  useEffect(() => {
    if (!activeSrc) {
      setFailedAll(true);
      return;
    }
    const img = imgRef.current;
    if (img && img.complete) {
      if (img.naturalWidth > 0) {
        setLoadedSrc(activeSrc);
      } else if (candidateIdx + 1 < candidates.length) {
        setCandidateIdx((prev) => prev + 1);
      } else {
        setFailedAll(true);
      }
    }
  }, [activeSrc, candidateIdx, candidates.length]);

  const showShimmer = !isLoaded && !failedAll && Boolean(activeSrc);

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden bg-[#161619] border border-white/8 transition duration-200 group-hover:border-white/25 ${
        showShimmer ? 'animix-shimmer' : ''
      } ${className}`}
    >
      {failedAll || !activeSrc ? (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-[#1f1f24] via-[#17171b] to-[#111114] text-center p-3 select-none"
          aria-label={item.name}
        >
          <Film className="w-5 h-5 text-[var(--nuvio-text-subtle)] mb-1.5" strokeWidth={1.5} />
          <span className="font-display text-[11px] font-semibold text-[var(--nuvio-text-muted)] line-clamp-2">
            {item.name}
          </span>
        </div>
      ) : (
        <>
          <img
            ref={imgRef}
            src={activeSrc}
            alt={item.name}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={priority ? 'high' : undefined}
            referrerPolicy="no-referrer"
            onLoad={() => setLoadedSrc(activeSrc)}
            onError={() => {
              if (candidateIdx + 1 < candidates.length) {
                setCandidateIdx((prev) => prev + 1);
              } else {
                setFailedAll(true);
              }
            }}
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ease-out ${
              isLoaded ? 'opacity-100' : 'opacity-0'
            } ${imageClassName}`}
          />

          {shouldOverlayLogo && logoUrl && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[52%] bg-gradient-to-t from-black/85 via-black/35 to-transparent"
              />
              <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-end justify-center">
                <img
                  src={logoUrl}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="max-h-[44px] sm:max-h-[52px] w-auto max-w-[92%] object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.92)]"
                />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};
