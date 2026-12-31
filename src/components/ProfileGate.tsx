import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Cloud, ImagePlus, Link2, Loader2, Lock, LogIn, LogOut, Plus, Search, Trash2, X } from 'lucide-react';
import type { User } from '../services/firebase';
import {
  ANIME_CHARACTER_AVATARS,
  type AnimeCharacterAvatar,
  cropImageFileToDataUrl,
  searchAnimeCharacterAvatars,
} from '../data/profileAvatars';
import { MetaPreview, NuvioProfile, ThemeId } from '../types/nuvio';
import { PinUnlockModal } from './PinUnlockModal';
import { ProfileAvatar } from './ProfileAvatar';

interface ProfileSwitcherModalProps {
  profiles: NuvioProfile[];
  activeProfile: NuvioProfile;
  animeSuggestions?: MetaPreview[];
  cloudUser: User | null;
  cloudSyncing: boolean;
  onSignInCloud: () => void;
  onSignOutCloud: () => void;
  onClose: () => void;
  onSelect: (profile: NuvioProfile) => void;
  onPrepareProfile?: (profile: NuvioProfile) => void;
  onStartReveal?: () => void;
  mode?: 'switch' | 'launch';
  onSaveProfile: (input: {
    id?: number;
    name: string;
    avatarColorHex: string;
    avatarUrl?: string;
    themeId: ThemeId;
    pin?: string;
    tag?: string;
  }) => void;
  onDeleteProfile: (profileId: number) => void;
}

const AVATAR_COLORS = ['#E52338', '#3B82F6', '#10B981', '#8B5CF6', '#E8C15D', '#D98B5F'];

