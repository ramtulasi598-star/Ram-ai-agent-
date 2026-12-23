import { GoogleSignInButton } from './GoogleSignInButton.tsx';
import { RamOrb } from './RamOrb.tsx';

interface LoginScreenProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  error: string | null;
}

export function LoginScreen({ onSignIn, isSigningIn, error }: LoginScreenProps) {
  return (
    <div className="min-h-screen w-screen flex items-center justify-center bg-[#F6F8FC] dark:bg-[#060B18] px-6 py-12 relative overflow-hidden">
      {/* Subtle midnight radial lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_60%_45%_at_50%_20%,rgba(59,130,246,0.14),transparent_70%),radial-gradient(ellipse_50%_40%_at_75%_80%,rgba(139,92,246,0.14),transparent_70%)]"
      />

      <div className="relative max-w-sm w-full rounded-3xl bg-white/95 dark:bg-[#0D1528]/90 backdrop-blur-xl border border-slate-200/80 dark:border-[#94A3D6]/15 p-8 text-center space-y-6 shadow-2xl shadow-blue-950/10 dark:shadow-black/50">
        <div className="flex flex-col items-center gap-5">
          <RamOrb state={isSigningIn ? 'thinking' : 'idle'} size="md" />
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#0F172A] dark:text-[#EEF2FF]">
              RAM
            </h1>
            <p className="text-sm text-[#3B82F6] dark:text-[#7DB8FF] font-medium mt-1">
              Your Personal AI Agent
            </p>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-[#52607A] dark:text-[#A5B4D4]">
          Voice, reasoning, memory, and your connected AI models—all inside one calm space. Sign in with your Google account to begin.
        </p>

        <div className="flex justify-center pt-1">
          <GoogleSignInButton onClick={onSignIn} disabled={isSigningIn} />
        </div>

        {error && (
          <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 rounded-xl px-3.5 py-2.5 border border-red-200 dark:border-red-900/50">
            {error}
          </p>
        )}

        <p className="text-[11px] leading-relaxed text-[#64748B] dark:text-[#7B8EB5]">
          Used only for sign-in identity. RAM does not read or send your Gmail messages.
        </p>
      </div>
    </div>
  );
}
