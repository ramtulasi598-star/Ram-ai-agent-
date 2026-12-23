import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Play, Square } from 'lucide-react';
import type { LanguageStyle, VoiceGender, VoicePersona } from '../types.ts';
import {
  getVoiceProfile,
  getVoicesByGender,
  pickMatchingBrowserVoice,
  type VoiceProfile,
} from '../lib/voiceProfiles.ts';

interface VoiceAgentPickerProps {
  selectedVoice: VoicePersona;
  language: LanguageStyle;
  disabled?: boolean;
  compact?: boolean;
  onSelectVoice: (voice: VoicePersona) => void;
}

export function VoiceAgentPicker({
  selectedVoice,
  language,
  disabled = false,
  compact = false,
  onSelectVoice,
}: VoiceAgentPickerProps) {
  const currentProfile = getVoiceProfile(selectedVoice);
  const [genderTab, setGenderTab] = useState<VoiceGender>(currentProfile.gender);
  const [previewingId, setPreviewingId] = useState<VoicePersona | null>(null);
  const [loadingId, setLoadingId] = useState<VoicePersona | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setGenderTab(getVoiceProfile(selectedVoice).gender);
  }, [selectedVoice]);

  const stopPreview = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPreviewingId(null);
    setLoadingId(null);
  };

  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, []);

  const handlePreview = async (profile: VoiceProfile) => {
    setPreviewError(null);
    if (previewingId === profile.id || loadingId === profile.id) {
      stopPreview();
      return;
    }

    stopPreview();
    setLoadingId(profile.id);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: profile.sampleLine,
          voice: profile.id,
          language,
        }),
        signal: controller.signal,
      });

      const json = (await resp.json()) as { data?: string; mimeType?: string; error?: string };
      if (!resp.ok || !json.data) {
        throw new Error(json.error || 'Could not load voice sample.');
      }

      if (controller.signal.aborted) return;

      const audio = new Audio(`data:${json.mimeType || 'audio/wav'};base64,${json.data}`);
      audioRef.current = audio;
      setLoadingId(null);
      setPreviewingId(profile.id);

      audio.onended = () => {
        setPreviewingId(null);
        audioRef.current = null;
      };
      audio.onerror = () => {
        setPreviewingId(null);
        audioRef.current = null;
        setPreviewError('Audio playback failed on this browser.');
      };
      await audio.play();
    } catch (err) {
      if (controller.signal.aborted) return;
      // Fallback to browser voice synthesis tuned to the selected gender profile
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const synth = window.speechSynthesis;
        const utter = new SpeechSynthesisUtterance(profile.sampleLine);
        const matched = pickMatchingBrowserVoice(synth.getVoices(), language, profile);
        if (matched) {
          utter.voice = matched;
          utter.lang = matched.lang;
        }
        utter.pitch = profile.pitch;
        utter.rate = profile.rate;
        setLoadingId(null);
        setPreviewingId(profile.id);
        utter.onend = () => setPreviewingId(null);
        utter.onerror = () => {
          setPreviewingId(null);
          setPreviewError(err instanceof Error ? err.message : 'Unable to preview voice.');
        };
        synth.speak(utter);
        return;
      }
      setLoadingId(null);
      setPreviewingId(null);
      setPreviewError(err instanceof Error ? err.message : 'Unable to preview voice.');
    }
  };

  const voices = getVoicesByGender(genderTab);

  return (
    <div className="space-y-3">
      {/* Male / Female segmented toggle */}
      <div
        role="tablist"
        aria-label="Voice agent gender"
        className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-[#080F1F]"
      >
        {(
          [
            { id: 'male', label: 'Male Agents', count: getVoicesByGender('male').length },
            { id: 'female', label: 'Female Agents', count: getVoicesByGender('female').length },
          ] as const
        ).map((tab) => {
          const active = genderTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={disabled}
              onClick={() => setGenderTab(tab.id)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                active
                  ? tab.id === 'male'
                    ? 'bg-white dark:bg-[#132242] text-[#2563EB] dark:text-[#60A5FA] shadow-xs'
                    : 'bg-white dark:bg-[#211640] text-[#7C3AED] dark:text-[#A78BFA] shadow-xs'
                  : 'text-slate-600 dark:text-[#8FA4CF] hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          );
        })}
      </div>

      {/* Classic voice profile cards */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5`}>
        {voices.map((profile) => {
          const isSelected = selectedVoice === profile.id;
          const isPreviewing = previewingId === profile.id;
          const isLoading = loadingId === profile.id;
          const isMale = profile.gender === 'male';

          return (
            <div
              key={profile.id}
              className={`p-3 rounded-2xl border transition-all flex items-start justify-between gap-2.5 ${
                isSelected
                  ? isMale
                    ? 'bg-[#EFF6FF]/90 dark:bg-[#102042] border-[#3B82F6] dark:border-[#4F9DFF]/70 shadow-[0_0_0_1px_rgba(79,157,255,0.2)]'
                    : 'bg-[#F5F3FF]/90 dark:bg-[#1D1538] border-[#7C3AED] dark:border-[#A78BFA]/70 shadow-[0_0_0_1px_rgba(167,139,250,0.2)]'
                  : 'bg-slate-50/70 dark:bg-[#091124] border-slate-200/80 dark:border-white/[0.07] hover:border-slate-300 dark:hover:border-white/[0.16]'
              }`}
            >
              <button
                type="button"
                disabled={disabled}
                onClick={() => onSelectVoice(profile.id)}
                className="flex-1 min-w-0 text-left cursor-pointer disabled:opacity-60 space-y-0.5"
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-display text-sm font-semibold text-[#0F172A] dark:text-[#EEF2FF] truncate">
                    {profile.id}
                  </span>
                  {isSelected && (
                    <Check
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isMale
                          ? 'text-[#2563EB] dark:text-[#60A5FA]'
                          : 'text-[#7C3AED] dark:text-[#A78BFA]'
                      }`}
                    />
                  )}
                </div>
                <div
                  className={`text-[11px] font-medium ${
                    isMale
                      ? 'text-[#2563EB] dark:text-[#7EB5FF]'
                      : 'text-[#7C3AED] dark:text-[#C4B5FD]'
                  }`}
                >
                  {profile.title}
                </div>
                {!compact && (
                  <div className="text-[11px] text-slate-500 dark:text-[#8FA4CF] leading-snug pt-0.5">
                    {profile.vibe}
                  </div>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handlePreview(profile)}
                aria-label={
                  isPreviewing ? `Stop ${profile.id} preview` : `Preview ${profile.id} voice`
                }
                title={isPreviewing ? 'Stop sample' : 'Preview voice'}
                className={`min-w-[36px] min-h-[36px] rounded-xl border inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  isPreviewing
                    ? isMale
                      ? 'bg-[#3B82F6] border-[#3B82F6] text-white'
                      : 'bg-[#7C3AED] border-[#7C3AED] text-white'
                    : 'bg-white dark:bg-[#0D1528] border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-[#CBD5F5] hover:border-[#3B82F6]'
                }`}
              >
                {isLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isPreviewing ? (
                  <Square className="w-3 h-3 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                )}
              </button>
            </div>
          );
        })}
      </div>

      {previewError && (
        <p className="text-[11px] text-amber-600 dark:text-amber-400">{previewError}</p>
      )}
    </div>
  );
}
