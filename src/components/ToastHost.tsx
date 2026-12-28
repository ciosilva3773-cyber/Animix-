import React from 'react';

interface ToastHostProps {
  message: string | null;
}

export const ToastHost: React.FC<ToastHostProps> = ({ message }) => {
  if (!message) return null;
  return (
    <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[60] pointer-events-none">
      <div className="px-4 py-2.5 rounded-full nuvio-glass border border-[var(--nuvio-border-strong)] text-sm font-medium text-[var(--nuvio-text)] shadow-[0_12px_32px_rgba(0,0,0,0.6)] whitespace-nowrap animate-nuvio-fade">
        {message}
      </div>
    </div>
  );
};
