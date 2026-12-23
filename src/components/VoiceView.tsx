import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Brain,
  Calculator,
  CalendarPlus,
  Camera,
  CameraOff,
  Check,
  Copy,
  Download,
  ExternalLink,
  Hand,
  MessageSquareText,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  ShieldCheck,
  Timer,
  Volume2,
} from 'lucide-react';
import type {
  DeviceActionProposal,
  LanguageStyle,
  LiveTranscriptItem,
  PrivacySettings,
  ProposedAction,
} from '../types.ts';
import { runDeviceAction } from '../lib/deviceActions.ts';
import { getVoiceProfile } from '../lib/voiceProfiles.ts';
import { RamOrb, type RamOrbState } from './RamOrb.tsx';
import { VoiceAgentPicker } from './VoiceAgentPicker.tsx';

interface VoiceViewProps {
  privacy: PrivacySettings;
  onUpdatePrivacy: (patch: Partial<PrivacySettings>) => void;
  memoriesPayload: Array<{ category: string; title: string; content: string }>;
  tasksSummary: string;
  autoStartSignal: number;
  onAcceptMemory: (payload: Record<string, string>) => void;
  onAcceptTask: (payload: Record<string, string>) => void;
  onStartTimer: (label: string, seconds: number) => void;
  onOpenCameraTab: () => void;
  activeTimer: { label: string; remainingSec: number } | null;
  onCancelTimer: () => void;
  wakeWordListening: boolean;
  onToggleWakeWord: () => void;
  onSyncVoiceConversation: (sessionId: string, transcripts: LiveTranscriptItem[]) => void;
  onOpenVoiceInChat?: (sessionId: string) => void;
  previousConversationsSummary?: string;
}

function floatToPcm16Base64(float32: Float32Array): string {
  const pcm = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64PcmToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const pcm16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(pcm16.length);
  for (let i = 0; i < pcm16.length; i++) {
    float32[i] = pcm16[i] / 0x8000;
  }
  return float32;
}

