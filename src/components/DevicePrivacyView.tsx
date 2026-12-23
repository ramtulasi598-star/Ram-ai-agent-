import { useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
  Bell,
  CalendarPlus,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Search,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import type { AIProviderStatus, PrivacySettings } from '../types.ts';
import {
  downloadCalendarIcs,
  readBatteryStatus,
  readCurrentLocation,
  resolveAppLaunchUrl,
} from '../lib/deviceActions.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { ConfirmModal } from './ConfirmModal.tsx';

interface DevicePrivacyViewProps {
  privacy: PrivacySettings;
  providers: AIProviderStatus[];
  onUpdatePrivacy: (patch: Partial<PrivacySettings>) => void;
  wakeWordListening: boolean;
  onToggleWakeWord: () => void;
  onStartTimer: (label: string, seconds: number) => void;
  onAskRamWithImage: (prompt: string, base64: string, mimeType: string) => void;
  onResetPrivacy: () => void;
}

type PermState = 'granted' | 'denied' | 'prompt' | 'unknown';

interface PendingAction {
  title: string;
  description: string;
  confirmLabel: string;
  run: () => void;
}

export function DevicePrivacyView({
  privacy,
  providers,
  onUpdatePrivacy,
  wakeWordListening,
  onToggleWakeWord,
  onStartTimer,
  onAskRamWithImage,
  onResetPrivacy,
}: DevicePrivacyViewProps) {
  const [batteryText, setBatteryText] = useState<string>('Tap Check Battery to inspect.');
  const [locationText, setLocationText] = useState<string>('Tap Check Location to inspect.');
  const [phoneInput, setPhoneInput] = useState('');
  const [msgInput, setMsgInput] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [navInput, setNavInput] = useState('');
  const [appInput, setAppInput] = useState('YouTube');
  const [timerMin, setTimerMin] = useState('5');
  const [calTitle, setCalTitle] = useState('');
  const [calDate, setCalDate] = useState(new Date().toISOString().slice(0, 10));

  const [showBlueprint, setShowBlueprint] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [copiedLaunchUrl, setCopiedLaunchUrl] = useState(false);

  const launchVoiceUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?tab=voice&autostart=1`
      : '/?tab=voice&autostart=1';

  const [permStates, setPermStates] = useState<Record<string, PermState>>({
    microphone: 'unknown',
    camera: 'unknown',
    geolocation: 'unknown',
    notifications: 'unknown',
  });

  const [camActive, setCamActive] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);

  const refreshPermissions = async () => {
    const next: Record<string, PermState> = {
      microphone: 'unknown',
      camera: 'unknown',
      geolocation: 'unknown',
      notifications:
        typeof window !== 'undefined' && 'Notification' in window
          ? Notification.permission === 'default'
            ? 'prompt'
            : (Notification.permission as PermState)
          : 'unknown',
    };
    if (navigator.permissions?.query) {
      const names = ['microphone', 'camera', 'geolocation'] as const;
      for (const name of names) {
        try {
          const res = await navigator.permissions.query({ name: name as PermissionName });
          next[name] = res.state as PermState;
        } catch {
          next[name] = 'unknown';
        }
      }
    }
    setPermStates(next);
  };

  useEffect(() => {
    void refreshPermissions();
    return () => {
      if (camStreamRef.current) {
        camStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const toggleCamera = async () => {
    setCamError(null);
    if (camActive) {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setCamActive(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      camStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCamActive(true);
      onUpdatePrivacy({ allowCameraAccess: true });
      void refreshPermissions();
    } catch {
      setCamError('Camera permission denied or unavailable on this device.');
    }
  };

  const snapAndAsk = () => {
    const video = videoRef.current;
    if (!video || !camActive) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const base64 = dataUrl.split(',')[1];
    if (base64) {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
      setCamActive(false);
      onAskRamWithImage('What do you see in this photo? Analyze it clearly and helpfully.', base64, 'image/jpeg');
    }
  };

  const openHref = (url: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const cardClass =
    'p-5 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.08]';
  const inputClass =
    'min-h-[42px] px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#091022] border border-slate-200 dark:border-white/[0.1] text-[#0F172A] dark:text-[#EEF2FF] focus:outline-none focus:border-[#3B82F6]';

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6 pb-24 lg:pb-10">
      <div className="max-w-4xl mx-auto space-y-5">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/[0.08]">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#EEF2FF]">
              Phone Actions
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Calling, apps, reminders, calendar, navigation, search, camera, and permissions. Sensitive actions always ask for confirmation first.
            </p>
          </div>
          <PWAInstallButton />
        </header>

        {/* Quick Phone Actions with Confirmation */}
        <section className={`${cardClass} space-y-5`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
              Calling, Messaging &amp; Apps
            </h2>
            <span className="text-xs font-medium text-[#2563EB] dark:text-[#4F9DFF]">
              Confirmation required
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Call / SMS / WhatsApp */}
            <div className="space-y-2.5">
              <input
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="Phone number (with country code)"
                className={`w-full tabular-nums ${inputClass}`}
              />
              <input
                type="text"
                value={msgInput}
                onChange={(e) => setMsgInput(e.target.value)}
                placeholder="Message text for SMS or WhatsApp"
                className={`w-full ${inputClass}`}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!phoneInput.trim()}
                  onClick={() => {
                    const sanitized = phoneInput.replace(/[^\d+]/g, '');
                    setPendingAction({
                      title: `Call ${sanitized}?`,
                      description: 'RAM will open your phone dialer with this number ready to call.',
                      confirmLabel: 'Open Dialer',
                      run: () => {
                        window.location.href = `tel:${sanitized}`;
                      },
                    });
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 hover:border-[#3B82F6]"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const sanitized = phoneInput.replace(/[^\d+]/g, '');
                    setPendingAction({
                      title: sanitized ? `Send SMS to ${sanitized}?` : 'Open SMS composer?',
                      description: msgInput.trim()
                        ? `RAM will open your SMS app with: "${msgInput.trim()}"`
                        : 'RAM will open your default SMS app.',
                      confirmLabel: 'Open SMS',
                      run: () => {
                        window.location.href = sanitized
                          ? `sms:${sanitized}?body=${encodeURIComponent(msgInput)}`
                          : `sms:?body=${encodeURIComponent(msgInput)}`;
                      },
                    });
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-[#3B82F6]"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>SMS</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const sanitized = phoneInput.replace(/\D/g, '');
                    setPendingAction({
                      title: sanitized ? `Message ${sanitized} on WhatsApp?` : 'Open WhatsApp?',
                      description: msgInput.trim()
                        ? `RAM will open WhatsApp with: "${msgInput.trim()}"`
                        : 'RAM will launch WhatsApp in a new tab or app.',
                      confirmLabel: 'Open WhatsApp',
                      run: () =>
                        openHref(
                          sanitized
                            ? `https://wa.me/${sanitized}?text=${encodeURIComponent(msgInput)}`
                            : `https://wa.me/?text=${encodeURIComponent(msgInput)}`
                        ),
                    });
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </button>
              </div>
            </div>

            {/* Search, Navigation, App Launch, Timer & Calendar */}
            <div className="space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Web search query"
                  className={`flex-1 ${inputClass}`}
                />
                <button
                  type="button"
                  disabled={!searchInput.trim()}
                  onClick={() =>
                    openHref(`https://www.google.com/search?q=${encodeURIComponent(searchInput)}`)
                  }
                  className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 hover:border-[#3B82F6]"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Search</span>
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={navInput}
                  onChange={(e) => setNavInput(e.target.value)}
                  placeholder="Navigate to place or address"
                  className={`flex-1 ${inputClass}`}
                />
                <button
                  type="button"
                  disabled={!navInput.trim()}
                  onClick={() => {
                    const destination = navInput.trim();
                    setPendingAction({
                      title: `Navigate to "${destination}"?`,
                      description: 'RAM will open Google Maps directions to this destination.',
                      confirmLabel: 'Open Maps',
                      run: () =>
                        openHref(
                          `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`
                        ),
                    });
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 hover:border-[#3B82F6]"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Go</span>
                </button>
              </div>

              <div className="flex gap-2">
                <select
                  value={appInput}
                  onChange={(e) => setAppInput(e.target.value)}
                  aria-label="Choose app to open"
                  className={`flex-1 ${inputClass} cursor-pointer`}
                >
                  <option value="YouTube">YouTube</option>
                  <option value="Google Maps">Google Maps</option>
                  <option value="Gmail">Gmail</option>
                  <option value="Google Calendar">Google Calendar</option>
                  <option value="Spotify">Spotify</option>
                  <option value="GitHub">GitHub</option>
                  <option value="Google Drive">Google Drive</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const target = appInput;
                    setPendingAction({
                      title: `Open ${target}?`,
                      description: `RAM will launch ${target} outside this app.`,
                      confirmLabel: `Open ${target}`,
                      run: () => openHref(resolveAppLaunchUrl(target).url),
                    });
                  }}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium cursor-pointer hover:border-[#3B82F6]"
                >
                  Open
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={timerMin}
                  onChange={(e) => setTimerMin(e.target.value)}
                  aria-label="Timer minutes"
                  className={`w-20 tabular-nums ${inputClass}`}
                />
                <button
                  type="button"
                  onClick={() => onStartTimer('Reminder Timer', Math.max(1, Number(timerMin) || 5) * 60)}
                  className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer hover:border-[#3B82F6]"
                >
                  <Timer className="w-3.5 h-3.5" />
                  <span>Start {timerMin}m Reminder</span>
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={calTitle}
                  onChange={(e) => setCalTitle(e.target.value)}
                  placeholder="Calendar event title"
                  className={`flex-1 ${inputClass}`}
                />
                <input
                  type="date"
                  value={calDate}
                  onChange={(e) => setCalDate(e.target.value)}
                  aria-label="Calendar event date"
                  className={`px-2 text-xs tabular-nums ${inputClass}`}
                />
                <button
                  type="button"
                  disabled={!calTitle.trim()}
                  onClick={() => downloadCalendarIcs(calTitle, calDate)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 hover:border-[#3B82F6]"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  <span>.ics</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Notifications (honest capability boundary) */}
        <section className={`${cardClass} space-y-2.5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
              <Bell className="w-4 h-4 text-[#7C3AED] dark:text-[#A78BFA]" />
              <span>Reading Phone Notifications</span>
            </div>
            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
              Native Android required
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Web browsers cannot read notifications from other apps for security reasons. Reading incoming notifications requires wrapping RAM in a native Android Kotlin app with an explicitly approved <code className="font-mono">NotificationListenerService</code> permission.
          </p>
        </section>

        {/* Live Hardware Sensors */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className={`${cardClass} space-y-3`}>
            <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
              <BatteryCharging className="w-4 h-4 text-[#2563EB] dark:text-[#4F9DFF]" />
              <span>Battery Status</span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">{batteryText}</p>
            <button
              type="button"
              onClick={() => void readBatteryStatus().then((r) => setBatteryText(r.message))}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-[#0F172A] dark:text-[#EEF2FF] hover:border-[#3B82F6] cursor-pointer"
            >
              Check Battery
            </button>
          </div>

          <div className={`${cardClass} space-y-3`}>
            <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
              <MapPin className="w-4 h-4 text-[#2563EB] dark:text-[#4F9DFF]" />
              <span>Location Services</span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">{locationText}</p>
            <button
              type="button"
              onClick={() =>
                void readCurrentLocation().then((r) => {
                  setLocationText(r.message);
                  if (r.ok) onUpdatePrivacy({ allowLocationAccess: true });
                  void refreshPermissions();
                })
              }
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-[#0F172A] dark:text-[#EEF2FF] hover:border-[#3B82F6] cursor-pointer"
            >
              Check Location
            </button>
          </div>
        </section>

        {/* Camera Snapshot */}
        <section className={`${cardClass} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
              <Camera className="w-4 h-4 text-[#2563EB] dark:text-[#4F9DFF]" />
              <span>Camera — Snap &amp; Ask RAM</span>
            </div>
            <button
              type="button"
              onClick={() => void toggleCamera()}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium cursor-pointer hover:border-[#3B82F6]"
            >
              {camActive ? 'Stop Camera' : 'Open Camera'}
            </button>
          </div>
          {camError && <p className="text-xs text-red-600 dark:text-red-400">{camError}</p>}
          <div className={camActive ? 'space-y-3' : 'hidden'}>
            <video ref={videoRef} playsInline muted className="w-full max-h-72 rounded-xl bg-black object-cover" />
            <button
              type="button"
              onClick={snapAndAsk}
              className="min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white text-xs font-semibold cursor-pointer"
            >
              Capture &amp; Analyze with RAM
            </button>
          </div>
        </section>

        {/* Wake-word & Privacy Controls */}
        <section className={`${cardClass} space-y-4`}>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#2563EB] dark:text-[#4F9DFF]" />
            <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
              Permissions &amp; Listening Controls
            </h2>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-sm">
            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">
                  “Hey RAM” wake phrase (while app is open)
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Listens visibly only while this tab is active.
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleWakeWord}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer shrink-0 ${
                  wakeWordListening
                    ? 'bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white'
                    : 'border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200'
                }`}
              >
                {wakeWordListening ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">
                  Use saved memory during live voice calls
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Shares only enabled non-sensitive memories for continuity.
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdatePrivacy({ injectMemoryInVoice: !privacy.injectMemoryInVoice })
                }
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer shrink-0 ${
                  privacy.injectMemoryInVoice
                    ? 'bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white'
                    : 'border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200'
                }`}
              >
                {privacy.injectMemoryInVoice ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-white/[0.06]">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <span>Microphone: <strong className="capitalize">{permStates.microphone}</strong></span>
              <span>Camera: <strong className="capitalize">{permStates.camera}</strong></span>
              <span>Location: <strong className="capitalize">{permStates.geolocation}</strong></span>
              <span>Notifications: <strong className="capitalize">{permStates.notifications}</strong></span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void refreshPermissions()}
                className="text-[#2563EB] dark:text-[#4F9DFF] hover:underline cursor-pointer"
              >
                Refresh
              </button>
              <button
                type="button"
                onClick={() => setResetConfirmOpen(true)}
                className="text-red-600 dark:text-red-400 hover:underline cursor-pointer"
              >
                Reset prefs
              </button>
            </div>
          </div>
        </section>

        {/* Home-Screen Quick Launch */}
        <section className={`${cardClass} space-y-3`}>
          <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
            Android Home-Screen Quick Launch
          </h2>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Install RAM to your home screen, then long-press its icon and tap <strong>Talk to RAM</strong> to open live voice immediately.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={launchVoiceUrl}
              aria-label="Direct live voice launch URL"
              className={`flex-1 text-xs font-mono ${inputClass}`}
            />
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(launchVoiceUrl);
                setCopiedLaunchUrl(true);
                setTimeout(() => setCopiedLaunchUrl(false), 1800);
              }}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {copiedLaunchUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedLaunchUrl ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>
        </section>

        {/* Connected AI Models snapshot */}
        <section className={`${cardClass} space-y-3`}>
          <div>
            <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
              Connected AI Models
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              All model keys stay strictly on the server via Settings &gt; Secrets.
            </p>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-sm">
            {providers.map((p) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">
                    {p.label}{' '}
                    <span className="text-xs font-normal text-slate-400">· {p.vendor}</span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{p.note}</div>
                </div>
                <span
                  className={`text-xs font-medium shrink-0 ${
                    p.configured
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {p.configured ? 'Connected' : 'Not set'}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Honest Capability Boundary + Native Android Blueprint */}
        <section className={`${cardClass} space-y-3`}>
          <button
            type="button"
            onClick={() => setShowBlueprint((v) => !v)}
            className="w-full flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
                Android Web App vs. Native APK Capabilities
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Clear breakdown of what runs right now vs. OS-level features requiring a native Android Kotlin build.
              </p>
            </div>
            {showBlueprint ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
          </button>

          {showBlueprint && (
            <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="font-semibold text-[#0F172A] dark:text-[#EEF2FF] mb-1.5">
                    Working right now in this Android PWA
                  </div>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>Real-time Gemini Live voice conversations with interruption</li>
                    <li>English, Telugu, and Telugu-English mixed speech</li>
                    <li>Opt-in “Hey RAM” wake phrase while the app is open</li>
                    <li>Installable home-screen app + offline local memory/tasks</li>
                    <li>Dialer, SMS, WhatsApp, Maps, Search, YouTube &amp; Calendar (.ics) intents</li>
                    <li>Camera snapshot analysis, Battery &amp; Location APIs</li>
                  </ul>
                </div>
                <div>
                  <div className="font-semibold text-[#0F172A] dark:text-[#EEF2FF] mb-1.5">
                    Requires a native Android Studio (Kotlin) APK
                  </div>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>Screen-off wake word via <code>ForegroundService</code></li>
                    <li>Reading notifications via <code>NotificationListenerService</code></li>
                    <li>UI automation via disclosed <code>AccessibilityService</code></li>
                    <li>Silent Contacts lookup via <code>READ_CONTACTS</code></li>
                    <li>Direct system settings toggles &amp; installed package launcher</li>
                  </ul>
                </div>
              </div>
              <pre className="p-3.5 rounded-xl bg-[#060B18] border border-white/[0.08] text-[#E6EDF3] overflow-x-auto font-mono text-[11px] leading-relaxed">
{`// Recommended Native Android Wrapper (Kotlin)
// 1. Load RAM PWA or native Compose UI pointing to /ws/live
// 2. AndroidManifest permissions:
//    RECORD_AUDIO, FOREGROUND_SERVICE, FOREGROUND_SERVICE_MICROPHONE,
//    POST_NOTIFICATIONS, CALL_PHONE (only after user confirmation)
// 3. VoiceService : Service() -> startForeground(ID, persistentNotification)
//    Streams 16kHz AudioRecord PCM -> wss://<your-host>/ws/live
// 4. Intent bridge handles Intent.ACTION_DIAL, ACTION_SENDTO, CalendarContract`}
              </pre>
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        open={Boolean(pendingAction)}
        title={pendingAction?.title ?? ''}
        description={pendingAction?.description ?? ''}
        confirmLabel={pendingAction?.confirmLabel ?? 'Continue'}
        onCancel={() => setPendingAction(null)}
        onConfirm={() => {
          const run = pendingAction?.run;
          setPendingAction(null);
          run?.();
        }}
      />

      <ConfirmModal
        open={resetConfirmOpen}
        title="Reset privacy preferences?"
        description="This turns off wake-word listening and resets voice/device privacy toggles to safe defaults. Your memories and tasks remain intact."
        confirmLabel="Reset"
        destructive
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={() => {
          onResetPrivacy();
          setResetConfirmOpen(false);
        }}
      />
    </div>
  );
}
