import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Delete, Lock, X } from 'lucide-react';
import { NuvioProfile } from '../types/nuvio';
import { ProfileAvatar } from './ProfileAvatar';

interface PinUnlockModalProps {
  profile: NuvioProfile;
  reason?: 'enter' | 'edit' | 'delete';
  onSuccess: () => void;
  onCancel: () => void;
}

const MAX_ATTEMPTS = 3;
const LOCKOUT_SECONDS = 30;
const PIN_LENGTH = 4;

interface KeypadKey {
  digit: string;
  letters: string;
}

const KEYPAD_ROWS: KeypadKey[][] = [
  [
    { digit: '1', letters: '' },
    { digit: '2', letters: 'ABC' },
    { digit: '3', letters: 'DEF' },
  ],
  [
    { digit: '4', letters: 'GHI' },
    { digit: '5', letters: 'JKL' },
    { digit: '6', letters: 'MNO' },
  ],
  [
    { digit: '7', letters: 'PQRS' },
    { digit: '8', letters: 'TUV' },
    { digit: '9', letters: 'WXYZ' },
  ],
];

export const PinUnlockModal: React.FC<PinUnlockModalProps> = ({
  profile,
  reason = 'enter',
  onSuccess,
  onCancel,
}) => {
  const [digits, setDigits] = useState('');
  const [attemptsLeft, setAttemptsLeft] = useState(MAX_ATTEMPTS);
  const [lockoutLeft, setLockoutLeft] = useState(0);
  const [errorText, setErrorText] = useState('');
  const [shaking, setShaking] = useState(false);

  const digitsRef = useRef('');
  const attemptsRef = useRef(MAX_ATTEMPTS);
  const verifyTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const verifyingRef = useRef(false);

  const clearVerifyTimer = useCallback(() => {
    if (verifyTimerRef.current !== null) {
      window.clearTimeout(verifyTimerRef.current);
      verifyTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearVerifyTimer();
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
      }
    };
  }, [clearVerifyTimer]);

  useEffect(() => {
    if (lockoutLeft <= 0) return;
    const timer = window.setInterval(() => {
      setLockoutLeft((prev) => {
        if (prev <= 1) {
          attemptsRef.current = MAX_ATTEMPTS;
          setAttemptsLeft(MAX_ATTEMPTS);
          setErrorText('');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutLeft]);

  const triggerShake = useCallback(() => {
    if (shakeTimerRef.current !== null) {
      window.clearTimeout(shakeTimerRef.current);
    }
    setShaking(false);
    window.requestAnimationFrame(() => setShaking(true));
    shakeTimerRef.current = window.setTimeout(() => setShaking(false), 450);
  }, []);

  const verifyPin = useCallback(
    (code: string) => {
      clearVerifyTimer();
      if (lockoutLeft > 0 || verifyingRef.current) return;
      if (code.length < PIN_LENGTH) {
        setErrorText('Digite os 4 dígitos do PIN.');
        triggerShake();
        return;
      }

      verifyingRef.current = true;
      if (code === String(profile.pin ?? '').trim()) {
        try {
          navigator.vibrate?.(12);
        } catch {
          // ignore vibrate errors
        }
        onSuccess();
        return;
      }

      try {
        navigator.vibrate?.([30, 40, 30]);
      } catch {
        // ignore vibrate errors
      }
      triggerShake();
      digitsRef.current = '';
      setDigits('');

      const nextAttempts = Math.max(0, attemptsRef.current - 1);
      attemptsRef.current = nextAttempts;
      setAttemptsLeft(nextAttempts);

      if (nextAttempts <= 0) {
        setLockoutLeft(LOCKOUT_SECONDS);
        setErrorText(`Muitas tentativas incorretas. Aguarde ${LOCKOUT_SECONDS}s.`);
      } else {
        setErrorText(
          nextAttempts === 1
            ? 'PIN incorreto. Resta 1 tentativa.'
            : `PIN incorreto. Restam ${nextAttempts} tentativas.`,
        );
      }
      verifyingRef.current = false;
    },
    [clearVerifyTimer, lockoutLeft, onSuccess, profile.pin, triggerShake],
  );

  const handleDigit = useCallback(
    (d: string) => {
      if (lockoutLeft > 0 || verifyingRef.current) return;
      if (digitsRef.current.length >= PIN_LENGTH) return;
      try {
        navigator.vibrate?.(8);
      } catch {
        // ignore vibrate errors
      }
      setErrorText('');
      const next = `${digitsRef.current}${d}`;
      digitsRef.current = next;
      setDigits(next);

      if (next.length === PIN_LENGTH) {
        clearVerifyTimer();
        verifyTimerRef.current = window.setTimeout(() => {
          verifyPin(next);
        }, 150);
      }
    },
    [clearVerifyTimer, lockoutLeft, verifyPin],
  );

  const handleBackspace = useCallback(() => {
    if (lockoutLeft > 0 || verifyingRef.current) return;
    clearVerifyTimer();
    setErrorText('');
    const next = digitsRef.current.slice(0, -1);
    digitsRef.current = next;
    setDigits(next);
  }, [clearVerifyTimer, lockoutLeft]);

  const handleCancel = useCallback(() => {
    clearVerifyTimer();
    onCancel();
  }, [clearVerifyTimer, onCancel]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCancel();
        return;
      }
      if (lockoutLeft > 0) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        verifyPin(digitsRef.current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, handleCancel, handleDigit, lockoutLeft, verifyPin]);

  const reasonLabel =
    reason === 'edit'
      ? `Confirme o PIN para editar ${profile.name}.`
      : reason === 'delete'
        ? `Confirme o PIN para excluir ${profile.name}.`
        : `Desbloqueie o perfil ${profile.name}.`;

  const attemptsLabel =
    lockoutLeft > 0
      ? `Tente novamente em ${lockoutLeft}s.`
      : attemptsLeft === 1
        ? 'Falta 1 tentativa.'
        : `Faltam ${attemptsLeft} tentativas.`;

  const isReady = digits.length === PIN_LENGTH && lockoutLeft <= 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Desbloquear perfil ${profile.name}`}
      className="fixed inset-0 z-[80] flex flex-col justify-between px-6 pt-[calc(1.25rem+var(--safe-top))] pb-[calc(2rem+var(--safe-bottom))] animate-nuvio-fade select-none"
      style={{
        background:
          'radial-gradient(85% 45% at 50% 0%, rgba(229,35,56,0.16) 0%, rgba(9,9,9,0) 70%), #090909',
      }}
    >
      {/* Topo estilo tela de desbloqueio: X à esquerda, Confirmar circular à direita */}
      <div className="max-w-md w-full mx-auto flex items-center justify-between">
        <button
          type="button"
          onClick={handleCancel}
          aria-label="Cancelar desbloqueio"
          className="w-11 h-11 rounded-full bg-white/[0.1] hover:bg-white/[0.18] active:scale-95 text-white flex items-center justify-center transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-[12px] font-medium text-[#A3A3A8]">
          <Lock className="w-3.5 h-3.5 text-[var(--nuvio-accent)]" />
          <span>PIN de 4 dígitos</span>
        </div>

        <button
          type="button"
          onClick={() => verifyPin(digitsRef.current)}
          disabled={!isReady}
          aria-label="Confirmar PIN"
          className={`w-11 h-11 rounded-full flex items-center justify-center transition active:scale-95 ${
            isReady
              ? 'text-white shadow-lg shadow-[#E52338]/35 cursor-pointer'
              : 'bg-white/[0.08] text-white/35 cursor-not-allowed'
          }`}
          style={isReady ? { backgroundColor: 'var(--nuvio-accent)' } : undefined}
        >
          <Check className="w-5 h-5 stroke-[2.5]" />
        </button>
      </div>

      {/* Cabeçalho do perfil + mensagem de tentativas + campo central de 4 dígitos */}
      <div className="max-w-xs w-full mx-auto flex flex-col items-center text-center my-auto py-4">
        <ProfileAvatar
          profile={profile}
          gradientBackground
          className="w-16 h-16 rounded-2xl mb-4 ring-1 ring-white/15 shadow-2xl"
          textClassName="text-2xl font-bold"
        />

        <p className="text-[15px] font-medium text-white leading-snug">{reasonLabel}</p>
        <p className="text-[13px] text-[#A3A3A8] mt-0.5 leading-snug">{attemptsLabel}</p>

        {/* Caixa central do PIN inspirada na imagem de referência */}
        <div
          className={`mt-5 w-48 h-12 rounded-xl border flex items-center justify-center gap-4 transition-colors ${
            errorText
              ? 'border-[#FF4D5A]/80 bg-[#FF4D5A]/[0.08]'
              : 'border-white/25 bg-white/[0.05]'
          } ${shaking ? 'animate-pin-shake' : ''}`}
          aria-live="polite"
        >
          {Array.from({ length: PIN_LENGTH }).map((_, i) => {
            const filled = i < digits.length;
            return (
              <span
                key={i}
                className={`rounded-full transition-all duration-150 ${
                  filled
                    ? 'w-3.5 h-3.5 bg-white scale-100 shadow-[0_0_10px_rgba(255,255,255,0.5)]'
                    : 'w-3 h-3 bg-white/20 scale-90'
                }`}
              />
            );
          })}
        </div>

        <div className="min-h-[22px] mt-3">
          {errorText && (
            <p className="text-[12.5px] font-medium text-[#FF4D5A] animate-nuvio-fade">
              {errorText}
            </p>
          )}
        </div>
      </div>

      {/* Teclado numérico circular 3x4 inspirado na imagem de referência */}
      <div className="max-w-[300px] w-full mx-auto space-y-3.5 pb-2">
        {KEYPAD_ROWS.map((row, rowIdx) => (
          <div key={rowIdx} className="grid grid-cols-3 gap-x-5 justify-items-center">
            {row.map((key) => (
              <button
                key={key.digit}
                type="button"
                disabled={lockoutLeft > 0}
                onClick={() => handleDigit(key.digit)}
                aria-label={key.digit}
                className="w-[74px] h-[74px] sm:w-[78px] sm:h-[78px] rounded-full bg-white/[0.11] hover:bg-white/[0.18] active:bg-white/[0.26] active:scale-95 border border-white/[0.07] text-white flex flex-col items-center justify-center transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <span className="font-display text-[28px] font-medium leading-none tabular-nums">
                  {key.digit}
                </span>
                {key.letters && (
                  <span className="text-[9.5px] font-semibold tracking-[0.16em] text-white/55 mt-1 leading-none">
                    {key.letters}
                  </span>
                )}
              </button>
            ))}
          </div>
        ))}

        {/* Última linha: espaço | 0 + | Apagar */}
        <div className="grid grid-cols-3 gap-x-5 justify-items-center items-center">
          <div className="w-[74px] h-[74px]" aria-hidden="true" />
          <button
            type="button"
            disabled={lockoutLeft > 0}
            onClick={() => handleDigit('0')}
            aria-label="0"
            className="w-[74px] h-[74px] sm:w-[78px] sm:h-[78px] rounded-full bg-white/[0.11] hover:bg-white/[0.18] active:bg-white/[0.26] active:scale-95 border border-white/[0.07] text-white flex flex-col items-center justify-center transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <span className="font-display text-[28px] font-medium leading-none tabular-nums">
              0
            </span>
            <span className="text-[10px] font-semibold text-white/50 mt-0.5 leading-none">+</span>
          </button>
          <button
            type="button"
            disabled={digits.length === 0 || lockoutLeft > 0}
            onClick={handleBackspace}
            aria-label="Apagar"
            className="w-[74px] h-[74px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[13px] font-medium text-white/85 hover:text-white hover:bg-white/[0.08] active:scale-95 transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Delete className="w-4 h-4 opacity-80" />
            <span>Apagar</span>
          </button>
        </div>
      </div>
    </div>
  );
};
