import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Brain,
  Calculator,
  CalendarPlus,
  Check,
  Code2,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Lightbulb,
  MapPin,
  MessageSquareShare,
  Mic,
  MicOff,
  Paperclip,
  Send,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AIProviderId,
  AIProviderStatus,
  AttachmentPayload,
  ChatMessage,
  LanguageStyle,
  ProposedAction,
  RamMode,
  ReasoningDepth,
  ToolMode,
  VoicePersona,
} from '../types.ts';
import { getVoiceProfile, pickMatchingBrowserVoice } from '../lib/voiceProfiles.ts';
import { MarkdownMessage } from './MarkdownMessage.tsx';
import { RamOrb } from './RamOrb.tsx';

const QUICK_ACTIONS: Array<{
  title: string;
  subtitle: string;
  prompt: string;
  icon: typeof Compass;
  accent: string;
}> = [
  {
    title: 'Research',
    subtitle: 'Deep answers & facts',
    prompt: 'Research and explain clearly: what are the most promising real-world breakthroughs in solid-state batteries right now?',
    icon: Compass,
    accent: 'text-[#2563EB] dark:text-[#60A5FA]',
  },
  {
    title: 'Coding',
    subtitle: 'Build & debug fast',
    prompt: 'Help me design a clean, beginner-friendly Python API with step-by-step code examples.',
    icon: Code2,
    accent: 'text-[#7C3AED] dark:text-[#A78BFA]',
  },
  {
    title: 'Learning',
    subtitle: 'Simple intuition first',
    prompt: 'Teach me quantum entanglement from simple intuition first, then show what is proven vs. still open.',
    icon: BookOpen,
    accent: 'text-[#0284C7] dark:text-[#38BDF8]',
  },
  {
    title: 'Creativity',
    subtitle: 'Ideas & fresh angles',
    prompt: 'Brainstorm 5 creative, practical startup ideas that help local farmers earn more directly.',
    icon: Lightbulb,
    accent: 'text-[#6D28D9] dark:text-[#C4B5FD]',
  },
  {
    title: 'Planning',
    subtitle: 'Clear weekly roadmap',
    prompt: 'Help me plan a calm, realistic 7-day learning and building schedule for my goals this week.',
    icon: CalendarPlus,
    accent: 'text-[#1D4ED8] dark:text-[#93C5FD]',
  },
];

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionResultEvent {
  results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>;
}

