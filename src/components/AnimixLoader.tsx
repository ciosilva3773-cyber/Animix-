import React from 'react';

interface AnimixLoaderProps {
  variant?: 'hero' | 'section' | 'inline' | 'overlay';
  label?: string;
  sublabel?: string;
  className?: string;
}

export const AnimixLoader: React.FC<AnimixLoaderProps> = ({
  variant = 'section',
  label,
  sublabel,
  className = '',
}) => {
  if (variant === 'inline') {
    return (
      <span
        className={`inline-flex items-center gap-2 ${className}`}
        role="status"
        aria-live="polite"
      >
        <span className="inline-flex items-end gap-[3px] h-3.5" aria-hidden="true">
          <span
            className="w-[2.5px] h-3 rounded-full animix-wave-bar"
            style={{ backgroundColor: 'var(--nuvio-accent)', animationDelay: '0ms' }}
          />
          <span
            className="w-[2.5px] h-3.5 rounded-full animix-wave-bar"
            style={{ backgroundColor: '#ff707b', animationDelay: '160ms' }}
          />
          <span
            className="w-[2.5px] h-2.5 rounded-full animix-wave-bar"
            style={{ backgroundColor: 'var(--nuvio-accent)', animationDelay: '320ms' }}
          />
        </span>
        {label && <span className="text-[12px] text-[#A3A3A8]">{label}</span>}
      </span>
    );
  }

  const orb = (
    <div className="relative w-14 h-14 flex items-center justify-center shrink-0" aria-hidden="true">
      {/* Halo difuso respirando */}
      <div
        className="absolute inset-0 rounded-full blur-xl animix-breathe"
        style={{ background: 'radial-gradient(circle, rgba(229,35,56,0.42) 0%, transparent 72%)' }}
      />

      {/* Anel orbital externo */}
      <svg className="absolute inset-0 w-14 h-14 animix-orbit" viewBox="0 0 56 56" fill="none">
        <circle
          cx="28"
          cy="28"
          r="24"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1.5"
        />
        <path
          d="M28 4 A24 24 0 0 1 51.2 21.8"
          stroke="url(#animixArcOuter)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <defs>
          <linearGradient id="animixArcOuter" x1="28" y1="4" x2="52" y2="24" gradientUnits="userSpaceOnUse">
            <stop stopColor="#e52338" />
            <stop offset="1" stopColor="#ff7a84" stopOpacity="0.15" />
          </linearGradient>
        </defs>
      </svg>

      {/* Anel orbital interno contra-rotativo */}
      <svg className="absolute inset-1.5 w-11 h-11 animix-orbit-reverse" viewBox="0 0 44 44" fill="none">
        <path
          d="M22 40 A18 18 0 0 1 5.8 14.2"
          stroke="url(#animixArcInner)"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <defs>
          <linearGradient id="animixArcInner" x1="6" y1="14" x2="22" y2="40" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ffffff" stopOpacity="0.72" />
            <stop offset="1" stopColor="#e52338" stopOpacity="0.1" />
          </linearGradient>
        </defs>
      </svg>

      {/* Núcleo Animix */}
      <div className="relative w-7 h-7 rounded-xl bg-[#18181b] border border-white/15 flex items-center justify-center shadow-[0_6px_18px_rgba(0,0,0,0.6)]">
        <span
          className="font-display font-black text-[13px] tracking-tight"
          style={{ color: 'var(--nuvio-accent)' }}
        >
          A
        </span>
      </div>
    </div>
  );

  if (variant === 'overlay') {
    return (
      <div
        className={`fixed inset-0 z-[78] bg-black/55 backdrop-blur-md flex items-center justify-center p-6 animate-nuvio-fade ${className}`}
        role="status"
        aria-live="polite"
      >
        <div className="rounded-3xl nuvio-glass px-7 py-6 flex flex-col items-center text-center gap-3 max-w-xs shadow-2xl">
          <img
            src="/assets/aistudio/file_00000000f9d4920ebf0b1ba1de5dec3f_ced96e4f.png"
            alt="Animix"
            className="h-8 w-auto object-contain mb-0.5 drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]"
          />
          {orb}
          <div>
            <p className="font-display text-[14.5px] font-semibold text-white">
              {label || 'Carregando anime...'}
            </p>
            {sublabel && <p className="text-[12px] text-[#A3A3A8] mt-1">{sublabel}</p>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center justify-center text-center gap-3 ${
        variant === 'hero' ? 'py-12' : 'py-10'
      } ${className}`}
      role="status"
      aria-live="polite"
    >
      {orb}
      {(label || sublabel) && (
        <div>
          {label && (
            <p className="font-display text-[14px] font-semibold text-white/95">{label}</p>
          )}
          {sublabel && <p className="text-[12px] text-[#A3A3A8] mt-0.5">{sublabel}</p>}
        </div>
      )}
    </div>
  );
};

export const TopProgressBar: React.FC<{ active: boolean }> = ({ active }) => {
  if (!active) return null;
  return (
    <div
      className="fixed top-[var(--safe-top)] inset-x-0 z-[80] h-[2.5px] overflow-hidden pointer-events-none"
      aria-hidden="true"
    >
      <div
        className="h-full w-2/3 rounded-full animix-top-progress"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(229,35,56,0.95) 50%, rgba(255,140,148,0.9) 80%, transparent 100%)',
          boxShadow: '0 0 12px rgba(229,35,56,0.65)',
        }}
      />
    </div>
  );
};

export const HomeSkeleton: React.FC = () => (
  <div className="space-y-8 animate-nuvio-fade">
    {/* Hero esqueleto orgânico */}
    <div className="relative h-[400px] sm:h-[470px] rounded-3xl overflow-hidden border border-white/10 animix-shimmer">
      <div className="absolute inset-0 bg-gradient-to-t from-[#090909] via-[#090909]/35 to-transparent" />
      <div className="relative z-10 h-full flex flex-col justify-between p-6 sm:p-10">
        <div className="flex flex-col items-center gap-2 pt-3 sm:pt-6">
          <img
            src="/assets/aistudio/file_00000000f9d4920ebf0b1ba1de5dec3f_ced96e4f.png"
            alt="Animix"
            className="h-9 sm:h-11 w-auto object-contain drop-shadow-[0_4px_14px_rgba(0,0,0,0.75)]"
          />
          <AnimixLoader
            variant="section"
            label="Preparando catálogo"
            sublabel="Buscando temporadas, notas e faixas etárias"
            className="py-2"
          />
        </div>
        <div className="max-w-lg space-y-3">
          <div className="h-3.5 w-32 rounded-full animix-shimmer" />
          <div className="h-9 sm:h-11 w-3/4 rounded-2xl animix-shimmer" />
          <div className="h-3.5 w-full rounded-full animix-shimmer" />
          <div className="h-3.5 w-2/3 rounded-full animix-shimmer" />
          <div className="flex gap-3 pt-2">
            <div className="h-11 w-36 rounded-xl animix-shimmer" />
            <div className="h-11 w-28 rounded-xl animix-shimmer" />
          </div>
        </div>
      </div>
    </div>

    {/* Fileiras escalonadas */}
    {[0, 1].map((row) => (
      <div
        key={row}
        className="space-y-3 animate-nuvio-fade"
        style={{ animationDelay: `${(row + 1) * 90}ms` }}
      >
        <div className="h-5 w-44 rounded-lg animix-shimmer" />
        <div className="flex gap-3.5 overflow-hidden">
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className="shrink-0 w-[138px] sm:w-[154px] space-y-2 animate-nuvio-fade"
              style={{ animationDelay: `${(row * 4 + i) * 45}ms` }}
            >
              <div className="aspect-[2/3] rounded-xl border border-white/8 animix-shimmer" />
              <div className="h-3 w-4/5 rounded animix-shimmer" />
            </div>
          ))}
        </div>
      </div>
    ))}
  </div>
);

export const PosterGridSkeleton: React.FC<{ count?: number }> = ({ count = 12 }) => (
  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-x-3 gap-y-5 sm:gap-x-4 sm:gap-y-6">
    {Array.from({ length: count }).map((_, i) => (
      <div
        key={i}
        className="space-y-2 animate-nuvio-fade"
        style={{ animationDelay: `${Math.min(i * 35, 280)}ms` }}
      >
        <div className="w-full aspect-[2/3] rounded-xl border border-white/8 animix-shimmer" />
        <div className="h-3 w-4/5 rounded animix-shimmer" />
        <div className="h-2.5 w-1/2 rounded animix-shimmer" />
      </div>
    ))}
  </div>
);

export const EpisodesSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="space-y-2.5">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="rounded-2xl bg-[#171717]/80 border border-white/8 p-3 flex items-center gap-3.5 animate-nuvio-fade"
        style={{ animationDelay: `${idx * 65}ms` }}
      >
        <div className="w-28 sm:w-32 aspect-video rounded-xl shrink-0 animix-shimmer" />
        <div className="flex-1 min-w-0 space-y-2">
          <div className="h-3.5 w-2/3 rounded animix-shimmer" />
          <div className="h-3 w-full rounded animix-shimmer" />
          <div className="h-2.5 w-1/3 rounded animix-shimmer" />
        </div>
      </div>
    ))}
  </div>
);

export const StreamRowsSkeleton: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <div className="space-y-2.5">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="rounded-2xl bg-[#202020]/70 border border-white/8 p-3.5 flex items-center justify-between gap-3 animate-nuvio-fade"
        style={{ animationDelay: `${idx * 70}ms` }}
      >
        <div className="flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <div className="h-4 w-12 rounded animix-shimmer" />
            <div className="h-3 w-24 rounded animix-shimmer" />
          </div>
          <div className="h-3.5 w-3/4 rounded animix-shimmer" />
        </div>
        <div className="w-9 h-9 rounded-xl animix-shimmer shrink-0" />
      </div>
    ))}
  </div>
);
