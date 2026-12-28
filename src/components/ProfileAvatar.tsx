import React, { useEffect, useState } from 'react';
import { resolveProfileAvatarUrl } from '../data/profileAvatars';
import { NuvioProfile } from '../types/nuvio';

interface ProfileAvatarProps {
  profile: Pick<NuvioProfile, 'name' | 'initials' | 'avatarColorHex' | 'avatarUrl'>;
  fallbackImageUrl?: string;
  className?: string;
  textClassName?: string;
  style?: React.CSSProperties;
  gradientBackground?: boolean;
  children?: React.ReactNode;
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({
  profile,
  fallbackImageUrl,
  className = '',
  textClassName = '',
  style,
  gradientBackground = false,
  children,
}) => {
  const resolvedSrc = resolveProfileAvatarUrl(profile.avatarUrl) ?? fallbackImageUrl;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  const showImage = Boolean(resolvedSrc && !imgFailed);

  return (
    <div
      className={`relative overflow-hidden flex items-center justify-center font-bold text-white select-none ${className}`}
      style={{
        background: showImage
          ? '#171717'
          : gradientBackground
            ? `linear-gradient(135deg, ${profile.avatarColorHex} 0%, #171717 140%)`
            : profile.avatarColorHex,
        ...style,
      }}
    >
      {showImage ? (
        <img
          src={resolvedSrc}
          alt={profile.name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span className={textClassName}>{profile.initials}</span>
      )}
      {children}
    </div>
  );
};