interface ChatViewProps {
  messages: ChatMessage[];
  mode: RamMode;
  onModeChange: (mode: RamMode) => void;
  language: LanguageStyle;
  onLanguageChange: (lang: LanguageStyle) => void;
  preferredVoice?: VoicePersona;
  depth: ReasoningDepth;
  onDepthChange: (depth: ReasoningDepth) => void;
  toolMode: ToolMode;
  onToolModeChange: (mode: ToolMode) => void;
  provider: AIProviderId;
  onProviderChange: (p: AIProviderId) => void;
  providers: AIProviderStatus[];
  onOpenModelsSettings?: () => void;
  onOpenVoice?: () => void;
  useSevenStep: boolean;
  onToggleSevenStep: () => void;
  loading: boolean;
  projectContext?: string;
  onClearProjectContext: () => void;
  onSendMessage: (text: string, attachments: AttachmentPayload[]) => void;
  onResolveProposal: (messageId: string, action: ProposedAction, decision: 'accept' | 'dismiss') => void;
  externalDraftPrompt?: string | null;
  onConsumeDraftPrompt?: () => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[#*_`>~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitSpeechChunks(text: string, maxLen = 220): string[] {
  const sentences = text.match(/[^.!?।]+[.!?।]*/g) || [text];
  const chunks: string[] = [];
  let current = '';
  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if ((current + ' ' + trimmed).trim().length <= maxLen) {
      current = (current + ' ' + trimmed).trim();
    } else {
      if (current) chunks.push(current);
      if (trimmed.length <= maxLen) {
        current = trimmed;
      } else {
        // Break overly long sentences on commas/spaces so speech stays uninterrupted
        const parts = trimmed.split(/(?<=[,;:])\s+/);
        let sub = '';
        for (const p of parts) {
          if ((sub + ' ' + p).trim().length <= maxLen) {
            sub = (sub + ' ' + p).trim();
          } else {
            if (sub) chunks.push(sub);
            sub = p;
          }
        }
        if (sub) current = sub;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function ChatView({
  messages,
  mode,
  onModeChange,
  language,
  onLanguageChange,
  preferredVoice = 'Charon',
  depth,
  onDepthChange,
  toolMode,
  onToolModeChange,
  provider,
  onProviderChange,
  providers,
  onOpenModelsSettings,
  onOpenVoice,
  useSevenStep,
  onToggleSevenStep,
  loading,
  projectContext,
  onClearProjectContext,
  onSendMessage,
  onResolveProposal,
  externalDraftPrompt,
  onConsumeDraftPrompt,
}: ChatViewProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AttachmentPayload[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (externalDraftPrompt && externalDraftPrompt.trim()) {
      setInput(externalDraftPrompt);
      onConsumeDraftPrompt?.();
      setTimeout(() => textareaRef.current?.focus(), 50);
    }
  }, [externalDraftPrompt, onConsumeDraftPrompt]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && attachments.length === 0) || loading) return;
    onSendMessage(trimmed, attachments);
    setInput('');
    setAttachments([]);
    setAttachError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setAttachError(null);

    const added: AttachmentPayload[] = [];
    for (const file of Array.from(files).slice(0, 5)) {
      if (file.size > 8 * 1024 * 1024) {
        setAttachError(`${file.name} exceeds the 8 MB limit.`);
        continue;
      }

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const mime = file.type || 'application/octet-stream';

      if (mime.startsWith('image/')) {
        const data = await readFileAsBase64(file);
        added.push({ id, name: file.name, mimeType: mime, kind: 'image', data, sizeBytes: file.size });
      } else if (mime === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const data = await readFileAsBase64(file);
        added.push({ id, name: file.name, mimeType: 'application/pdf', kind: 'pdf', data, sizeBytes: file.size });
      } else if (mime.startsWith('audio/')) {
        const data = await readFileAsBase64(file);
        added.push({ id, name: file.name, mimeType: mime, kind: 'audio', data, sizeBytes: file.size });
      } else {
        // Text, CSV, JSON, Markdown, Python, Java, JS, TS
        const textContent = await file.text();
        added.push({
          id,
          name: file.name,
          mimeType: mime,
          kind: 'text',
          textContent: textContent.slice(0, 60000),
          sizeBytes: file.size,
        });
      }
    }

    setAttachments((prev) => [...prev, ...added].slice(0, 5));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const toggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const SpeechCtor = (
      window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      }
    ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).webkitSpeechRecognition;

    if (!SpeechCtor) {
      setAttachError('Voice dictation is not supported in this browser. Try uploading an audio clip instead.');
      return;
    }

    const recognition = new SpeechCtor();
    recognition.lang = language === 'telugu_english' ? 'en-IN' : 'en-US';
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      const results = event.results;
      const last = results[results.length - 1];
      if (last && last[0]?.transcript) {
        setInput((prev) => `${prev ? prev + ' ' : ''}${last[0].transcript.trim()}`);
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);

    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  };

