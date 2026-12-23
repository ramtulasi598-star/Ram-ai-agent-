import React from 'react';

export type RamOrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'muted' | 'error';

interface RamOrbProps {
  state?: RamOrbState;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Normalized live audio level 0..1 */
  level?: number;
  className?: string;
  onClick?: () => void;
  ariaLabel?: string;
}

const SIZE_MAP = {
  sm: 'w-14 h-14',
  md: 'w-24 h-24',
  lg: 'w-36 h-36',
  xl: 'w-48 h-48 sm:w-56 sm:h-56',
} as const;

export function RamOrb({
  state = 'idle',
  size = 'lg',
  level = 0,
  className = '',
  onClick,
  ariaLabel = 'RAM AI Orb',
}: RamOrbProps) {
  const clamped = Math.max(0, Math.min(1, level));
  const dynamicScale =
    state === 'speaking'
      ? 1 + clamped * 0.16
      : state === 'listening'
      ? 1 + clamped * 0.12
      : state === 'thinking'
      ? 1.03
      : 1;

  const haloClass =
    state === 'error'
      ? 'from-red-500/40 via-rose-500/25 to-transparent'
      : state === 'muted'
      ? 'from-slate-400/25 via-slate-500/15 to-transparent'
      : state === 'speaking'
      ? 'from-[#3B82F6]/55 via-[#8B5CF6]/45 to-transparent'
      : state === 'listening'
      ? 'from-[#4F9DFF]/50 via-[#6366F1]/40 to-transparent'
      : state === 'thinking'
      ? 'from-[#8B5CF6]/50 via-[#3B82F6]/40 to-transparent'
      : 'from-[#3B82F6]/35 via-[#7C3AED]/30 to-transparent';

  const coreGradient =
    state === 'error'
      ? 'radial-gradient(circle at 32% 28%, #FDA4AF 0%, #E11D48 45%, #1E1B2E 100%)'
      : state === 'muted'
      ? 'radial-gradient(circle at 32% 28%, #CBD5E1 0%, #475569 48%, #0F172A 100%)'
      : state === 'speaking'
      ? 'radial-gradient(circle at 32% 26%, #E0F2FE 0%, #3B82F6 36%, #7C3AED 72%, #0B1224 100%)'
      : state === 'thinking'
      ? 'radial-gradient(circle at 35% 28%, #DDD6FE 0%, #7C3AED 40%, #2563EB 74%, #0B1224 100%)'
      : state === 'listening'
      ? 'radial-gradient(circle at 30% 28%, #BAE6FD 0%, #2563EB 40%, #6D28D9 76%, #091124 100%)'
      : 'radial-gradient(circle at 32% 28%, #93C5FD 0%, #2563EB 38%, #6D28D9 76%, #0A1024 100%)';

  const innerContent = (
    <div
      className={`relative flex items-center justify-center select-none ${SIZE_MAP[size]} ${className}`}
    >
      {/* Ambient radial glow */}
      <div
        aria-hidden="true"
        className={`absolute -inset-5 rounded-full bg-radial ${haloClass} blur-2xl ram-orb-breathe pointer-events-none`}
        style={{
          transform: `scale(${dynamicScale})`,
          transition: 'transform 120ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />

      {/* Outer orbital ring */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 rounded-full border border-[#4F9DFF]/35 dark:border-[#60A5FA]/35 ${
          state === 'thinking' || state === 'speaking' ? 'ram-orb-spin-fast' : 'ram-orb-spin'
        } pointer-events-none`}
      >
        <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-[#60A5FA] shadow-[0_0_12px_rgba(96,165,250,0.9)]" />
      </div>

      {/* Counter-rotating violet ring */}
      <div
        aria-hidden="true"
        className="absolute inset-[10%] rounded-full border border-[#8B5CF6]/35 ram-orb-spin-reverse pointer-events-none"
      >
        <span className="absolute -bottom-1 right-1/4 w-1.5 h-1.5 rounded-full bg-[#A78BFA] shadow-[0_0_10px_rgba(167,139,250,0.85)]" />
      </div>

      {/* Reactive sphere core */}
      <div
        className="relative w-[72%] h-[72%] rounded-full shadow-[0_12px_40px_rgba(59,130,246,0.38),inset_0_2px_18px_rgba(255,255,255,0.45)] overflow-hidden"
        style={{
          background: coreGradient,
          transform: `scale(${dynamicScale})`,
          transition: 'transform 110ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* Specular highlight */}
        <div
          aria-hidden="true"
          className="absolute inset-x-[16%] top-[8%] h-[32%] rounded-full bg-white/30 blur-[6px]"
        />
        {/* Subtle inner light core */}
        <div
          aria-hidden="true"
          className="absolute inset-[24%] rounded-full bg-radial from-white/55 via-sky-200/20 to-transparent blur-[4px]"
        />
      </div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        className="cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#4F9DFF] transition-transform active:scale-95"
      >
        {innerContent}
      </button>
    );
  }

  return innerContent;
}
