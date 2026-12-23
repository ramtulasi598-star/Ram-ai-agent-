import type { LanguageStyle, VoiceGender, VoicePersona } from '../types.ts';

export interface VoiceProfile {
  id: VoicePersona;
  gender: VoiceGender;
  title: string;
  vibe: string;
  desc: string;
  ttsStyle: string;
  sampleLine: string;
  pitch: number;
  rate: number;
}

export const VOICE_PROFILES: VoiceProfile[] = [
  // Classic & Cool Male Voice Agents
  {
    id: 'Charon',
    gender: 'male',
    title: 'Classic Gentleman',
    vibe: 'Calm · Composed',
    desc: 'Warm mentor cadence with effortless poise and clarity.',
    ttsStyle: 'Calm, composed, classic gentleman mentor voice with effortless warmth and clarity',
    sampleLine: 'Good to hear you. I am RAM, calm and ready whenever you are.',
    pitch: 0.92,
    rate: 0.96,
  },
  {
    id: 'Orus',
    gender: 'male',
    title: 'Cool Baritone',
    vibe: 'Poised · Confident',
    desc: 'Crisp, grounded studio baritone built for sharp focus.',
    ttsStyle: 'Cool, poised, classic baritone with calm confidence and refined clarity',
    sampleLine: 'Evening. Tell me what you are building, and let us keep it sharp.',
    pitch: 0.87,
    rate: 0.95,
  },
  {
    id: 'Fenrir',
    gender: 'male',
    title: 'Velvet Deep',
    vibe: 'Deep · Steady',
    desc: 'Rich, resonant low register with a classic radio warmth.',
    ttsStyle: 'Deep, steady, resonant velvet voice, relaxed and thoughtful',
    sampleLine: 'Take your time. Let us walk through it clearly, step by step.',
    pitch: 0.84,
    rate: 0.94,
  },
  {
    id: 'Puck',
    gender: 'male',
    title: 'Modern Classic',
    vibe: 'Sharp · Friendly',
    desc: 'Charismatic and light with quick, natural rhythm.',
    ttsStyle: 'Crisp, charismatic, upbeat conversational classic male voice',
    sampleLine: 'Hey there! I am RAM. What exciting idea should we tackle first?',
    pitch: 1.0,
    rate: 1.02,
  },

  // Classic & Cool Female Voice Agents
  {
    id: 'Kore',
    gender: 'female',
    title: 'Classic Studio',
    vibe: 'Clear · Executive',
    desc: 'Balanced, articulate elegance with timeless composure.',
    ttsStyle: 'Clear, poised, classic studio female voice, articulate and calm',
    sampleLine: 'Hello. I am RAM, clear and ready to help you think things through.',
    pitch: 1.0,
    rate: 0.97,
  },
  {
    id: 'Zephyr',
    gender: 'female',
    title: 'Warm & Bright',
    vibe: 'Graceful · Easy',
    desc: 'Bright, welcoming voice with effortless conversational flow.',
    ttsStyle: 'Warm, bright, graceful female voice with natural conversational flow',
    sampleLine: 'Hi! Always great to talk. What is on your mind today?',
    pitch: 1.04,
    rate: 0.99,
  },
  {
    id: 'Aoede',
    gender: 'female',
    title: 'Cool & Breezy',
    vibe: 'Smooth · Melodic',
    desc: 'Relaxed, classic charm with a smooth cinematic tone.',
    ttsStyle: 'Cool, smooth, breezy female voice with calm melodic poise',
    sampleLine: 'Whenever you are ready, I am right here listening.',
    pitch: 1.02,
    rate: 0.96,
  },
  {
    id: 'Leda',
    gender: 'female',
    title: 'Soft & Expressive',
    vibe: 'Gentle · Lively',
    desc: 'Crisp, friendly warmth ideal for learning and daily flow.',
    ttsStyle: 'Soft, expressive, friendly female voice with crisp clarity',
    sampleLine: 'Let us explore it together — simply and calmly.',
    pitch: 1.08,
    rate: 1.0,
  },
];

export const DEFAULT_VOICE_ID: VoicePersona = 'Charon';

export const VOICE_STYLE_MAP: Record<VoicePersona, string> = VOICE_PROFILES.reduce(
  (acc, profile) => {
    acc[profile.id] = profile.ttsStyle;
    return acc;
  },
  {} as Record<VoicePersona, string>
);

export function getVoiceProfile(id?: VoicePersona | string): VoiceProfile {
  return VOICE_PROFILES.find((v) => v.id === id) ?? VOICE_PROFILES[0];
}

export function getVoicesByGender(gender: VoiceGender): VoiceProfile[] {
  return VOICE_PROFILES.filter((v) => v.gender === gender);
}

const MALE_VOICE_HINT =
  /daniel|oliver|arthur|thomas|james|david|mark|alex|fred|george|rishi|prabhat|mohan|male|guy|ryan|andrew|brian|christopher|eric|roger|steffan|charon|orus|fenrir|puck/i;
const FEMALE_VOICE_HINT =
  /samantha|karen|moira|tessa|victoria|susan|zira|aria|jenny|ava|emma|sonia|libby|neerja|heera|kalpana|shruti|female|woman|girl|michelle|nancy|sara|kore|zephyr|aoede|leda/i;

export function pickMatchingBrowserVoice(
  voices: SpeechSynthesisVoice[],
  language: LanguageStyle,
  profile: VoiceProfile
): SpeechSynthesisVoice | undefined {
  if (voices.length === 0) return undefined;

  const preferredLang =
    language === 'telugu' ? 'te' : language === 'telugu_english' ? 'en-in' : 'en';
  const exact = voices.filter((v) => v.lang.toLowerCase().startsWith(preferredLang));
  const enPool = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = exact.length > 0 ? exact : enPool.length > 0 ? enPool : voices;

  const genderHint = profile.gender === 'male' ? MALE_VOICE_HINT : FEMALE_VOICE_HINT;

  return (
    pool.find((v) => /natural|neural|google/i.test(v.name) && genderHint.test(v.name)) ||
    pool.find((v) => genderHint.test(v.name)) ||
    pool.find((v) => /natural|neural|google/i.test(v.name)) ||
    pool[0]
  );
}
