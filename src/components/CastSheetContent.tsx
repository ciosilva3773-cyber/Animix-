import React, { useMemo, useState } from 'react';
import {
  Cast,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Smartphone,
  Tv,
  Unplug,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CastSessionSnapshot,
  detectCastCapabilities,
  formatCastTime,
  isCastableStreamUrl,
  promptBrowserRemotePlayback,
  resolveCastContentType,
  seekGoogleCastTo,
  startGoogleCastSession,
  stopGoogleCastSession,
  toggleGoogleCastMute,
  toggleGoogleCastPlayPause,
} from '../services/castService';
import {
  castMediaIntentNative,
  openCastSettingsNative,
} from '../utils/nativeBridge';

interface CastSheetContentProps {
  streamUrl: string;
  title: string;
  subtitle?: string;
  posterUrl?: string;
  qualityLabel?: string;
  currentTime: number;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  castState: CastSessionSnapshot;
  onCastStateChange: (next: CastSessionSnapshot) => void;
  onPauseLocalVideo: () => void;
}

export const CastSheetContent: React.FC<CastSheetContentProps> = ({
  streamUrl,
  title,
  subtitle,
  posterUrl,
  qualityLabel,
  currentTime,
  videoRef,
  castState,
  onCastStateChange,
  onPauseLocalVideo,
}) => {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'info' | 'error' | 'ok'; text: string } | null>(null);

  const castable = useMemo(() => isCastableStreamUrl(streamUrl), [streamUrl]);
  const caps = useMemo(() => detectCastCapabilities(videoRef.current), [videoRef]);

  const handlePrimaryCast = async () => {
    setFeedback(null);
    if (!castable) {
      setFeedback({
        kind: 'error',
        text: 'Esta fonte não pode ser transmitida diretamente (arquivo local ou magnet). Escolha uma fonte online em Reprodução.',
      });
      return;
    }

    // Android APK: usa seletor nativo para apps de transmissão (Web Video Cast, VLC, TV)
    if (caps.hasNativeAndroid) {
      const mime = resolveCastContentType(streamUrl);
      const opened = castMediaIntentNative(streamUrl, title, mime);
      if (opened) {
        onPauseLocalVideo();
        setFeedback({
          kind: 'ok',
          text: 'Selecione seu app de transmissão ou TV na lista do Android.',
        });
      } else {
        openCastSettingsNative();
      }
      return;
    }

    setBusy(true);
    try {
      // Safari / AirPlay
      if (caps.hasAirPlay) {
        const res = await promptBrowserRemotePlayback(videoRef.current);
        if (res.ok) {
          setFeedback({ kind: 'ok', text: 'Seletor AirPlay aberto.' });
        } else {
          setFeedback({ kind: 'info', text: res.error });
        }
        return;
      }

      // Chrome / Edge / Opera / Brave -> Google Cast Web Sender SDK
      if (caps.isChromeLike) {
        const res = await startGoogleCastSession(
          {
            url: streamUrl,
            title,
            subtitle,
            posterUrl,
            startTime: currentTime,
          },
          onCastStateChange,
        );
        if (res.ok) {
          onPauseLocalVideo();
          setFeedback({ kind: 'ok', text: `Transmitindo para ${res.deviceName}.` });
          return;
        }
        // Fallback suave para API nativa Remote Playback do navegador
        if (caps.hasRemotePlayback) {
          const rp = await promptBrowserRemotePlayback(videoRef.current);
          if (rp.ok) {
            setFeedback({ kind: 'ok', text: 'Seletor de transmissão aberto.' });
            return;
          }
        }
        setFeedback({ kind: 'info', text: res.error });
        return;
      }

      // Outros navegadores com Remote Playback API
      if (caps.hasRemotePlayback) {
        const res = await promptBrowserRemotePlayback(videoRef.current);
        setFeedback({
          kind: res.ok ? 'ok' : 'info',
          text: res.ok ? 'Seletor de transmissão aberto.' : res.error,
        });
        return;
      }

      setFeedback({
        kind: 'info',
        text: 'Seu navegador não suporta transmissão direta para TV.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = () => {
    stopGoogleCastSession();
    onCastStateChange({
      active: false,
      provider: null,
      deviceName: '',
      playerState: 'idle',
      currentTime: 0,
      duration: 0,
      isMuted: false,
    });
    setFeedback({ kind: 'info', text: 'Transmissão encerrada.' });
  };

  const progressPct =
    castState.duration > 0
      ? Math.min(100, Math.max(0, (castState.currentTime / castState.duration) * 100))
      : 0;

  return (
    <div className="space-y-3.5 animate-nuvio-tab">
      {/* Cartão compacto da mídia atual */}
      <div className="flex items-center gap-3 p-3 rounded-2xl player-glass-card">
        <div className="w-12 h-16 rounded-lg overflow-hidden bg-white/5 border border-white/10 shrink-0 flex items-center justify-center">
          {posterUrl ? (
            <img src={posterUrl} alt={title} className="w-full h-full object-cover" />
          ) : (
            <Tv className="w-5 h-5 text-white/50" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold text-white truncate">{title}</div>
          {subtitle && <div className="text-[12px] text-white/70 truncate mt-0.5">{subtitle}</div>}
          <div className="flex items-center gap-2 mt-1">
            {qualityLabel && (
              <span className="px-1.5 py-0.5 rounded bg-white/12 text-[10px] font-semibold text-white/90">
                {qualityLabel}
              </span>
            )}
            <span className="text-[11px] text-white/55">
              {castable ? 'Pronto para TV' : 'Fonte local / não transmitível'}
            </span>
          </div>
        </div>
      </div>

      {/* Controles remotos quando conectado ao Chromecast */}
      {castState.active && castState.provider === 'google-cast' ? (
        <div className="p-4 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold text-white truncate">
                  {castState.deviceName || 'TV'}
                </div>
                <div className="text-[11px] text-emerald-300/90">
                  {castState.playerState === 'buffering'
                    ? 'Carregando na TV...'
                    : castState.playerState === 'paused'
                      ? 'Pausado na TV'
                      : 'Reproduzindo na TV'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDisconnect}
              className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/16 border border-white/15 text-[12px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95 transition"
            >
              <Unplug className="w-3.5 h-3.5" />
              <span>Desconectar</span>
            </button>
          </div>

          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-white/70 font-mono-num">
              <span>{formatCastTime(castState.currentTime)}</span>
              <span>{formatCastTime(castState.duration)}</span>
            </div>
          </div>

          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => seekGoogleCastTo(castState.currentTime - 10)}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 text-white flex items-center justify-center cursor-pointer active:scale-95 transition"
              aria-label="Voltar 10 segundos na TV"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleGoogleCastPlayPause}
              className="w-12 h-12 rounded-full bg-white text-[#090909] flex items-center justify-center shadow-lg cursor-pointer active:scale-95 transition"
              aria-label={castState.playerState === 'paused' ? 'Reproduzir na TV' : 'Pausar na TV'}
            >
              {castState.playerState === 'paused' ? (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              ) : (
                <Pause className="w-5 h-5 fill-current" />
              )}
            </button>
            <button
              type="button"
              onClick={() => seekGoogleCastTo(castState.currentTime + 10)}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 text-white flex items-center justify-center cursor-pointer active:scale-95 transition"
              aria-label="Avançar 10 segundos na TV"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleGoogleCastMute}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 text-white flex items-center justify-center cursor-pointer active:scale-95 transition"
              aria-label={castState.isMuted ? 'Ativar som na TV' : 'Silenciar TV'}
            >
              {castState.isMuted ? (
                <VolumeX className="w-4 h-4 text-[#ff6b76]" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void handlePrimaryCast()}
          disabled={busy || !castable}
          className="w-full h-12 rounded-2xl bg-white text-[#090909] font-semibold text-[14px] flex items-center justify-center gap-2.5 shadow-lg cursor-pointer active:scale-[0.98] transition disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {busy ? <Loader2 className="w-4.5 h-4.5 animate-spin" /> : <Cast className="w-4.5 h-4.5" />}
          <span>{busy ? 'Procurando dispositivos...' : 'Transmitir'}</span>
        </button>
      )}

      {caps.hasNativeAndroid && (
        <button
          type="button"
          onClick={() => {
            openCastSettingsNative();
            setFeedback({
              kind: 'info',
              text: 'Abrindo configurações de Transmissão / Espelhamento do Android.',
            });
          }}
          className="w-full min-h-[44px] px-3.5 rounded-xl player-glass-card text-left flex items-center gap-2.5 cursor-pointer active:scale-[0.98] transition"
        >
          <Smartphone className="w-4 h-4 text-[var(--nuvio-accent)] shrink-0" />
          <div className="min-w-0">
            <div className="text-[12.5px] font-semibold text-white truncate">Espelhar tela</div>
            <div className="text-[10.5px] text-white/60 truncate">Configurações Cast do Android</div>
          </div>
        </button>
      )}

      {feedback && (
        <div
          className={`px-3.5 py-2.5 rounded-xl text-[12px] border leading-relaxed ${
            feedback.kind === 'ok'
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-200'
              : feedback.kind === 'error'
                ? 'bg-red-500/12 border-red-500/30 text-red-200'
                : 'bg-white/8 border-white/12 text-white/85'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <p className="text-[11px] text-white/50 text-center leading-relaxed px-2">
        Certifique-se de que seu celular e a TV estejam conectados na mesma rede Wi-Fi.
      </p>
    </div>
  );
};
