import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Film } from 'lucide-react';

interface MediaImageProps {
  src?: string;
  previewSrc?: string;
  fallbackSrc?: string;
  fallbackSrcs?: string[];
  alt: string;
  className?: string;
  fallbackTitle?: string;
  fallbackLabel?: string;
  aspect?: 'poster' | 'wide' | 'square';
  blur?: boolean;
  priority?: boolean;
}

const successfullyLoadedCache = new Set<string>();

export const MediaImage: React.FC<MediaImageProps> = React.memo(({
  src,
  previewSrc,
  fallbackSrc,
  fallbackSrcs,
  alt,
  className = '',
  fallbackTitle,
  fallbackLabel,
  aspect = 'poster',
  blur = false,
  priority = false,
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const fallbackKey = fallbackSrcs?.join('|') ?? '';
  const candidates = useMemo(() => {
    const list: string[] = [];
    const push = (val?: string) => {
      const trimmed = val?.trim();
      if (trimmed && !list.includes(trimmed)) list.push(trimmed);
    };
    push(src);
    push(fallbackSrc);
    if (fallbackSrcs) {
      for (const item of fallbackSrcs) push(item);
    }
    return list;
  }, [src, fallbackSrc, fallbackKey]);

  const cleanPreviewSrc = useMemo(() => {
    const trimmed = previewSrc?.trim();
    return trimmed || undefined;
  }, [previewSrc]);

  const [candidateIdx, setCandidateIdx] = useState(0);
  const [failed, setFailed] = useState(false);
  const activeSrc = candidates[candidateIdx];
  const [loaded, setLoaded] = useState(() => Boolean(activeSrc && successfullyLoadedCache.has(activeSrc)));
  const [previewFailed, setPreviewFailed] = useState(false);
  const label = fallbackTitle ?? fallbackLabel;
  const hasUsablePreview = Boolean(
    cleanPreviewSrc && !previewFailed && cleanPreviewSrc !== activeSrc,
  );

  useEffect(() => {
    const nextSrc = candidates[0];
    setCandidateIdx(0);
    setFailed(false);
    setLoaded(Boolean(nextSrc && successfullyLoadedCache.has(nextSrc)));
    setPreviewFailed(false);
  }, [src, fallbackSrc, fallbackKey, previewSrc]);

  useEffect(() => {
    if (!activeSrc) return;
    if (successfullyLoadedCache.has(activeSrc)) {
      setLoaded(true);
      return;
    }
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      successfullyLoadedCache.add(activeSrc);
      setLoaded(true);
      return;
    }
    setLoaded(false);

    // Se existir URL alternativa (ex.: fallback rápido quando uma fonte trava), troca após timeout
    if (candidateIdx + 1 < candidates.length) {
      const waitMs = priority ? 6500 : 3800;
      const timer = window.setTimeout(() => {
        setCandidateIdx((prev) => (prev + 1 < candidates.length ? prev + 1 : prev));
      }, waitMs);
      return () => window.clearTimeout(timer);
    }
  }, [activeSrc, candidateIdx, candidates.length, priority]);

  if ((!activeSrc || failed) && !hasUsablePreview) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#1f1f24] via-[#17171b] to-[#111114] text-center p-4 select-none ${className}`}
        aria-label={alt}
      >
        <Film className="w-6 h-6 text-[var(--nuvio-text-subtle)] mb-2" strokeWidth={1.5} />
        {label && (
          <span
            className={`font-display font-semibold text-[var(--nuvio-text-muted)] line-clamp-2 ${
              aspect === 'wide' ? 'text-sm' : 'text-xs'
            }`}
          >
            {label}
          </span>
        )}
      </div>
    );
  }

  const showShimmer = !loaded && !failed && !hasUsablePreview && Boolean(activeSrc);

  return (
    <>
      {showShimmer && (
        <div
          aria-hidden="true"
          className="absolute inset-0 animix-shimmer pointer-events-none"
        />
      )}
      {hasUsablePreview && (
        <img
          src={cleanPreviewSrc}
          alt={failed ? alt : ''}
          aria-hidden={!failed}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setPreviewFailed(true)}
          className={`absolute inset-0 object-cover transition-opacity duration-200 ease-out ${
            loaded && !failed ? 'opacity-0 pointer-events-none' : 'opacity-100'
          } ${blur ? 'blur-lg scale-105' : ''} ${className}`}
        />
      )}
      {activeSrc && !failed && (
        <img
          ref={imgRef}
          src={activeSrc}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority ? 'high' : undefined}
          referrerPolicy="no-referrer"
          onLoad={() => {
            if (activeSrc) successfullyLoadedCache.add(activeSrc);
            setLoaded(true);
          }}
          onError={() => {
            if (candidateIdx + 1 < candidates.length) {
              setCandidateIdx((prev) => prev + 1);
              setLoaded(false);
            } else {
              setFailed(true);
              setLoaded(true);
            }
          }}
          className={`object-cover transition-[opacity,filter,transform] duration-200 ease-out ${
            loaded ? 'opacity-100' : 'opacity-0'
          } ${blur ? 'blur-lg scale-105' : ''} ${className}`}
        />
      )}
    </>
  );
});