function computeRms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / Math.max(1, samples.length));
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function VoiceView({
  privacy,
  onUpdatePrivacy,
  memoriesPayload,
  tasksSummary,
  autoStartSignal,
  onAcceptMemory,
  onAcceptTask,
  onStartTimer,
  onOpenCameraTab,
  activeTimer,
  onCancelTimer,
  wakeWordListening,
  onToggleWakeWord,
  onSyncVoiceConversation,
  onOpenVoiceInChat,
  previousConversationsSummary = '',
}: VoiceViewProps) {
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [orbLevel, setOrbLevel] = useState(0);
  const [cameraOn, setCameraOn] = useState(false);
  const [textFollowup, setTextFollowup] = useState('');

  const [transcripts, setTranscripts] = useState<LiveTranscriptItem[]>([]);
  const [interimUserText, setInterimUserText] = useState('');
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [calculations, setCalculations] = useState<Array<{ expression: string; result: string }>>([]);
  const [proposals, setProposals] = useState<ProposedAction[]>([]);
  const [deviceActions, setDeviceActions] = useState<DeviceActionProposal[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const mutedRef = useRef(false);
  const levelRef = useRef(0);
  const speakerLevelRef = useRef(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const camIntervalRef = useRef<number | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const lastAutoStartRef = useRef(autoStartSignal);
  const activeTurnRoleRef = useRef<'user' | 'assistant' | null>(null);
  const voiceSessionIdRef = useRef<string | null>(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts, deviceActions, proposals]);

  // Persist every spoken turn from this voice session into History automatically
  useEffect(() => {
    const sid = voiceSessionIdRef.current;
    if (!sid) return;
    const hasSpoken = transcripts.some((t) => t.role === 'user' || t.role === 'assistant');
    if (hasSpoken) {
      onSyncVoiceConversation(sid, transcripts);
    }
  }, [transcripts, onSyncVoiceConversation]);

  const stopPlaybackQueue = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    });
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    speakerLevelRef.current = 0;
    setIsSpeaking(false);
  }, []);

  const stopCameraShare = useCallback(() => {
    if (camIntervalRef.current !== null) {
      window.clearInterval(camIntervalRef.current);
      camIntervalRef.current = null;
    }
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOn(false);
  }, []);

  const stopSession = useCallback(() => {
    stopCameraShare();
    stopPlaybackQueue();
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close();
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    levelRef.current = 0;
    setInterimUserText('');
    setStatus('idle');
    setMuted(false);
  }, [stopCameraShare, stopPlaybackQueue]);

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  // Real RMS audio amplitude visualizer (electric blue -> violet)
  useEffect(() => {
    let lastOrbPush = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      const micLv = mutedRef.current ? 0 : levelRef.current;
      const spkLv = speakerLevelRef.current;
      const activeLv = Math.max(micLv * 2.4, spkLv * 2.1);

      const tNow = performance.now();
      if (tNow - lastOrbPush > 60) {
        lastOrbPush = tNow;
        setOrbLevel(status === 'live' ? Math.min(1, activeLv) : 0);
      }

      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          const barCount = 32;
          const gap = 4;
          const barW = (w - gap * (barCount - 1)) / barCount;
          const now = tNow * 0.0045;

          const grad = ctx.createLinearGradient(0, 0, w, 0);
          grad.addColorStop(0, '#3B82F6');
          grad.addColorStop(0.5, '#6366F1');
          grad.addColorStop(1, '#8B5CF6');

          for (let i = 0; i < barCount; i++) {
            const centerDist = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
            const env = Math.max(0.16, 1 - centerDist * 0.85);
            const liveAmp =
              status === 'live'
                ? Math.min(1, 0.09 + activeLv * env * (0.72 + 0.28 * Math.sin(now + i * 0.55)))
                : status === 'connecting'
                ? 0.16 + 0.1 * Math.sin(now * 1.4 + i * 0.5)
                : 0.07 * env;
            const barH = Math.max(4, liveAmp * h * 0.88);
            const x = i * (barW + gap);
            const y = (h - barH) / 2;

            ctx.fillStyle =
              status === 'live' && !mutedRef.current
                ? grad
                : status === 'connecting'
                ? 'rgba(139, 92, 246, 0.65)'
                : mutedRef.current
                ? 'rgba(148, 163, 184, 0.35)'
                : 'rgba(100, 116, 139, 0.3)';
            ctx.beginPath();
            ctx.roundRect(x, y, barW, barH, 3);
            ctx.fill();
          }

          speakerLevelRef.current = Math.max(0, speakerLevelRef.current * 0.92);
        }
      }
      rafRef.current = requestAnimationFrame(draw);
    };
    rafRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafRef.current);
  }, [status]);

  const scheduleAudioChunk = useCallback((base64: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const float32 = base64PcmToFloat32(base64);
    speakerLevelRef.current = Math.max(speakerLevelRef.current, computeRms(float32));
    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    // Sample-accurate back-to-back scheduling: prime a tiny 60ms cushion only when starting fresh,
    // then chain every following chunk directly at nextStartTimeRef with zero gap in between.
    const now = ctx.currentTime;
    const startTime =
      nextStartTimeRef.current <= now ? now + 0.06 : nextStartTimeRef.current;
    source.start(startTime);
    nextStartTimeRef.current = startTime + buffer.duration;

    activeSourcesRef.current.add(source);
    setIsSpeaking(true);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setIsSpeaking(false);
      }
    };
  }, []);

  const appendTranscript = useCallback((role: LiveTranscriptItem['role'], rawChunk: string) => {
    if (!rawChunk) return;
    setTranscripts((prev) => {
      if (role === 'system') {
        const cleaned = rawChunk.trim();
        if (!cleaned) return prev;
        activeTurnRoleRef.current = null;
        return [
          ...prev.slice(-80),
          { id: makeId('tr'), role, text: cleaned, createdAt: new Date().toISOString() },
        ];
      }

      const last = prev[prev.length - 1];
      const sameActiveTurn = last && last.role === role && activeTurnRoleRef.current === role;

      if (sameActiveTurn) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: `${last.text}${rawChunk}` },
        ];
      }

      const started = rawChunk.trimStart();
      if (!started) return prev;
      activeTurnRoleRef.current = role;
      return [
        ...prev.slice(-80),
        { id: makeId('tr'), role, text: started, createdAt: new Date().toISOString() },
      ];
    });
  }, []);

  const startSession = useCallback(async () => {
    setErrorMsg(null);
    setStatus('connecting');
    // Start a fresh History entry for each live voice session
    voiceSessionIdRef.current = makeId('voice');
    activeTurnRoleRef.current = null;
    setInterimUserText('');
    setTranscripts([]);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      await outputCtx.resume();
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'start',
            language: privacy.preferredLanguage,
            voice: privacy.preferredVoice,
            memories: privacy.injectMemoryInVoice ? memoriesPayload : [],
            tasksSummary: privacy.injectMemoryInVoice ? tasksSummary : '',
            previousConversationsSummary:
              privacy.injectMemoryInVoice && privacy.rememberPreviousChats !== false
                ? previousConversationsSummary
                : '',
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            data?: string;
            text?: string;
            message?: string;
            expression?: string;
            result?: string;
            proposal?: ProposedAction;
            deviceAction?: DeviceActionProposal;
          };

          if (msg.type === 'ready') {
            setStatus('live');
            const srcNode = inputCtx.createMediaStreamSource(stream);
            // 1024 samples at 16kHz (~64ms) gives 4x faster turn response than 4096 (~256ms)
            const proc = inputCtx.createScriptProcessor(1024, 1, 1);
            processorRef.current = proc;

            proc.onaudioprocess = (ev) => {
              const ch = ev.inputBuffer.getChannelData(0);
              const rms = computeRms(ch);
              levelRef.current = mutedRef.current ? 0 : rms;
              if (!mutedRef.current && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'audio', audio: floatToPcm16Base64(ch) }));
              }
            };

            srcNode.connect(proc);
            proc.connect(inputCtx.destination);
            const activeProfile = getVoiceProfile(privacy.preferredVoice);
            appendTranscript(
              'system',
              `Live voice connected (${activeProfile.id} · ${activeProfile.title}). Speak naturally — you can interrupt RAM anytime.`
            );
          } else if (msg.type === 'audio' && msg.data) {
            scheduleAudioChunk(msg.data);
          } else if (msg.type === 'interrupted') {
            stopPlaybackQueue();
            activeTurnRoleRef.current = null;
          } else if (msg.type === 'turn_complete') {
            activeTurnRoleRef.current = null;
            setInterimUserText('');
          } else if (msg.type === 'interim_input_transcript' && msg.text) {
            setInterimUserText(msg.text);
          } else if (msg.type === 'input_transcript' && msg.text) {
            setInterimUserText('');
            appendTranscript('user', msg.text);
          } else if (msg.type === 'output_transcript' && msg.text) {
            appendTranscript('assistant', msg.text);
          } else if (msg.type === 'calculation' && msg.expression && msg.result) {
            setCalculations((prev) => [{ expression: msg.expression!, result: msg.result! }, ...prev.slice(0, 6)]);
          } else if (msg.type === 'proposal' && msg.proposal) {
            setProposals((prev) => [msg.proposal!, ...prev]);
          } else if (msg.type === 'device_action' && msg.deviceAction) {
            const incoming = msg.deviceAction;
            setDeviceActions((prev) => [incoming, ...prev]);
            // If non-sensitive & confirmation not forced for read-only battery check, run automatically
            if (!incoming.requiresConfirmation && (incoming.action === 'check_battery' || incoming.action === 'set_timer')) {
              void runDeviceAction(incoming, { onStartTimer, onOpenCameraTab }).then((res) => {
                setDeviceActions((prev) =>
                  prev.map((d) =>
                    d.id === incoming.id
                      ? { ...d, status: res.ok ? 'completed' : 'failed', resultMessage: res.message }
                      : d
                  )
                );
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ type: 'text', text: `[Device result]: ${res.message}` }));
                }
              });
            }
          } else if (msg.type === 'error') {
            setErrorMsg(msg.message || 'Voice session error.');
            stopSession();
            setStatus('error');
          } else if (msg.type === 'closed') {
            setStatus('idle');
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        setErrorMsg('Could not connect to the live voice server. Please check your connection and try again.');
        stopSession();
        setStatus('error');
      };
    } catch (err) {
      const msg =
        err instanceof Error && /Permission|denied/i.test(err.message)
          ? 'Microphone permission was denied. Allow microphone access to start a live voice conversation.'
          : err instanceof Error
          ? err.message
          : 'Unable to start voice session.';
      setErrorMsg(msg);
      stopSession();
      setStatus('error');
    }
  }, [
    appendTranscript,
    memoriesPayload,
    onOpenCameraTab,
    onStartTimer,
    privacy.injectMemoryInVoice,
    privacy.preferredLanguage,
    privacy.preferredVoice,
    privacy.rememberPreviousChats,
    previousConversationsSummary,
    scheduleAudioChunk,
    stopPlaybackQueue,
    stopSession,
    tasksSummary,
  ]);

  useEffect(() => {
    if (autoStartSignal > lastAutoStartRef.current) {
      lastAutoStartRef.current = autoStartSignal;
      if (status === 'idle' || status === 'error') {
        void startSession();
      }
    }
  }, [autoStartSignal, startSession, status]);

  const toggleCameraShare = async () => {
    if (cameraOn) {
      stopCameraShare();
      return;
    }
    if (status !== 'live') {
      setErrorMsg('Start a live voice session first to share a camera view.');
      return;
    }
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
      });
      camStreamRef.current = camStream;
      if (videoRef.current) {
        videoRef.current.srcObject = camStream;
        await videoRef.current.play();
      }
      setCameraOn(true);

      const offscreen = document.createElement('canvas');
      offscreen.width = 480;
      offscreen.height = 360;
      const ctx = offscreen.getContext('2d');

      camIntervalRef.current = window.setInterval(() => {
        if (!videoRef.current || !ctx || wsRef.current?.readyState !== WebSocket.OPEN) return;
        ctx.drawImage(videoRef.current, 0, 0, offscreen.width, offscreen.height);
        const dataUrl = offscreen.toDataURL('image/jpeg', 0.65);
        const base64 = dataUrl.split(',')[1];
        if (base64) {
          wsRef.current.send(JSON.stringify({ type: 'video', videoFrame: base64 }));
        }
      }, 1000);
    } catch {
      setErrorMsg('Camera permission was denied or unavailable on this device.');
    }
  };

  const handleConfirmDeviceAction = async (action: DeviceActionProposal) => {
    const res = await runDeviceAction(action, { onStartTimer, onOpenCameraTab });
    setDeviceActions((prev) =>
      prev.map((d) =>
        d.id === action.id
          ? { ...d, status: res.ok ? 'completed' : 'failed', resultMessage: res.message }
          : d
      )
    );
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'text', text: `[Action result]: ${res.message}` }));
    }
  };

  const handleSendTextInLive = (e: React.FormEvent) => {
    e.preventDefault();
    const t = textFollowup.trim();
    if (!t || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'text', text: t }));
    activeTurnRoleRef.current = null;
    appendTranscript('user', t);
    activeTurnRoleRef.current = null;
    setTextFollowup('');
  };

  const latestUserLine = [...transcripts].reverse().find((t) => t.role === 'user')?.text;
  const latestRamLine = [...transcripts].reverse().find((t) => t.role === 'assistant')?.text;

  const handleCopyTranscript = () => {
    const formatted = transcripts
      .filter((t) => t.role !== 'system')
      .map((t) => `${t.role === 'user' ? 'You' : 'RAM'}: ${t.text.trim()}`)
      .join('\n\n');
    if (!formatted) return;
    void navigator.clipboard.writeText(formatted);
    setCopiedTranscript(true);
    setTimeout(() => setCopiedTranscript(false), 1600);
  };

  const handleDownloadTranscript = () => {
    const formatted = transcripts
      .filter((t) => t.role !== 'system')
      .map((t) => {
        const time = new Date(t.createdAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        return `[${time}] ${t.role === 'user' ? 'You' : 'RAM'}: ${t.text.trim()}`;
      })
      .join('\n\n');
    if (!formatted) return;
    const blob = new Blob([formatted], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ram-voice-conversation-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasSpokenTranscript = transcripts.some(
    (t) => (t.role === 'user' || t.role === 'assistant') && t.text.trim()
  );

  const orbState: RamOrbState =
    status === 'error'
      ? 'error'
      : status === 'connecting'
      ? 'thinking'
      : status === 'live'
      ? isSpeaking
        ? 'speaking'
        : muted
        ? 'muted'
        : 'listening'
      : 'idle';

  const stateTitle =
    status === 'connecting'
      ? 'Thinking…'
      : status === 'live'
      ? isSpeaking
        ? 'Speaking'
        : muted
        ? 'Muted'
        : 'Listening'
      : status === 'error'
      ? 'Paused'
      : 'Ready';

  const statusLabel =
    status === 'connecting'
      ? 'Connecting to live voice…'
      : status === 'live'
      ? isSpeaking
        ? 'RAM is speaking — talk anytime to interrupt'
        : muted
        ? 'Microphone muted'
        : 'Speak naturally — I am listening'
      : status === 'error'
      ? 'Session stopped'
      : 'Tap the orb or Start to begin';

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-5 pb-24 lg:pb-8">
      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Primary Voice Studio */}
        <section className="lg:col-span-6 p-6 rounded-3xl bg-white dark:bg-[#0D1528] border border-slate-200/80 dark:border-[#94A3D6]/14 space-y-6 relative overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#EEF2FF]">
                Voice
              </h1>
              <p className="mt-0.5 text-xs text-[#52607A] dark:text-[#8FA4CF]">
                Real-time two-way speech · Interrupt anytime
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleWakeWord}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                wakeWordListening
                  ? 'bg-[#3B82F6]/15 border-[#3B82F6]/45 text-[#1D4ED8] dark:text-[#7DB8FF]'
                  : 'border-slate-200 dark:border-[#94A3D6]/20 text-slate-600 dark:text-[#93A4C7]'
              }`}
            >
              {wakeWordListening ? 'Hey RAM: On' : 'Hey RAM: Off'}
            </button>
          </div>

          {/* Active countdown timer banner */}
          {activeTimer && (
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-[#EEF2FF] dark:bg-[#131E38] text-sm">
              <span className="inline-flex items-center gap-2 font-medium text-[#0F172A] dark:text-[#EEF2FF]">
                <Timer className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>{activeTimer.label}</span>
              </span>
              <div className="flex items-center gap-3">
                <span className="font-mono font-semibold tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                  {Math.floor(activeTimer.remainingSec / 60)}:
                  {String(activeTimer.remainingSec % 60).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={onCancelTimer}
                  className="text-xs text-slate-500 hover:text-red-600 cursor-pointer"
                >
                  Stop
                </button>
              </div>
            </div>
          )}

          {/* One-tap Language segmented buttons */}
          <div className="space-y-3">
            <div
              className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-[#080F1F]"
              role="group"
              aria-label="Voice language"
            >
              {(
                [
                  { id: 'english', label: 'English' },
                  { id: 'telugu', label: 'Telugu' },
                  { id: 'telugu_english', label: 'Telugu-Eng' },
                ] as const
              ).map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  disabled={status === 'live'}
                  onClick={() => onUpdatePrivacy({ preferredLanguage: lang.id as LanguageStyle })}
                  className={`min-h-[38px] rounded-xl text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                    privacy.preferredLanguage === lang.id
                      ? 'bg-white dark:bg-[#182544] text-[#1D4ED8] dark:text-[#EEF2FF] shadow-xs'
                      : 'text-slate-600 dark:text-[#8FA4CF]'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>

            {status !== 'live' ? (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2 text-xs text-[#52607A] dark:text-[#8FA4CF]">
                  <span className="font-medium">Voice Agent</span>
                  <span>
                    {getVoiceProfile(privacy.preferredVoice).id} ·{' '}
                    {getVoiceProfile(privacy.preferredVoice).title}
                  </span>
                </div>
                <VoiceAgentPicker
                  selectedVoice={privacy.preferredVoice}
                  language={privacy.preferredLanguage}
                  disabled={status === 'connecting'}
                  onSelectVoice={(voice) => onUpdatePrivacy({ preferredVoice: voice })}
                />
              </div>
            ) : (
              (() => {
                const activeProfile = getVoiceProfile(privacy.preferredVoice);
                const isMale = activeProfile.gender === 'male';
                return (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#080F1F] border border-slate-200/80 dark:border-[#94A3D6]/14 text-xs">
                    <span className="text-[#52607A] dark:text-[#8FA4CF]">Active agent</span>
                    <span className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">
                      {activeProfile.id} ·{' '}
                      <span
                        className={
                          isMale
                            ? 'text-[#2563EB] dark:text-[#60A5FA]'
                            : 'text-[#7C3AED] dark:text-[#A78BFA]'
                        }
                      >
                        {activeProfile.title}
                      </span>{' '}
                      ({isMale ? 'Male' : 'Female'})
                    </span>
                  </div>
                );
              })()
            )}
          </div>

          {/* Reactive Orb + Live Waveform Stage */}
          <div className="py-7 px-4 rounded-3xl bg-gradient-to-b from-[#F1F5FD] to-[#EEF0FB] dark:from-[#091124] dark:to-[#0C142B] border border-slate-200/70 dark:border-[#4F9DFF]/18 flex flex-col items-center justify-center gap-5">
            <RamOrb
              state={orbState}
              size="xl"
              level={orbLevel}
              onClick={() => {
                if (status !== 'live' && status !== 'connecting') {
                  void startSession();
                } else if (status === 'live') {
                  setMuted((m) => !m);
                }
              }}
              ariaLabel={status === 'live' ? 'Toggle mute' : 'Start live voice conversation'}
            />

            <div className="text-center space-y-1">
              <div className="font-display text-lg font-semibold text-[#0F172A] dark:text-[#EEF2FF] flex items-center justify-center gap-2">
                {status === 'live' && !muted && (
                  <Volume2 className="w-4 h-4 text-[#3B82F6] dark:text-[#60A5FA]" />
                )}
                <span>{stateTitle}</span>
              </div>
              <p className="text-xs text-[#52607A] dark:text-[#8FA4CF]">{statusLabel}</p>
            </div>

            <canvas
              ref={canvasRef}
              width={320}
              height={54}
              className="w-full max-w-[300px] h-[54px]"
              aria-hidden="true"
            />

            {/* Instant dual-voice word-by-word captions */}
            {(status === 'live' || latestUserLine || latestRamLine || interimUserText) && (
              <div className="w-full pt-3 border-t border-slate-200/70 dark:border-[#94A3D6]/14 space-y-2 text-left text-xs leading-relaxed">
                <div className="flex gap-2">
                  <span className="font-semibold text-[#2563EB] dark:text-[#60A5FA] shrink-0 w-9">
                    You:
                  </span>
                  <span className="text-[#0F172A] dark:text-[#EEF2FF] min-h-[18px] whitespace-pre-wrap">
                    {interimUserText.trim() ||
                      latestUserLine?.trim() ||
                      (status === 'live' ? 'Speak whenever you are ready…' : '—')}
                  </span>
                </div>
                <div className="flex gap-2">
                  <span className="font-semibold text-[#7C3AED] dark:text-[#A78BFA] shrink-0 w-9">
                    RAM:
                  </span>
                  <span className="text-slate-700 dark:text-[#CBD5F5] min-h-[18px] whitespace-pre-wrap">
                    {latestRamLine?.trim() || (status === 'live' ? 'Listening softly…' : '—')}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Optional live camera preview */}
          <div className={cameraOn ? 'rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-black' : 'hidden'}>
            <video ref={videoRef} playsInline muted className="w-full h-48 object-cover" />
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/50 text-sm text-red-800 dark:text-red-200">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Thumb-friendly Primary Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {status !== 'live' ? (
              <button
                type="button"
                disabled={status === 'connecting'}
                onClick={() => void startSession()}
                className="min-h-[52px] px-8 rounded-2xl bg-gradient-to-r from-[#2563EB] to-[#7C3AED] hover:from-[#1D4ED8] hover:to-[#6D28D9] text-white text-sm font-semibold inline-flex items-center gap-2.5 shadow-lg shadow-blue-600/25 transition-all cursor-pointer disabled:opacity-60"
              >
                <Mic className="w-5 h-5" />
                <span>{status === 'connecting' ? 'Starting Voice…' : 'Start Live Conversation'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  className={`min-h-[48px] min-w-[48px] px-4 rounded-xl border text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors ${
                    muted
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200'
                      : 'bg-slate-50 dark:bg-[#192330] border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7]'
                  }`}
                >
                  {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{muted ? 'Unmute' : 'Mute'}</span>
                </button>

                <button
                  type="button"
                  onClick={stopPlaybackQueue}
                  disabled={!isSpeaking}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#192330] text-xs font-medium text-[#141A23] dark:text-[#EDF2F7] inline-flex items-center gap-2 cursor-pointer disabled:opacity-40"
                >
                  <Hand className="w-4 h-4" />
                  <span>Interrupt</span>
                </button>

                <button
                  type="button"
                  onClick={() => void toggleCameraShare()}
                  className={`min-h-[48px] px-4 rounded-xl border text-xs font-medium inline-flex items-center gap-2 cursor-pointer ${
                    cameraOn
                      ? 'bg-[#2B4C7E]/12 border-[#2B4C7E]/50 text-[#2B4C7E] dark:text-[#8FB4EB]'
                      : 'bg-slate-50 dark:bg-[#192330] border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7]'
                  }`}
                  title="Share camera view with RAM (1 frame/sec)"
                >
                  {cameraOn ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
                  <span>{cameraOn ? 'Stop Cam' : 'Camera'}</span>
                </button>

                <button
                  type="button"
                  onClick={stopSession}
                  className="min-h-[48px] px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>End</span>
                </button>
              </>
            )}
          </div>

          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 text-center">
            Your microphone is only active when you start a live session or explicitly turn on “Hey RAM” while this app is open. Calls, SMS, and WhatsApp actions always wait for your confirmation.
          </p>
        </section>

        {/* Right: Live Transcript & Action Confirmations */}
        <section className="lg:col-span-6 space-y-4">
          {/* Action Proposals */}
          {deviceActions.length > 0 && (
            <div className="space-y-2.5">
              {deviceActions.slice(0, 4).map((act) => (
                <div
                  key={act.id}
                  className="p-4 rounded-xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#2B4C7E] dark:text-[#7FA4DF]">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Device Action · {act.action.replace('_', ' ')}</span>
                    </span>
                    <span className="text-slate-400 capitalize">{act.status}</span>
                  </div>
                  <div className="text-sm font-semibold text-[#141A23] dark:text-[#F0F4F8]">
                    {act.label}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{act.description}</p>
                  {act.payload.message && (
                    <p className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0D141C] text-xs text-[#1E2633] dark:text-[#DCE3EC] whitespace-pre-wrap">
                      {act.payload.message}
                    </p>
                  )}
                  {act.resultMessage && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">{act.resultMessage}</p>
                  )}
                  {act.status === 'pending' && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleConfirmDeviceAction(act)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Approve &amp; Run</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeviceActions((prev) =>
                            prev.map((d) => (d.id === act.id ? { ...d, status: 'dismissed' } : d))
                          )
                        }
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Memory & Task Proposals */}
          {proposals.slice(0, 3).map((prop) => (
            <div
              key={prop.id}
              className="p-4 rounded-xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#2B4C7E] dark:text-[#7FA4DF]">
                {prop.type === 'save_memory' ? (
                  <Brain className="w-3.5 h-3.5" />
                ) : (
                  <CalendarPlus className="w-3.5 h-3.5" />
                )}
                <span>{prop.type === 'save_memory' ? 'Save to memory?' : 'Add to tasks?'}</span>
              </div>
              <p className="mt-1 text-sm font-semibold text-[#141A23] dark:text-[#F0F4F8]">
                {prop.payload.title}
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                {prop.payload.content || prop.payload.notes}
              </p>
              {prop.status === 'pending' ? (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (prop.type === 'save_memory') onAcceptMemory(prop.payload);
                      if (prop.type === 'create_task') onAcceptTask(prop.payload);
                      setProposals((prev) =>
                        prev.map((p) => (p.id === prop.id ? { ...p, status: 'accepted' } : p))
                      );
                    }}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#2B4C7E] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Confirm</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setProposals((prev) =>
                        prev.map((p) => (p.id === prop.id ? { ...p, status: 'dismissed' } : p))
                      )
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  {prop.status === 'accepted' ? 'Saved.' : 'Dismissed.'}
                </p>
              )}
            </div>
          ))}

          {/* Verified calculations */}
          {calculations.length > 0 && (
            <div className="p-4 rounded-xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                <Calculator className="w-3.5 h-3.5" />
                <span>Verified math</span>
              </div>
              {calculations.map((c, idx) => (
                <div key={idx} className="text-xs font-mono tabular-nums flex justify-between gap-2">
                  <span className="truncate text-slate-600 dark:text-slate-300">{c.expression}</span>
                  <span className="font-medium text-[#141A23] dark:text-[#F0F4F8]">= {c.result}</span>
                </div>
              ))}
            </div>
          )}

          {/* Voice Conversation in Text */}
          <div className="rounded-3xl bg-white dark:bg-[#0D1528] border border-slate-200/80 dark:border-[#94A3D6]/14 flex flex-col max-h-[580px] overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-100 dark:border-[#94A3D6]/12 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquareText className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                <span className="text-xs font-semibold text-[#0F172A] dark:text-[#EEF2FF] truncate">
                  Voice conversation in text
                </span>
              </div>
              {transcripts.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs shrink-0">
                  {hasSpokenTranscript && onOpenVoiceInChat && voiceSessionIdRef.current && (
                    <button
                      type="button"
                      onClick={() => {
                        if (voiceSessionIdRef.current) {
                          onSyncVoiceConversation(voiceSessionIdRef.current, transcripts);
                          onOpenVoiceInChat(voiceSessionIdRef.current);
                        }
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#3B82F6]/12 text-[#1D4ED8] dark:text-[#7EB5FF] hover:bg-[#3B82F6]/20 font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <MessageSquareText className="w-3.5 h-3.5" />
                      <span>Open in Chat</span>
                    </button>
                  )}
                  {hasSpokenTranscript && (
                    <>
                      <button
                        type="button"
                        onClick={handleCopyTranscript}
                        className="min-h-[34px] px-2 rounded-lg text-slate-600 dark:text-[#93A4C7] hover:bg-slate-100 dark:hover:bg-[#131E38] inline-flex items-center gap-1 cursor-pointer transition-colors"
                        title="Copy conversation text"
                      >
                        {copiedTranscript ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedTranscript ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadTranscript}
                        className="min-h-[34px] px-2 rounded-lg text-slate-600 dark:text-[#93A4C7] hover:bg-slate-100 dark:hover:bg-[#131E38] inline-flex items-center gap-1 cursor-pointer transition-colors"
                        title="Download as text file"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>.txt</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      activeTurnRoleRef.current = null;
                      setInterimUserText('');
                      setTranscripts([]);
                    }}
                    className="min-h-[34px] px-2 rounded-lg text-slate-500 dark:text-[#8FA4CF] hover:text-red-600 dark:hover:text-red-400 cursor-pointer transition-colors"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 text-sm">
              {transcripts.length === 0 && !interimUserText ? (
                <div className="py-6 space-y-2.5 text-xs text-slate-500 dark:text-[#8FA4CF] leading-relaxed">
                  <p className="font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
                    Every spoken word from you and RAM appears here as text.
                  </p>
                  <p>Try saying:</p>
                  <ul className="space-y-1 pl-4 list-disc">
                    <li>“RAM, explain black holes in simple Telugu-English.”</li>
                    <li>“Set a 5 minute study timer for Python.”</li>
                    <li>“Send a WhatsApp message to my friend saying I will come tomorrow.”</li>
                    <li>“Check my battery status.”</li>
                  </ul>
                </div>
              ) : (
                <>
                  {transcripts.map((item) =>
                    item.role === 'system' ? (
                      <p
                        key={item.id}
                        className="text-[11px] text-center text-slate-500 dark:text-[#7B8EB5] italic py-1"
                      >
                        {item.text}
                      </p>
                    ) : item.role === 'user' ? (
                      <div key={item.id} className="flex flex-col items-end gap-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-[#2563EB] dark:text-[#60A5FA] font-medium px-1">
                          <span>You</span>
                          <span className="text-slate-400 dark:text-[#6D81AC] tabular-nums">
                            {new Date(item.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="max-w-[88%] rounded-2xl rounded-tr-sm px-3.5 py-2.5 bg-[#EFF6FF] dark:bg-[#13254A] border border-[#3B82F6]/25 text-[#0F172A] dark:text-[#EEF2FF] leading-relaxed whitespace-pre-wrap">
                          {item.text}
                        </p>
                      </div>
                    ) : (
                      <div key={item.id} className="flex flex-col items-start gap-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-[#7C3AED] dark:text-[#A78BFA] font-medium px-1">
                          <span>RAM</span>
                          <span className="text-slate-400 dark:text-[#6D81AC] tabular-nums">
                            {new Date(item.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="max-w-[90%] rounded-2xl rounded-tl-sm px-3.5 py-2.5 bg-[#F5F3FF]/80 dark:bg-[#151A36] border border-[#7C3AED]/20 text-[#1E293B] dark:text-[#E2E8F8] leading-relaxed whitespace-pre-wrap">
                          {item.text}
                        </p>
                      </div>
                    )
                  )}
                  {interimUserText.trim() && (
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-[11px] text-[#2563EB] dark:text-[#60A5FA] font-medium px-1">
                        You (speaking…)
                      </span>
                      <p className="max-w-[88%] rounded-2xl rounded-tr-sm px-3.5 py-2.5 bg-[#EFF6FF]/60 dark:bg-[#13254A]/60 border border-dashed border-[#3B82F6]/45 text-[#0F172A] dark:text-[#EEF2FF] leading-relaxed whitespace-pre-wrap">
                        {interimUserText}
                      </p>
                    </div>
                  )}
                </>
              )}
              <div ref={transcriptEndRef} />
            </div>

            {status === 'live' && (
              <form
                onSubmit={handleSendTextInLive}
                className="p-3 border-t border-slate-100 dark:border-[#94A3D6]/12 flex gap-2 bg-slate-50/60 dark:bg-[#080F1F]"
              >
                <input
                  type="text"
                  value={textFollowup}
                  onChange={(e) => setTextFollowup(e.target.value)}
                  placeholder="Type a message into this voice conversation…"
                  className="flex-1 min-h-[40px] px-3.5 py-2 text-xs rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-[#94A3D6]/18 text-[#0F172A] dark:text-[#EEF2FF] placeholder:text-slate-400 dark:placeholder:text-[#6D81AC] focus:outline-none focus:border-[#3B82F6]"
                />
                <button
                  type="submit"
                  disabled={!textFollowup.trim()}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-gradient-to-r from-[#2563EB] to-[#7C3AED] text-white flex items-center justify-center cursor-pointer disabled:opacity-40"
                  aria-label="Send text note"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
