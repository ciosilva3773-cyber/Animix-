import React, { useCallback, useEffect, useState } from 'react';
import { ImageOff, Loader2, RefreshCw } from 'lucide-react';
import { getCachedMediaUrl, loadResilientMedia } from '../services/mediaLoader';

interface SmartMediaImgProps {
  src: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  retryCompact?: boolean;
}

export const SmartMediaImg: React.FC<SmartMediaImgProps> = ({
  src,
  alt,
  className = '',
  containerClassName = '',
  retryCompact = false,
}) => {
  const initialCached = getCachedMediaUrl(src);
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() => initialCached ?? null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() =>
    initialCached ? 'ready' : 'loading',
  );
  const [reloadNonce, setReloadNonce] = useState(0);

  const startLoad = useCallback(
    (forceReload: boolean) => {
      let cancelled = false;
      const cached = !forceReload ? getCachedMediaUrl(src) : undefined;
      if (cached) {
        setResolvedSrc(cached);
        setStatus('ready');
        return () => {
          cancelled = true;
        };
      }

      setStatus('loading');
      loadResilientMedia(src, forceReload)
        .then((okUrl) => {
          if (cancelled) return;
          setResolvedSrc(okUrl);
          setStatus('ready');
        })
        .catch(() => {
          if (cancelled) return;
          setStatus('error');
        });

      return () => {
        cancelled = true;
      };
    },
    [src],
  );

  useEffect(() => {
    return startLoad(reloadNonce > 0);
  }, [startLoad, reloadNonce]);

  if (status === 'ready' && resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt={alt}
        decoding="async"
        referrerPolicy="no-referrer"
        className={className}
        onError={() => setStatus('error')}
      />
    );
  }

  if (status === 'error') {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1 bg-[#16161A] text-[#8E8E93] ${containerClassName} ${className}`}
      >
        <ImageOff className={retryCompact ? 'w-4 h-4 opacity-70' : 'w-5 h-5 opacity-70'} />
        {!retryCompact && <span className="text-[10px] text-center px-2">Falha ao carregar</span>}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setReloadNonce((n) => n + 1);
          }}
          className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/20 text-white text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer transition"
        >
          <RefreshCw className="w-2.5 h-2.5" />
          <span>Recarregar</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center bg-[#18181D] animate-pulse ${containerClassName} ${className}`}
      aria-label={`Carregando ${alt}`}
    >
      <Loader2 className="w-4 h-4 animate-spin text-white/35" />
    </div>
  );
};