  const handleCopyMessage = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const stopActiveSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setSpeakingId(null);
  };

  const handleReadAloud = async (id: string, text: string) => {
    setTtsError(null);
    if (speakingId === id) {
      stopActiveSpeech();
      return;
    }

    stopActiveSpeech();
    const cleaned = cleanTextForSpeech(text);
    if (!cleaned) return;

    // Instant zero-latency playback via browser SpeechSynthesis tuned to the selected male/female voice agent
    const profile = getVoiceProfile(preferredVoice);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const synth = window.speechSynthesis;
      synth.cancel();
      const chunks = splitSpeechChunks(cleaned, 220);
      const voice = pickMatchingBrowserVoice(synth.getVoices(), language, profile);
      setSpeakingId(id);

      let cancelled = false;
      chunks.forEach((chunk, idx) => {
        const utter = new SpeechSynthesisUtterance(chunk);
        if (voice) {
          utter.voice = voice;
          utter.lang = voice.lang;
        } else {
          utter.lang = language === 'telugu' ? 'te-IN' : language === 'telugu_english' ? 'en-IN' : 'en-US';
        }
        utter.rate = profile.rate;
        utter.pitch = profile.pitch;
        if (idx === chunks.length - 1) {
          utter.onend = () => {
            if (!cancelled) setSpeakingId((cur) => (cur === id ? null : cur));
          };
        }
        utter.onerror = () => {
          cancelled = true;
          setSpeakingId((cur) => (cur === id ? null : cur));
        };
        synth.speak(utter);
      });
      // Kick Chrome resume in case engine was paused
      synth.resume();
      return;
    }

    // Fallback: server TTS if browser SpeechSynthesis is unavailable
    setSpeakingId(id);
    try {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleaned, voice: profile.id, language }),
      });
      const json = (await resp.json()) as { data?: string; mimeType?: string; error?: string };
      if (!resp.ok || !json.data) {
        throw new Error(json.error || 'Voice playback failed.');
      }

      const audio = new Audio(`data:${json.mimeType || 'audio/wav'};base64,${json.data}`);
      audioRef.current = audio;
      audio.onended = () => {
        setSpeakingId(null);
        audioRef.current = null;
      };
      audio.onerror = () => {
        setSpeakingId(null);
        audioRef.current = null;
      };
      await audio.play();
    } catch (err) {
      setSpeakingId(null);
      setTtsError(err instanceof Error ? err.message : 'Unable to play voice output.');
    }
  };

  const openWhatsAppDraft = (phone: string, message: string) => {
    const cleanPhone = phone.replace(/\D/g, '');
    const encoded = encodeURIComponent(message);
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Context banner (only shown when a project or email context is attached) */}
      {projectContext && (
        <div className="px-4 md:px-8 py-2 border-b border-slate-200/80 dark:border-slate-800/80 bg-[#F8F9FA]/95 dark:bg-[#0B1117]/95">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="truncate">
              Context attached: <strong className="font-medium">{projectContext.split('\n')[0]}</strong>
            </span>
            <button
              type="button"
              onClick={onClearProjectContext}
              className="text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0 whitespace-nowrap"
            >
              Clear context
            </button>
          </div>
        </div>
      )}

      {/* Message stream */}
      <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
        <div className="max-w-4xl mx-auto">
          {messages.length === 0 ? (
            <div className="py-4 md:py-8 space-y-8">
              {/* Futuristic RAM Welcome Hero */}
              <div className="flex flex-col items-center text-center pt-2 sm:pt-4 space-y-5">
                <RamOrb
                  state={listening ? 'listening' : loading ? 'thinking' : 'idle'}
                  size="lg"
                  onClick={onOpenVoice}
                  ariaLabel="Start live voice with RAM"
                />
                <div className="space-y-2 max-w-xl">
                  <p className="text-xs font-medium tracking-wide text-[#2563EB] dark:text-[#7DB8FF]">
                    Your Personal AI Agent
                  </p>
                  <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0F172A] dark:text-[#EEF2FF] leading-[1.15] text-balance">
                    Hi, I&apos;m RAM. How can I help today?
                  </h1>
                  <p className="text-sm sm:text-[15px] leading-relaxed text-[#52607A] dark:text-[#93A4C7]">
                    Calm, thoughtful answers across English, Telugu, and Telugu-English — blending logic, science, code, and creativity seamlessly.
                  </p>
                </div>
              </div>

              {/* 5 Quick Action Cards: Research, Coding, Learning, Creativity, Planning */}
              <div className="space-y-3">
                <div className="text-xs font-medium text-[#52607A] dark:text-[#7B8EB5]">
                  Quick actions
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {QUICK_ACTIONS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => onSendMessage(item.prompt, [])}
                        className="group min-h-[104px] p-4 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200/80 dark:border-[#94A3D6]/14 hover:border-[#3B82F6]/60 dark:hover:border-[#4F9DFF]/50 text-left flex flex-col justify-between gap-2 transition-all cursor-pointer active:scale-[0.98]"
                      >
                        <Icon className={`w-5 h-5 ${item.accent}`} />
                        <div>
                          <div className="font-display text-sm font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-[#64748B] dark:text-[#8FA4CF] mt-0.5 leading-snug">
                            {item.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-8 pb-4">
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-2xl rounded-xl bg-[#EAEFF6] dark:bg-[#192433] border border-slate-200/80 dark:border-slate-700/70 px-4 py-3 text-[15px] leading-relaxed text-[#141A23] dark:text-[#EDF2F7]">
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2 mb-2 text-xs text-slate-600 dark:text-slate-300">
                            {msg.attachments.map((att, idx) => (
                              <span key={idx} className="inline-flex items-center gap-1">
                                <FileText className="w-3.5 h-3.5" />
                                <span>{att.name}</span>
                                {idx < msg.attachments!.length - 1 && (
                                  <span aria-hidden="true">·</span>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="whitespace-pre-wrap">{msg.content}</div>
                      </div>
                    </div>
                  );
                }

                return (
                  <article key={msg.id} className="space-y-3">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-display font-semibold text-[#141A23] dark:text-[#E6EDF3]">
                        RAM
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {msg.error ? (
                      <div className="flex items-start gap-2.5 p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-sm text-red-800 dark:text-red-200">
                        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                        <span>{msg.content}</span>
                      </div>
                    ) : (
                      <MarkdownMessage content={msg.content} />
                    )}

                    {/* Exact Calculations */}
                    {msg.calculations && msg.calculations.length > 0 && (
                      <div className="pt-2 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                          <Calculator className="w-3.5 h-3.5" />
                          <span>Verified calculations</span>
                        </div>
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] divide-y divide-slate-100 dark:divide-slate-800/80">
                          {msg.calculations.map((calc, i) => (
                            <div
                              key={i}
                              className="flex flex-wrap items-baseline justify-between gap-2 px-3.5 py-2 text-sm font-mono tabular-nums"
                            >
                              <span className="text-slate-600 dark:text-slate-300">
                                {calc.expression}
                              </span>
                              <span className="font-medium text-[#141A23] dark:text-[#F0F4F8]">
                                = {calc.result}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Proposed Actions requiring explicit user confirmation */}
                    {msg.proposedActions && msg.proposedActions.length > 0 && (
                      <div className="space-y-2.5 pt-1">
                        {msg.proposedActions.map((action) => (
                          <div
                            key={action.id}
                            className="p-4 rounded-xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800"
                          >
                            {action.type === 'save_memory' && (
                              <>
                                <div className="flex items-center gap-2 text-xs font-medium text-[#2B4C7E] dark:text-[#7FA4DF]">
                                  <Brain className="w-3.5 h-3.5" />
                                  <span>Suggested memory · {action.payload.category}</span>
                                </div>
                                <p className="mt-1.5 text-sm font-semibold text-[#141A23] dark:text-[#F0F4F8]">
                                  {action.payload.title}
                                </p>
                                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                                  {action.payload.content}
                                </p>
                                <div className="mt-3 flex items-center gap-2.5">
                                  {action.status === 'pending' ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => onResolveProposal(msg.id, action, 'accept')}
                                        className="px-3 py-1.5 rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] text-white text-xs font-medium cursor-pointer"
                                      >
                                        Save to Memory
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onResolveProposal(msg.id, action, 'dismiss')}
                                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
                                      >
                                        Dismiss
                                      </button>
                                    </>
                                  ) : (
                                    <span className="text-xs text-slate-500 dark:text-slate-400">
                                      {action.status === 'accepted'
                                        ? 'Saved to your local memory.'
                                        : 'Dismissed — not saved.'}
                                    </span>
                                  )}
                                </div>
                              </>
                            )}

                            {action.type === 'create_task' && (
                              <>
                                <div className="flex items-center gap-2 text-xs font-medium text-[#2B4C7E] dark:text-[#7FA4DF]">
                                  <CalendarPlus className="w-3.5 h-3.5" />
                                  <span>
                                    Suggested task · {action.payload.category} · {action.payload.priority}
                                    {action.payload.dueDate ? ` · Due ${action.payload.dueDate}` : ''}
                                  </span>
                                </div>
                                <p className="mt-1.5 text-sm font-semibold text-[#141A23] dark:text-[#F0F4F8]">
                                  {action.payload.title}
                                </p>
                                {action.payload.notes && (
                                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                                    {action.payload.notes}
                                  </p>
                                )}
                                <div className="mt-3 flex items-center gap-2.5">
                                  {action.status === 'pending' ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => onResolveProposal(msg.id, action, 'accept')}
                                        className="px-3 py-1.5 rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] text-white text-xs font-medium cursor-pointer"
                                      >
                                        Add to Tasks
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onResolveProposal(msg.id, action, 'dismiss')}
                                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
                                      >
                                        Dismiss
                                      </button>
                                    </>
                                  ) : (
                                    <span className="text-xs text-slate-500 dark:text-slate-400">
                                      {action.status === 'accepted'
                                        ? 'Added to Tasks & Schedule.'
                                        : 'Dismissed — not added.'}
                                    </span>
                                  )}
                                </div>
                              </>
                            )}

                            {action.type === 'draft_message' && (
                              <>
                                <div className="flex items-center gap-2 text-xs font-medium text-[#2B4C7E] dark:text-[#7FA4DF]">
                                  <MessageSquareShare className="w-3.5 h-3.5" />
                                  <span>
                                    Message draft for {action.payload.recipient} (not sent automatically)
                                  </span>
                                </div>
                                <p className="mt-2 p-3 rounded-lg bg-slate-50 dark:bg-[#0D141C] text-sm text-[#1E2633] dark:text-[#DDE4EC] whitespace-pre-wrap">
                                  {action.payload.message}
                                </p>
                                <div className="mt-3 flex flex-wrap items-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyMessage(action.id, action.payload.message)
                                    }
                                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer inline-flex items-center gap-1.5"
                                  >
                                    {copiedId === action.id ? (
                                      <Check className="w-3.5 h-3.5" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                    <span>{copiedId === action.id ? 'Copied' : 'Copy Draft'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openWhatsAppDraft(
                                        action.payload.phoneNumber || '',
                                        action.payload.message
                                      )
                                    }
                                    className="px-3 py-1.5 rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] text-white text-xs font-medium cursor-pointer inline-flex items-center gap-1.5"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                    <span>Open in WhatsApp</span>
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Grounded Web Sources */}
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="pt-2">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                          <Globe className="w-3.5 h-3.5" />
                          <span>Sources</span>
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                          {msg.sources.map((src, idx) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#2B4C7E] dark:text-[#7FA4DF] hover:underline max-w-xs truncate"
                            >
                              <span className="tabular-nums text-slate-400">{idx + 1}.</span>
                              <span className="truncate">{src.title || src.url}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Grounded Google Maps Places */}
                    {msg.places && msg.places.length > 0 && (
                      <div className="pt-2">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                          <MapPin className="w-3.5 h-3.5" />
                          <span>Locations found</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {msg.places.map((place) => (
                            <a
                              key={place.url}
                              href={place.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-3 rounded-lg bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 hover:border-[#2B4C7E]/50 transition-colors"
                            >
                              <div className="flex items-center justify-between gap-2 text-sm font-medium text-[#141A23] dark:text-[#F0F4F8]">
                                <span className="truncate">{place.name || 'Open in Maps'}</span>
                                <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                              </div>
                              {place.snippet && (
                                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                                  {place.snippet}
                                </p>
                              )}
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Reply actions */}
                    {!msg.error && (
                      <div className="flex items-center gap-4 pt-1 text-xs text-slate-500 dark:text-slate-400">
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg.id, msg.content)}
                          className="inline-flex items-center gap-1.5 hover:text-[#141A23] dark:hover:text-white transition-colors cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReadAloud(msg.id, msg.content)}
                          className="inline-flex items-center gap-1.5 hover:text-[#141A23] dark:hover:text-white transition-colors cursor-pointer"
                        >
                          {speakingId === msg.id ? (
                            <Square className="w-3.5 h-3.5" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                          <span>{speakingId === msg.id ? 'Stop voice' : 'Read aloud'}</span>
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}

              {loading && (
                <div className="space-y-2.5 pt-2" aria-live="polite">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-display font-medium">
                    RAM is reasoning…
                  </div>
                  <div className="space-y-2 max-w-xl">
                    <div className="h-3.5 rounded bg-slate-200/80 dark:bg-slate-800/80 animate-pulse w-11/12" />
                    <div className="h-3.5 rounded bg-slate-200/80 dark:bg-slate-800/80 animate-pulse w-4/5" />
                    <div className="h-3.5 rounded bg-slate-200/80 dark:bg-slate-800/80 animate-pulse w-2/3" />
                  </div>
                </div>
              )}

              <div ref={scrollEndRef} />
            </div>
          )}
        </div>
      </div>

      {/* Composer */}
      <div className="px-4 md:px-8 pt-2 pb-4 border-t border-slate-200/80 dark:border-white/[0.06] bg-[#F6F8FC] dark:bg-[#060B18]">
        <div className="max-w-4xl mx-auto">
          {(attachError || ttsError) && (
            <div className="mb-2 flex items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/50">
              <span>{attachError || ttsError}</span>
              <button
                type="button"
                onClick={() => {
                  setAttachError(null);
                  setTtsError(null);
                }}
                className="cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-700 dark:text-slate-200"
                >
                  <FileText className="w-3.5 h-3.5 text-slate-400" />
                  <span className="max-w-[160px] truncate">{att.name}</span>
                  <span className="text-slate-400 tabular-nums">{formatBytes(att.sizeBytes)}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                    aria-label={`Remove ${att.name}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-[#94A3D6]/18 focus-within:border-[#3B82F6] dark:focus-within:border-[#4F9DFF] shadow-sm transition-colors"
          >
            <textarea
              ref={textareaRef}
              rows={2}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
              }}
              onKeyDown={handleKeyDown}
              placeholder="Ask RAM anything…"
              className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] text-[#0F172A] dark:text-[#EEF2FF] placeholder:text-slate-400 dark:placeholder:text-[#6D81AC] focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-2.5 pt-1.5 border-t border-slate-100 dark:border-[#94A3D6]/10">
              {/* Quiet functional controls */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,application/pdf,audio/*,.csv,.tsv,.txt,.md,.json,.py,.java,.js,.ts,.tsx"
                  onChange={(e) => void handleFilesSelected(e.target.files)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[#141A23] dark:hover:text-white transition-colors cursor-pointer"
                  title="Attach image, PDF, audio, code, or spreadsheet"
                  aria-label="Attach file"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    listening
                      ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[#141A23] dark:hover:text-white'
                  }`}
                  title={listening ? 'Stop voice input' : 'Voice dictation'}
                  aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>

                <select
                  value={language}
                  onChange={(e) => onLanguageChange(e.target.value as LanguageStyle)}
                  aria-label="Language style"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100/90 dark:bg-[#131E38] text-slate-700 dark:text-slate-200 border-0 focus:outline-none cursor-pointer"
                >
                  <option value="english">Simple English</option>
                  <option value="telugu">Telugu</option>
                  <option value="telugu_english">Telugu + English</option>
                </select>

                <select
                  value={depth}
                  onChange={(e) => onDepthChange(e.target.value as ReasoningDepth)}
                  aria-label="Reasoning depth"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100/90 dark:bg-[#131E38] text-slate-700 dark:text-slate-200 border-0 focus:outline-none cursor-pointer"
                >
                  <option value="low">Quick</option>
                  <option value="medium">Balanced</option>
                  <option value="high">Deep</option>
                </select>

                <select
                  value={provider}
                  onChange={(e) => {
                    if (e.target.value === '__add_model__') {
                      onOpenModelsSettings?.();
                      return;
                    }
                    onProviderChange(e.target.value as AIProviderId);
                  }}
                  aria-label="AI model"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100/90 dark:bg-[#131E38] text-slate-700 dark:text-slate-200 border-0 focus:outline-none cursor-pointer max-w-[165px]"
                >
                  <optgroup label="Built-in">
                    {providers
                      .filter((p) => !p.isCustom)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.configured ? p.label : `${p.label} (no key)`}
                        </option>
                      ))}
                  </optgroup>
                  {providers.some((p) => p.isCustom) && (
                    <optgroup label="Your Added Models">
                      {providers
                        .filter((p) => p.isCustom)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.configured ? p.label : `${p.label} (no key)`}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  {onOpenModelsSettings && (
                    <option value="__add_model__">+ Add AI model…</option>
                  )}
                </select>

                <select
                  value={toolMode}
                  onChange={(e) => onToolModeChange(e.target.value as ToolMode)}
                  aria-label="Speed and web tool mode"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100/90 dark:bg-[#131E38] text-slate-700 dark:text-slate-200 border-0 focus:outline-none cursor-pointer"
                >
                  <option value="none">Fast Chat</option>
                  <option value="web_search">Web Search</option>
                  <option value="maps">Nearby Places</option>
                </select>

                <button
                  type="button"
                  onClick={onToggleSevenStep}
                  className={`px-2.5 py-1.5 rounded-lg font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    useSevenStep
                      ? 'bg-[#3B82F6]/15 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:text-[#7EB5FF]'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                  title="Structure explanation using the 7-step deep-learning format"
                >
                  7-Step Guide
                </button>
              </div>

              <button
                type="submit"
                disabled={loading || (!input.trim() && attachments.length === 0)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#7C3AED] hover:from-[#1D4ED8] hover:to-[#6D28D9] disabled:opacity-40 text-white text-xs font-semibold shadow-sm shadow-blue-600/20 transition-all cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
