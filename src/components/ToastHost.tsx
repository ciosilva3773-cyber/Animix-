import React from 'react';

interface ToastHostProps {
  message: string | null;
}

export const ToastHost: React.FC<ToastHostProps> = ({ message }) => {
  if (!message) return null;
  return (
    <div className="fixed bottom-[calc(5.25rem+var(--safe-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-[85] pointer-events-none w-max max-w-[calc(100vw-2rem)] px-2">
      <div className="px-4 py-2.5 rounded-2xl sm:rounded-full nuvio-glass border border-[var(--nuvio-border-strong)] text-xs sm:text-sm font-medium text-[var(--nuvio-text)] shadow-[0_12px_32px_rgba(0,0,0,0.6)] text-center break-words animate-nuvio-fade">
        {message}
      </div>
    </div>
  );
};
