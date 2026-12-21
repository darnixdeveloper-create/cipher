import React from 'react';

interface AvatarProps {
  username: string;
  color?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
}

const AVATAR_GRADIENTS: Record<string, string> = {
  '#8B5CF6': 'from-violet-500 to-fuchsia-500',
  '#EC4899': 'from-pink-500 to-rose-500',
  '#6366F1': 'from-indigo-500 to-violet-500',
  '#D946EF': 'from-fuchsia-500 to-pink-500',
  '#0EA5E9': 'from-sky-500 to-indigo-500',
  '#10B981': 'from-emerald-500 to-teal-500',
  '#F59E0B': 'from-amber-500 to-orange-500',
  '#F43F5E': 'from-rose-500 to-pink-600',
  '#14B8A6': 'from-teal-500 to-cyan-500',
  '#A855F7': 'from-purple-500 to-pink-500',
};

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-9 w-9 text-[10px]',
  md: 'h-11 w-11 text-[11px]',
  lg: 'h-14 w-14 text-xs',
  xl: 'h-20 w-20 text-sm',
};

export const Avatar: React.FC<AvatarProps> = ({
  username,
  color = '#8B5CF6',
  size = 'md',
  isOnline = false,
}) => {
  const parts = username.split('-');
  const prefix = parts[0] || 'DRX';
  const suffix = parts[1] || '000';
  const gradientClass = AVATAR_GRADIENTS[color] || 'from-violet-500 to-pink-500';

  return (
    <div className="relative shrink-0 select-none">
      <div
        className={`${SIZE_CLASSES[size]} rounded-2xl bg-gradient-to-br ${gradientClass} flex flex-col items-center justify-center font-mono font-semibold text-white shadow-md shadow-violet-950/20 ring-1 ring-white/15`}
        aria-label={`Avatar for ${username}`}
      >
        <span className="leading-none opacity-80 text-[0.72em] tracking-wider">{prefix}</span>
        <span className="leading-tight tracking-tight">{suffix}</span>
      </div>
      {isOnline && (
        <span
          className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#0B101E]"
          aria-label="Online now"
        />
      )}
    </div>
  );
};
