import React, { useEffect, useRef, useState } from 'react';
import { Film } from 'lucide-react';

interface MediaImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  fallbackLabel?: string;
  aspect?: 'poster' | 'wide' | 'square';
  blur?: boolean;
}

export const MediaImage: React.FC<MediaImageProps> = ({
  src,
  alt,
  className = '',
  fallbackTitle,
  fallbackLabel,
  aspect = 'poster',
  blur = false,
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const label = fallbackTitle ?? fallbackLabel;

  useEffect(() => {
    setFailed(false);
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  if (!src || failed) {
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

  return (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onLoad={() => setLoaded(true)}
      onError={() => {
        setFailed(true);
        setLoaded(true);
      }}
      className={`object-cover transition-[opacity,filter,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        loaded ? 'opacity-100' : 'opacity-0'
      } ${blur ? 'blur-lg scale-105' : ''} ${className}`}
    />
  );
};
