import avatarCrimsonRonin from '../assets/images/avatar_crimson_ronin_1798459485044.jpg';
import avatarKitsuneNeon from '../assets/images/avatar_kitsune_neon_1798459484596.jpg';
import avatarMechaPilot from '../assets/images/avatar_mecha_pilot_1798459484621.jpg';
import avatarArcaneMage from '../assets/images/avatar_arcane_mage_1798459484874.jpg';
import avatarCyberNeko from '../assets/images/avatar_cyber_neko_1798459485028.jpg';
import avatarShadowShinobi from '../assets/images/avatar_shadow_shinobi_1798459485611.jpg';

export interface ProfileAvatarPreset {
  id: string;
  key: string;
  label: string;
  src: string;
  accentHex: string;
}

export const PROFILE_AVATAR_PRESETS: ProfileAvatarPreset[] = [
  {
    id: 'crimson-ronin',
    key: 'preset:crimson-ronin',
    label: 'Ronin Carmesim',
    src: avatarCrimsonRonin,
    accentHex: '#E52338',
  },
  {
    id: 'kitsune-neon',
    key: 'preset:kitsune-neon',
    label: 'Kitsune Neon',
    src: avatarKitsuneNeon,
    accentHex: '#E52338',
  },
  {
    id: 'mecha-pilot',
    key: 'preset:mecha-pilot',
    label: 'Mecha Piloto',
    src: avatarMechaPilot,
    accentHex: '#3B82F6',
  },
  {
    id: 'arcane-mage',
    key: 'preset:arcane-mage',
    label: 'Arcano',
    src: avatarArcaneMage,
    accentHex: '#8B5CF6',
  },
  {
    id: 'cyber-neko',
    key: 'preset:cyber-neko',
    label: 'Cyber Neko',
    src: avatarCyberNeko,
    accentHex: '#10B981',
  },
  {
    id: 'shadow-shinobi',
    key: 'preset:shadow-shinobi',
    label: 'Shinobi',
    src: avatarShadowShinobi,
    accentHex: '#D98B5F',
  },
];

const PRESET_MAP = new Map<string, string>(
  PROFILE_AVATAR_PRESETS.map((p) => [p.key, p.src]),
);

export function resolveProfileAvatarUrl(avatarUrl?: string): string | undefined {
  if (!avatarUrl) return undefined;
  const trimmed = avatarUrl.trim();
  if (!trimmed) return undefined;
  const mapped = PRESET_MAP.get(trimmed);
  if (mapped) return mapped;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  return undefined;
}

export function isCloudSyncableAvatarUrl(avatarUrl?: string): boolean {
  if (!avatarUrl) return false;
  const trimmed = avatarUrl.trim();
  if (!trimmed || trimmed.length > 500) return false;
  return trimmed.startsWith('preset:') || trimmed.startsWith('https://');
}

/**
 * Redimensiona e recorta (1:1) uma imagem enviada pelo usuário para caber
 * com leveza no navegador (160x160 WebP/JPEG).
 */
export function cropImageFileToDataUrl(file: File, size = 160): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Selecione um arquivo de imagem válido.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem não suportado.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Falha ao processar imagem.'));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = Math.max(0, (img.width - side) / 2);
        const sy = Math.max(0, (img.height - side) / 2);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

        const webp = canvas.toDataURL('image/webp', 0.82);
        if (webp.startsWith('data:image/webp')) {
          resolve(webp);
          return;
        }
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