export const ProfileSwitcherModal: React.FC<ProfileSwitcherModalProps> = ({
  profiles,
  activeProfile,
  animeSuggestions = [],
  cloudUser,
  cloudSyncing,
  onSignInCloud,
  onSignOutCloud,
  onClose,
  onSelect,
  onPrepareProfile,
  onStartReveal,
  mode = 'switch',
  onSaveProfile,
  onDeleteProfile,
}) => {
  const [manageMode, setManageMode] = useState(false);
  const [pinRequest, setPinRequest] = useState<{
    profile: NuvioProfile;
    reason: 'enter' | 'edit' | 'delete';
  } | null>(null);
  const [enteringProfile, setEnteringProfile] = useState<NuvioProfile | null>(null);
  const [launchPhase, setLaunchPhase] = useState<'idle' | 'spotlight' | 'exiting'>('idle');
  const [closingSwitch, setClosingSwitch] = useState(false);

  const [editing, setEditing] = useState<NuvioProfile | 'new' | null>(null);
  const [formName, setFormName] = useState('');
  const [formColor, setFormColor] = useState('#E52338');
  const [formAvatarUrl, setFormAvatarUrl] = useState<string>('');
  const [showCustomUrlInput, setShowCustomUrlInput] = useState(false);
  const [avatarUploadError, setAvatarUploadError] = useState('');
  const [formPin, setFormPin] = useState('');
  const [formPinError, setFormPinError] = useState('');
  const [formTag, setFormTag] = useState('');
  const [charQuery, setCharQuery] = useState('');
  const [charResults, setCharResults] = useState<AnimeCharacterAvatar[]>(ANIME_CHARACTER_AVATARS);
  const [charSearching, setCharSearching] = useState(false);
  const [charSearchError, setCharSearchError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
      timersRef.current = [];
    };
  }, []);

  // Busca personagens no repositório AniList com debounce ao digitar
  useEffect(() => {
    if (!editing) return;
    const clean = charQuery.trim();
    if (clean.length < 2) {
      setCharResults(ANIME_CHARACTER_AVATARS);
      setCharSearching(false);
      setCharSearchError('');
      return;
    }

    const q = clean.toLowerCase();
    const localMatches = ANIME_CHARACTER_AVATARS.filter(
      (c) => c.name.toLowerCase().includes(q) || c.anime.toLowerCase().includes(q),
    );
    setCharResults(localMatches);
    setCharSearchError('');

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setCharSearching(true);
      try {
        const remote = await searchAnimeCharacterAvatars(clean, controller.signal);
        if (!controller.signal.aborted) {
          const seen = new Set<string>();
          const merged: AnimeCharacterAvatar[] = [];
          for (const item of [...localMatches, ...remote]) {
            if (seen.has(item.imageUrl)) continue;
            seen.add(item.imageUrl);
            merged.push(item);
          }
          setCharResults(merged);
          if (merged.length === 0) {
            setCharSearchError(`Nenhum personagem encontrado para "${clean}".`);
          }
        }
      } catch {
        if (!controller.signal.aborted && localMatches.length === 0) {
          setCharSearchError('Não foi possível buscar personagens agora.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setCharSearching(false);
        }
      }
    }, 320);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [charQuery, editing]);

  const animeCoverOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ id: string; name: string; poster: string }> = [];
    for (const item of animeSuggestions) {
      if (!item.poster || !item.poster.startsWith('https://')) continue;
      if (seen.has(item.poster)) continue;
      seen.add(item.poster);
      list.push({ id: item.id, name: item.name, poster: item.poster });
      if (list.length >= 12) break;
    }
    return list;
  }, [animeSuggestions]);

  const previewInitials = useMemo(() => {
    const clean = formName.trim() || 'P';
    return (
      clean
        .split(/\s+/)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('')
        .slice(0, 2) || 'P'
    );
  }, [formName]);

  const openEditor = (target: NuvioProfile | 'new') => {
    setEditing(target);
    setAvatarUploadError('');
    setFormPinError('');
    setCharQuery('');
    setCharResults(ANIME_CHARACTER_AVATARS);
    setCharSearchError('');
    if (target === 'new') {
      const nextChar = ANIME_CHARACTER_AVATARS[profiles.length % ANIME_CHARACTER_AVATARS.length];
      setFormName('');
      setFormColor(nextChar?.accentHex ?? AVATAR_COLORS[profiles.length % AVATAR_COLORS.length]);
      setFormAvatarUrl(nextChar?.imageUrl ?? '');
      setShowCustomUrlInput(false);
      setFormPin('');
      setFormTag('Perfil personalizado');
    } else {
      const cleanExistingUrl =
        target.avatarUrl && !target.avatarUrl.startsWith('preset:') ? target.avatarUrl : '';
      setFormName(target.name);
      setFormColor(target.avatarColorHex);
      setFormAvatarUrl(cleanExistingUrl);
      setShowCustomUrlInput(false);
      setFormPin(target.pin ?? '');
      setFormTag(target.tag ?? '');
    }
  };

  const beginProfileEntry = (profile: NuvioProfile) => {
    if (launchPhase !== 'idle' || closingSwitch) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      onPrepareProfile?.(profile);
      onStartReveal?.();
      onSelect(profile);
      onClose();
      return;
    }

    setEnteringProfile(profile);
    setLaunchPhase('spotlight');
    onPrepareProfile?.(profile);

    const revealTimer = window.setTimeout(() => {
      setLaunchPhase('exiting');
      onStartReveal?.();
    }, 2600);

    const finishTimer = window.setTimeout(() => {
      onSelect(profile);
      onClose();
    }, 3000);

    timersRef.current.push(revealTimer, finishTimer);
  };

  const handleCloseSwitch = () => {
    if (launchPhase !== 'idle' || closingSwitch) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || mode !== 'switch') {
      onClose();
      return;
    }
    setClosingSwitch(true);
    const t = window.setTimeout(() => {
      onClose();
    }, 240);
    timersRef.current.push(t);
  };

  const handleTileClick = (profile: NuvioProfile) => {
    if (launchPhase !== 'idle' || closingSwitch) return;
    const hasValidPin = Boolean(profile.pin && /^\d{4}$/.test(profile.pin));
    if (manageMode) {
      if (hasValidPin) {
        setPinRequest({ profile, reason: 'edit' });
        return;
      }
      openEditor(profile);
      return;
    }
    if (hasValidPin) {
      setPinRequest({ profile, reason: 'enter' });
      return;
    }
    beginProfileEntry(profile);
  };

  const handlePinSuccess = () => {
    if (!pinRequest) return;
    const { profile, reason } = pinRequest;
    setPinRequest(null);
    if (reason === 'edit') {
      openEditor(profile);
      return;
    }
    if (reason === 'delete') {
      onDeleteProfile(profile.id);
      return;
    }
    beginProfileEntry(profile);
  };

  const handleUploadAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarUploadError('');
    try {
      const dataUrl = await cropImageFileToDataUrl(file, 160);
      setFormAvatarUrl(dataUrl);
      setShowCustomUrlInput(false);
    } catch (err) {
      setAvatarUploadError(
        err instanceof Error ? err.message : 'Não foi possível carregar a imagem.',
      );
    }
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    const digitsOnly = formPin.replace(/\D/g, '');
    if (digitsOnly.length > 0 && digitsOnly.length !== 4) {
      setFormPinError('O PIN deve ter exatamente 4 dígitos numéricos.');
      return;
    }
    setFormPinError('');
    onSaveProfile({
      id: editing && editing !== 'new' ? editing.id : undefined,
      name: formName.trim(),
      avatarColorHex: formColor,
      avatarUrl: formAvatarUrl.trim() || undefined,
      themeId: 'crimson',
      pin: digitsOnly.length === 4 ? digitsOnly : undefined,
      tag: formTag.trim() || undefined,
    });
    setEditing(null);
  };

  const containerAnimClass =
    launchPhase === 'exiting' || closingSwitch
      ? 'animix-gate-curtain-exit'
      : mode === 'switch'
        ? 'animix-gate-switch-in'
        : '';

  return (
    <div
      data-testid="profile-gate"
      className={`fixed inset-0 z-[70] bg-[#090909] flex flex-col justify-between px-5 sm:px-6 pt-[calc(1rem+var(--safe-top))] pb-[calc(1.5rem+var(--safe-bottom))] sm:py-8 overflow-y-auto ${containerAnimClass}`}
    >
      {/* Brilho radial animado dentro do fundo opaco #090909 para nunca vazar a tela inicial */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 animix-gate-glow"
        style={{
          background: enteringProfile
            ? 'radial-gradient(70% 45% at 50% 45%, rgba(229,35,56,0.24) 0%, rgba(9,9,9,0) 72%)'
            : 'radial-gradient(80% 50% at 50% 0%, rgba(229,35,56,0.22) 0%, rgba(9,9,9,0) 70%)',
        }}
      />

      {/* Topo */}
      <div
        className={`relative z-10 max-w-3xl w-full mx-auto flex items-center justify-between ${
          mode === 'launch' && !enteringProfile ? 'animix-gate-top' : ''
        }`}
      >
        <div className="flex items-center">
          <img
            src="/assets/brand/animix-logo.png"
            alt="Animix"
            className="h-8 sm:h-9 w-auto object-contain drop-shadow-[0_2px_12px_rgba(0,0,0,0.75)]"
          />
        </div>
        {!enteringProfile ? (
          <button
            type="button"
            onClick={() => setManageMode((v) => !v)}
            className="text-[13px] font-medium text-[#A3A3A8] hover:text-white transition cursor-pointer"
          >
            {manageMode ? 'Concluir' : 'Gerenciar'}
          </button>
        ) : (
          <div className="w-16" aria-hidden="true" />
        )}
      </div>

      {enteringProfile ? (
        /* Animação cinematográfica de entrada no perfil */
        <div
          data-testid="profile-launch-spotlight"
          className="relative z-10 my-auto py-10 max-w-md w-full mx-auto flex flex-col items-center text-center"
        >
          <div className="relative flex items-center justify-center">
            <div
              aria-hidden="true"
              className="absolute -inset-4 rounded-[32px] border border-[var(--nuvio-accent)]/60 animix-profile-ring"
              style={{
                boxShadow: '0 0 42px rgba(229,35,56,0.45)',
              }}
            />
            <div className="animix-profile-spotlight">
              <ProfileAvatar
                profile={enteringProfile}
                gradientBackground
                className="w-[124px] h-[124px] sm:w-[140px] sm:h-[140px] rounded-3xl shadow-2xl"
                textClassName="text-5xl font-bold"
                style={{
                  boxShadow:
                    '0 0 0 3px rgba(255,255,255,0.92), 0 22px 54px rgba(0,0,0,0.72), 0 0 36px rgba(229,35,56,0.32)',
                }}
              />
            </div>
          </div>

          <div className="mt-6 animix-gate-heading">
            <h2 className="font-display text-[24px] sm:text-[28px] font-bold text-white tracking-tight">
              Bem-vindo, {enteringProfile.name}
            </h2>
            <p className="text-[13px] text-[#A3A3A8] mt-1">
              {enteringProfile.tag || 'Preparando seu catálogo...'}
            </p>
          </div>

          <div
            aria-hidden="true"
            className="mt-5 w-36 h-[3.5px] rounded-full bg-white/10 overflow-hidden animix-gate-actions"
          >
            <div
              className="h-full w-full rounded-full animix-profile-progress"
              style={{
                background:
                  'linear-gradient(90deg, rgba(229,35,56,0.85) 0%, #e52338 55%, #ff707b 100%)',
                boxShadow: '0 0 12px rgba(229,35,56,0.55)',
              }}
            />
          </div>
        </div>
      ) : (
        /* Centro: Quem está assistindo? */
        <div className="relative z-10 my-auto py-10 max-w-2xl w-full mx-auto">
          <div className={mode === 'launch' ? 'animix-gate-heading' : ''}>
            <h1 className="font-display text-[28px] sm:text-[36px] font-bold text-white text-center tracking-tight">
              Quem está assistindo?
            </h1>
            <p className="text-[13px] sm:text-[14px] text-[#A3A3A8] text-center mt-2 mb-10">
              {mode === 'launch'
                ? 'Escolha seu perfil para entrar no Animix.'
                : 'Listas, progresso e recomendações separados por perfil.'}
            </p>
          </div>

          <div
            className={`grid gap-6 justify-items-center mx-auto ${
              profiles.length === 1
                ? 'grid-cols-1 max-w-[160px]'
                : profiles.length === 2
                  ? 'grid-cols-2 max-w-[300px]'
                  : profiles.length === 3
                    ? 'grid-cols-2 sm:grid-cols-3 max-w-[320px] sm:max-w-[460px]'
                    : 'grid-cols-2 sm:grid-cols-4 max-w-[320px] sm:max-w-none'
            }`}
          >
            {profiles.map((pr, idx) => {
              const isActive = pr.id === activeProfile.id;
              return (
                <div
                  key={pr.id}
                  className={`relative flex flex-col items-center ${
                    mode === 'launch' ? 'animix-gate-card' : ''
                  }`}
                  style={mode === 'launch' ? { animationDelay: `${95 + idx * 55}ms` } : undefined}
                >
                  {manageMode && profiles.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (pr.pin && /^\d{4}$/.test(pr.pin)) {
                          setPinRequest({ profile: pr, reason: 'delete' });
                          return;
                        }
                        onDeleteProfile(pr.id);
                      }}
                      className="absolute -top-2 -right-2 z-20 w-7 h-7 rounded-full bg-[#242428] border border-white/20 text-[#FF4D5A] hover:bg-[#FF4D5A] hover:text-white flex items-center justify-center shadow-lg transition cursor-pointer"
                      title={`Excluir ${pr.name}`}
                      aria-label={`Excluir ${pr.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleTileClick(pr)}
                    className="flex flex-col items-center gap-3 cursor-pointer group focus:outline-none active:scale-95 transition-transform duration-150"
                  >
                    <ProfileAvatar
                      profile={pr}
                      gradientBackground
                      className="w-[112px] h-[112px] sm:w-[128px] sm:h-[128px] rounded-2xl transition duration-200 group-hover:scale-105 shadow-2xl"
                      textClassName="text-4xl sm:text-5xl font-bold"
                      style={{
                        boxShadow: isActive
                          ? '0 0 0 2.5px #FFFFFF, 0 18px 40px rgba(0,0,0,0.6)'
                          : 'inset 0 0 0 1px rgba(255,255,255,0.14), 0 14px 32px rgba(0,0,0,0.5)',
                      }}
                    >
                      {pr.pin && (
                        <span className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-black/70 border border-white/15 flex items-center justify-center text-white/95">
                          <Lock className="w-3 h-3" />
                        </span>
                      )}
                      {manageMode && (
                        <span className="absolute inset-0 rounded-2xl bg-black/65 flex items-center justify-center text-[13px] font-semibold text-white">
                          Editar
                        </span>
                      )}
                    </ProfileAvatar>
                    <div className="text-center">
                      <div
                        className={`text-[14px] font-medium transition ${
                          isActive ? 'text-white' : 'text-[#A3A3A8] group-hover:text-white'
                        }`}
                      >
                        {pr.name}
                      </div>
                      {pr.tag && (
                        <div className="text-[11px] text-[#6E6E73] mt-0.5 max-w-[130px] truncate">
                          {pr.tag}
                        </div>
                      )}
                    </div>
                  </button>
                </div>
              );
            })}
          </div>

          <div
            className={`flex flex-wrap items-center justify-center gap-3 mt-10 ${
              mode === 'launch' ? 'animix-gate-actions' : ''
            }`}
          >
            <button
              type="button"
              onClick={() => openEditor('new')}
              className="px-5 py-2.5 rounded-full bg-[#171717] border border-white/12 text-[13px] font-medium text-white/90 hover:border-white/25 transition inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Adicionar perfil
            </button>

            {cloudUser ? (
              <button
                type="button"
                onClick={onSignOutCloud}
                className="px-4 py-2.5 rounded-full bg-[#171717] border border-white/12 text-[12.5px] font-medium text-white/90 hover:border-white/25 transition inline-flex items-center gap-2 cursor-pointer"
              >
                <Cloud className="w-4 h-4 text-[#22c55e]" />
                <span className="max-w-[160px] truncate">{cloudUser.email}</span>
                <LogOut className="w-3.5 h-3.5 text-[#A3A3A8]" />
              </button>
            ) : (
              <button
                type="button"
                disabled={cloudSyncing}
                onClick={onSignInCloud}
                className="px-5 py-2.5 rounded-full text-[13px] font-semibold text-white transition inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                <LogIn className="w-4 h-4" />
                Entrar com Google
              </button>
            )}
          </div>
        </div>
      )}

      {/* Rodapé */}
      <div
        className={`relative z-10 max-w-xs w-full mx-auto min-h-[44px] flex items-center justify-center ${
          mode === 'launch' && !enteringProfile ? 'animix-gate-actions' : ''
        }`}
      >
        {enteringProfile ? (
          <span className="text-[11.5px] text-[#6E6E73]" aria-hidden="true" />
        ) : mode === 'switch' ? (
          <button
            type="button"
            onClick={handleCloseSwitch}
            className="w-full h-11 rounded-xl bg-[#171717] border border-white/10 text-[13px] font-medium text-white hover:border-white/25 transition cursor-pointer"
          >
            Voltar ao app
          </button>
        ) : (
          <span className="text-[11.5px] text-[#6E6E73]">
            Toque em um perfil para continuar
          </span>
        )}
      </div>

      {/* Tela de desbloqueio por PIN (4 dígitos) inspirada na imagem de referência */}
      {pinRequest && (
        <PinUnlockModal
          profile={pinRequest.profile}
          reason={pinRequest.reason}
          onSuccess={handlePinSuccess}
          onCancel={() => setPinRequest(null)}
        />
      )}

      {/* Editor de Perfil */}
      {editing && (
        <div className="fixed inset-0 z-[75] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-5">
          <form
            onSubmit={handleSaveEditor}
            className="w-full max-w-[440px] max-h-[90vh] overflow-y-auto rounded-3xl bg-[#171717] border border-white/15 p-5 sm:p-6 animate-nuvio-sheet shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-semibold text-white">
                {editing === 'new' ? 'Novo perfil' : `Editar ${editing.name}`}
              </h2>
              {editing !== 'new' && profiles.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteProfile(editing.id);
                    setEditing(null);
                  }}
                  className="text-[#FF4D5A] hover:opacity-80 inline-flex items-center gap-1 text-[12px] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Excluir
                </button>
              )}
            </div>

            {/* Prévia do avatar + ações rápidas de imagem */}
            <div className="flex items-center gap-4 p-3 rounded-2xl bg-black/35 border border-white/10">
              <ProfileAvatar
                profile={{
                  name: formName.trim() || 'Perfil',
                  initials: previewInitials,
                  avatarColorHex: formColor,
                  avatarUrl: formAvatarUrl.trim() || undefined,
                }}
                gradientBackground
                className="w-18 h-18 rounded-2xl shrink-0 ring-1 ring-white/20 shadow-lg"
                textClassName="text-2xl font-bold"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="text-[12.5px] font-medium text-white">Imagem do perfil</div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-7 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11.5px] font-medium text-white inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    Enviar foto
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCustomUrlInput((v) => !v)}
                    className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                      showCustomUrlInput
                        ? 'bg-[var(--nuvio-accent-soft)] text-white border border-[var(--nuvio-accent)]'
                        : 'bg-white/10 hover:bg-white/15 text-white'
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Link
                  </button>
                  {formAvatarUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormAvatarUrl('');
                        setShowCustomUrlInput(false);
                      }}
                      className="h-7 px-2 rounded-lg bg-white/[0.06] hover:bg-white/12 text-[11px] text-[#A3A3A8] hover:text-white inline-flex items-center gap-1 transition cursor-pointer"
                      title="Usar apenas iniciais"
                    >
                      <X className="w-3 h-3" />
                      Remover
                    </button>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadAvatarFile}
                  className="hidden"
                />
              </div>
            </div>

            {avatarUploadError && (
              <p className="text-[11.5px] text-[#FF4D5A]">{avatarUploadError}</p>
            )}

            {showCustomUrlInput && (
              <div>
                <label className="text-[11.5px] text-[#A3A3A8] block mb-1">
                  URL da imagem (HTTPS)
                </label>
                <input
                  type="url"
                  value={formAvatarUrl.startsWith('http') ? formAvatarUrl : ''}
                  onChange={(e) => setFormAvatarUrl(e.target.value)}
                  placeholder="https://exemplo.com/avatar.jpg"
                  className="w-full h-9 px-3 rounded-xl bg-black/50 border border-white/12 text-[12.5px] text-white outline-none focus:border-[var(--nuvio-accent)]"
                />
              </div>
            )}

            {/* Repositório de Personagens de Anime */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[12px] font-medium text-[#A3A3A8]">
                  Personagens de anime
                </label>
                <span className="text-[10.5px] text-[#6E6E73]">
                  {charSearching ? 'Buscando...' : `${charResults.length} opções`}
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#6E6E73] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={charQuery}
                  onChange={(e) => setCharQuery(e.target.value)}
                  placeholder="Buscar personagem ou anime (Gojo, Luffy, Frieren...)"
                  className="w-full h-9 pl-8 pr-8 rounded-xl bg-black/50 border border-white/12 text-[12.5px] text-white placeholder-[#6E6E73] outline-none focus:border-[var(--nuvio-accent)]"
                />
                {charSearching ? (
                  <Loader2 className="w-3.5 h-3.5 text-[var(--nuvio-accent)] animate-spin absolute right-2.5 top-1/2 -translate-y-1/2" />
                ) : charQuery ? (
                  <button
                    type="button"
                    onClick={() => setCharQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded text-[#8E8E93] hover:text-white flex items-center justify-center cursor-pointer"
                    aria-label="Limpar busca de personagem"
                  >
                    <X className="w-3 h-3" />
                  </button>
                ) : null}
              </div>

              {charSearchError && charResults.length === 0 ? (
                <div className="py-5 text-center text-[12px] text-[#8E8E93] rounded-xl bg-black/30 border border-white/8">
                  {charSearchError}
                </div>
              ) : (
                <div className="max-h-[210px] overflow-y-auto pr-1 scrollbar-thin grid grid-cols-4 sm:grid-cols-5 gap-2 p-1">
                  {charQuery.trim().length < 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormAvatarUrl('');
                        setShowCustomUrlInput(false);
                      }}
                      title="Usar iniciais e cor"
                      aria-label="Usar iniciais e cor"
                      className={`aspect-square rounded-xl flex flex-col items-center justify-center text-[13px] font-bold text-white transition cursor-pointer ${
                        !formAvatarUrl
                          ? 'ring-2 ring-white ring-offset-2 ring-offset-[#171717] scale-[1.03]'
                          : 'opacity-80 hover:opacity-100 ring-1 ring-white/15'
                      }`}
                      style={{
                        background: `linear-gradient(135deg, ${formColor} 0%, #171717 140%)`,
                      }}
                    >
                      <span>{previewInitials}</span>
                      <span className="text-[8.5px] font-medium text-white/75 mt-0.5">Iniciais</span>
                    </button>
                  )}

                  {charResults.map((character) => {
                    const selected = formAvatarUrl === character.imageUrl;
                    return (
                      <button
                        key={character.id}
                        type="button"
                        onClick={() => {
                          setFormAvatarUrl(character.imageUrl);
                          setFormColor(character.accentHex);
                          setShowCustomUrlInput(false);
                        }}
                        title={`${character.name} · ${character.anime}`}
                        aria-label={`${character.name} de ${character.anime}`}
                        className={`group relative aspect-square rounded-xl overflow-hidden bg-[#111114] transition cursor-pointer ${
                          selected
                            ? 'ring-2 ring-white ring-offset-2 ring-offset-[#171717] scale-[1.03]'
                            : 'opacity-85 hover:opacity-100 ring-1 ring-white/10'
                        }`}
                      >
                        <img
                          src={character.imageUrl}
                          alt={character.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                        <span className="absolute inset-x-0 bottom-0 px-1 py-0.5 text-[8.5px] leading-tight font-medium text-white bg-gradient-to-t from-black/90 via-black/50 to-transparent truncate opacity-95">
                          {character.name.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Capas do catálogo de animes (opcional) */}
            {animeCoverOptions.length > 0 && (
              <div>
                <label className="text-[12px] text-[#A3A3A8] block mb-2">
                  Capas de animes
                </label>
                <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
                  {animeCoverOptions.map((item) => {
                    const selected = formAvatarUrl === item.poster;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setFormAvatarUrl(item.poster);
                          setShowCustomUrlInput(false);
                        }}
                        title={item.name}
                        aria-label={`Usar capa de ${item.name}`}
                        className={`w-12 h-12 rounded-xl overflow-hidden shrink-0 transition cursor-pointer ${
                          selected
                            ? 'ring-2 ring-white ring-offset-2 ring-offset-[#171717] scale-105'
                            : 'opacity-75 hover:opacity-100 ring-1 ring-white/10'
                        }`}
                      >
                        <img
                          src={item.poster}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="text-[12px] text-[#A3A3A8] block mb-1.5">Nome</label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Ex.: Otaku, Dublado, Kids..."
                className="w-full h-11 px-3.5 rounded-xl bg-black/50 border border-white/12 text-[14px] text-white outline-none focus:border-[var(--nuvio-accent)]"
              />
            </div>

            <div>
              <label className="text-[12px] text-[#A3A3A8] block mb-1.5">Cor do perfil</label>
              <div className="flex gap-2.5">
                {AVATAR_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setFormColor(hex)}
                    className={`w-7 h-7 rounded-full transition cursor-pointer ${
                      formColor === hex ? 'ring-2 ring-white ring-offset-2 ring-offset-[#171717] scale-110' : 'opacity-70 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[#A3A3A8] block mb-1.5">
                  PIN de bloqueio (4 dígitos)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  value={formPin}
                  onChange={(e) => {
                    const clean = e.target.value.replace(/\D/g, '').slice(0, 4);
                    setFormPin(clean);
                    setFormPinError('');
                  }}
                  placeholder="Ex.: 1234 (opcional)"
                  className={`w-full h-10 px-3 rounded-xl bg-black/50 border text-[13px] text-white tracking-[0.25em] outline-none ${
                    formPinError
                      ? 'border-[#FF4D5A]'
                      : 'border-white/12 focus:border-[var(--nuvio-accent)]'
                  }`}
                />
                {formPinError ? (
                  <p className="text-[11px] text-[#FF4D5A] mt-1">{formPinError}</p>
                ) : (
                  <p className="text-[10.5px] text-[#6E6E73] mt-1">
                    {formPin.length === 4
                      ? 'Bloqueio ativo (4 dígitos).'
                      : 'Deixe vazio para sem bloqueio.'}
                  </p>
                )}
              </div>

              <div>
                <label className="text-[12px] text-[#A3A3A8] block mb-1.5">Descrição curta</label>
                <input
                  type="text"
                  value={formTag}
                  onChange={(e) => setFormTag(e.target.value)}
                  placeholder="Ex.: LEG PT-BR"
                  className="w-full h-10 px-3.5 rounded-xl bg-black/50 border border-white/12 text-[13px] text-white outline-none"
                />
              </div>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="flex-1 h-11 rounded-xl bg-white/10 text-[13px] font-medium text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rounded-xl text-[13px] font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
