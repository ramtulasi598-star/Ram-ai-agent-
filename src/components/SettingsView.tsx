import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  Copy,
  Download,
  History,
  LogOut,
  Moon,
  Plus,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  UserCircle2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AIProviderId,
  AIProviderStatus,
  CustomModelConfig,
  CustomModelVendor,
  LanguageStyle,
  PrivacySettings,
  ReasoningDepth,
  VendorStatusMap,
} from '../types.ts';
import { getVoiceProfile } from '../lib/voiceProfiles.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { ConfirmModal } from './ConfirmModal.tsx';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';
import { VoiceAgentPicker } from './VoiceAgentPicker.tsx';

interface SettingsViewProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  provider: AIProviderId;
  onProviderChange: (p: AIProviderId) => void;
  providers: AIProviderStatus[];
  vendorStatus: VendorStatusMap;
  onAddCustomModel: (model: Omit<CustomModelConfig, 'id' | 'createdAt'>) => void;
  onDeleteCustomModel: (id: string) => void;
  onOpenHistory: () => void;
  onOpenPhoneActions?: () => void;
  language: LanguageStyle;
  onLanguageChange: (lang: LanguageStyle) => void;
  depth: ReasoningDepth;
  onDepthChange: (d: ReasoningDepth) => void;
  useSevenStep: boolean;
  onToggleSevenStep: () => void;
  privacy: PrivacySettings;
  onUpdatePrivacy: (patch: Partial<PrivacySettings>) => void;
  wakeWordListening: boolean;
  onToggleWakeWord: () => void;
  authUser: User | null;
  isSigningIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onResetPrivacy: () => void;
}

type PermState = 'granted' | 'denied' | 'prompt' | 'unknown';

const MODEL_PRESETS: Array<{
  label: string;
  vendor: CustomModelVendor;
  modelId: string;
  note: string;
}> = [
  { label: 'Gemini 2.5 Pro', vendor: 'gemini', modelId: 'gemini-2.5-pro', note: 'Deep Google reasoning' },
  { label: 'GPT-4.1', vendor: 'openai', modelId: 'gpt-4.1', note: 'OpenAI flagship model' },
  { label: 'Claude Sonnet 4.5', vendor: 'anthropic', modelId: 'claude-sonnet-4-5', note: 'Anthropic balanced model' },
  { label: 'DeepSeek Chat', vendor: 'custom_openai_compatible', modelId: 'deepseek-chat', note: 'Via CUSTOM_AI_BASE_URL' },
  { label: 'Llama 3.3 70B', vendor: 'custom_openai_compatible', modelId: 'llama-3.3-70b-versatile', note: 'Via Groq / OpenRouter / custom' },
];

export function SettingsView({
  theme,
  onToggleTheme,
  provider,
  onProviderChange,
  providers,
  vendorStatus,
  onAddCustomModel,
  onDeleteCustomModel,
  onOpenHistory,
  onOpenPhoneActions,
  language,
  onLanguageChange,
  depth,
  onDepthChange,
  useSevenStep,
  onToggleSevenStep,
  privacy,
  onUpdatePrivacy,
  wakeWordListening,
  onToggleWakeWord,
  authUser,
  isSigningIn,
  onSignIn,
  onSignOut,
  onExportBackup,
  onImportBackup,
  onResetPrivacy,
}: SettingsViewProps) {
  const [copiedLaunchUrl, setCopiedLaunchUrl] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [showAddModel, setShowAddModel] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newVendor, setNewVendor] = useState<CustomModelVendor>('gemini');
  const [newModelId, setNewModelId] = useState('');
  const [newNote, setNewNote] = useState('');
  const [modelFormError, setModelFormError] = useState<string | null>(null);
  const [notifNotice, setNotifNotice] = useState<string | null>(null);
  const [permStates, setPermStates] = useState<Record<string, PermState>>({
    microphone: 'unknown',
    camera: 'unknown',
    geolocation: 'unknown',
    notifications: 'unknown',
  });

  const refreshPermissions = async () => {
    const next: Record<string, PermState> = {
      microphone: 'unknown',
      camera: 'unknown',
      geolocation: 'unknown',
      notifications:
        typeof window !== 'undefined' && 'Notification' in window
          ? (Notification.permission === 'default'
              ? 'prompt'
              : (Notification.permission as PermState))
          : 'unknown',
    };
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      for (const name of ['microphone', 'camera', 'geolocation'] as const) {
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
  }, []);

  const handleToggleBrowserNotifications = async () => {
    setNotifNotice(null);
    if (privacy.notificationsEnabled) {
      onUpdatePrivacy({ notificationsEnabled: false });
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifNotice('Browser notifications are not supported on this device.');
      return;
    }
    if (Notification.permission === 'granted') {
      onUpdatePrivacy({ notificationsEnabled: true });
      void refreshPermissions();
      return;
    }
    if (Notification.permission === 'denied') {
      setNotifNotice('Notifications are blocked in your browser settings. Enable them to receive timer alerts.');
      void refreshPermissions();
      return;
    }
    try {
      const result = await Notification.requestPermission();
      if (result === 'granted') {
        onUpdatePrivacy({ notificationsEnabled: true });
      } else {
        onUpdatePrivacy({ notificationsEnabled: false });
        setNotifNotice('Permission was not granted.');
      }
      void refreshPermissions();
    } catch {
      setNotifNotice('Could not request notification permission.');
    }
  };

  const handleSaveModel = () => {
    const label = newLabel.trim();
    const modelId = newModelId.trim();
    if (!label || !modelId) {
      setModelFormError('Please enter both a display name and a model ID.');
      return;
    }
    if (!/^[a-zA-Z0-9._:/-]{1,120}$/.test(modelId)) {
      setModelFormError('Model ID can only contain letters, numbers, dots, dashes, colons, slashes, and underscores.');
      return;
    }
    onAddCustomModel({
      label: label.slice(0, 50),
      vendor: newVendor,
      modelId,
      note: newNote.trim().slice(0, 120) || undefined,
    });
    setNewLabel('');
    setNewModelId('');
    setNewNote('');
    setModelFormError(null);
    setShowAddModel(false);
  };

  const launchVoiceUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?tab=voice&autostart=1`
      : '/?tab=voice&autostart=1';

  const cardClass =
    'p-5 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.08] space-y-4';

  const permBadgeClass = (state: PermState) => {
    if (state === 'granted') return 'text-emerald-600 dark:text-emerald-400';
    if (state === 'denied') return 'text-red-600 dark:text-red-400';
    return 'text-slate-500 dark:text-slate-400';
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6 pb-24 lg:pb-10">
      <div className="max-w-3xl mx-auto space-y-5">
        <header className="pb-5 border-b border-slate-200 dark:border-white/[0.08]">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#EEF2FF]">
            Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            AI models, voice &amp; language, theme, notifications, device permissions, and privacy.
          </p>
        </header>

        {/* AI Models */}
        <section className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#2563EB] dark:text-[#4F9DFF]" />
              <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
                AI Models &amp; Custom Models
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddModel((v) => !v);
                setModelFormError(null);
              }}
              className="min-h-[38px] px-3.5 rounded-xl bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] hover:from-[#2563EB] hover:to-[#6D28D9] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {showAddModel ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{showAddModel ? 'Close' : 'Add AI Model'}</span>
            </button>
          </div>

          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Add any Gemini, OpenAI (ChatGPT), Anthropic (Claude), or OpenAI-compatible model (OpenRouter, Groq, DeepSeek, Mistral, etc.) anytime. API keys stay strictly on the server—configure <code className="font-mono">OPENAI_API_KEY</code>, <code className="font-mono">ANTHROPIC_API_KEY</code>, or <code className="font-mono">CUSTOM_AI_BASE_URL</code> + <code className="font-mono">CUSTOM_AI_API_KEY</code> in the host platform&apos;s <strong>Settings &gt; Secrets</strong> panel.
          </p>

          {showAddModel && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#091022] border border-slate-200 dark:border-white/[0.08] space-y-3">
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Quick presets
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {MODEL_PRESETS.map((preset) => (
                    <button
                      key={preset.modelId}
                      type="button"
                      onClick={() => {
                        setNewLabel(preset.label);
                        setNewVendor(preset.vendor);
                        setNewModelId(preset.modelId);
                        setNewNote(preset.note);
                        setModelFormError(null);
                      }}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg text-xs bg-white dark:bg-[#131E38] border border-slate-200 dark:border-white/[0.08] hover:border-[#3B82F6] text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      + {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Display name
                  </label>
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="e.g. GPT-4.1 or DeepSeek"
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.1] focus:outline-none focus:border-[#3B82F6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Provider family
                  </label>
                  <select
                    value={newVendor}
                    onChange={(e) => setNewVendor(e.target.value as CustomModelVendor)}
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.1] cursor-pointer"
                  >
                    <option value="gemini">Google Gemini ({vendorStatus.gemini.configured ? 'Connected' : 'Needs key'})</option>
                    <option value="openai">OpenAI / ChatGPT ({vendorStatus.openai.configured ? 'Connected' : 'Needs key'})</option>
                    <option value="anthropic">Anthropic / Claude ({vendorStatus.anthropic.configured ? 'Connected' : 'Needs key'})</option>
                    <option value="custom_openai_compatible">Custom OpenAI-Compatible ({vendorStatus.custom_openai_compatible.configured ? 'Connected' : 'Needs URL & key'})</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Exact model ID
                  </label>
                  <input
                    type="text"
                    value={newModelId}
                    onChange={(e) => setNewModelId(e.target.value)}
                    placeholder="e.g. gpt-4.1, claude-sonnet-4-5, gemini-2.5-pro"
                    className="w-full min-h-[40px] px-3 py-2 text-xs font-mono rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.1] focus:outline-none focus:border-[#3B82F6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Short note (optional)
                  </label>
                  <input
                    type="text"
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder="e.g. Best for coding"
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.1] focus:outline-none focus:border-[#3B82F6]"
                  />
                </div>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Server secret used: <code className="font-mono">{vendorStatus[newVendor].envHint}</code>
              </div>

              {modelFormError && (
                <p className="text-xs text-red-600 dark:text-red-400">{modelFormError}</p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModel(false)}
                  className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveModel}
                  className="min-h-[38px] px-4 rounded-xl bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white text-xs font-semibold cursor-pointer"
                >
                  Save Model
                </button>
              </div>
            </div>
          )}

          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-sm">
            {providers.map((p) => {
              const selected = provider === p.id;
              return (
                <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onProviderChange(p.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">
                        {p.label}
                      </span>
                      <span className="text-xs text-slate-400">· {p.vendor}</span>
                      {p.isCustom && p.modelId && (
                        <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                          {p.modelId}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {p.note}
                    </div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-xs font-medium hidden sm:inline ${
                        p.configured
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {p.configured ? 'Connected' : 'No key'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onProviderChange(p.id)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                        selected
                          ? 'bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white'
                          : 'border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {selected ? 'Active' : 'Use'}
                    </button>
                    {p.isCustom && (
                      <button
                        type="button"
                        onClick={() => onDeleteCustomModel(p.id)}
                        className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        title="Remove custom model"
                        aria-label={`Remove ${p.label}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Cross-AI History Import Shortcut */}
        <section className="p-5 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 max-w-lg">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#7C3AED] dark:text-[#A78BFA]" />
              <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
                ChatGPT, Gemini &amp; Claude History
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Import your exported conversations into History so RAM can read, search, and remember details from them.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenHistory}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 hover:border-[#3B82F6]"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Open History &amp; Import</span>
          </button>
        </section>

        {/* Conversation, Voice & Theme */}
        <section className={cardClass}>
          <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
            Voice, Language &amp; Theme
          </h2>

          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-sm">
            <div className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">Theme</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Switch between Midnight Dark and clean Light mode.
                </div>
              </div>
              <div
                role="group"
                aria-label="Theme selection"
                className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#091022] border border-slate-200 dark:border-white/[0.08]"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (theme !== 'dark') onToggleTheme();
                  }}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    theme === 'dark'
                      ? 'bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Dark</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (theme !== 'light') onToggleTheme();
                  }}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    theme === 'light'
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Light</span>
                </button>
              </div>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">Language</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Used in both chat and live voice conversations.
                </div>
              </div>
              <select
                value={language}
                onChange={(e) => onLanguageChange(e.target.value as LanguageStyle)}
                aria-label="Preferred language"
                className="min-h-[38px] px-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-[#091022] border border-slate-200 dark:border-white/[0.1] cursor-pointer"
              >
                <option value="english">Simple English</option>
                <option value="telugu">Telugu</option>
                <option value="telugu_english">Telugu + English</option>
              </select>
            </div>

            <div className="py-3.5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">Voice agents</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Choose a cool classic male or female voice for Live Voice and Read Aloud.
                  </div>
                </div>
                <span className="text-xs font-medium text-[#2563EB] dark:text-[#7EB5FF] shrink-0">
                  {getVoiceProfile(privacy.preferredVoice).id} ·{' '}
                  {getVoiceProfile(privacy.preferredVoice).gender === 'male' ? 'Male' : 'Female'}
                </span>
              </div>
              <VoiceAgentPicker
                compact
                selectedVoice={privacy.preferredVoice}
                language={language}
                onSelectVoice={(voice) => onUpdatePrivacy({ preferredVoice: voice })}
              />
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">Reply depth</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Quick gives the fastest everyday replies.
                </div>
              </div>
              <select
                value={depth}
                onChange={(e) => onDepthChange(e.target.value as ReasoningDepth)}
                aria-label="Default reply depth"
                className="min-h-[38px] px-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-[#091022] border border-slate-200 dark:border-white/[0.1] cursor-pointer"
              >
                <option value="low">Quick</option>
                <option value="medium">Balanced</option>
                <option value="high">Deep</option>
              </select>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">
                  7-Step Deep Explanations
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Break complex questions into intuition, logic, examples, and next steps.
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleSevenStep}
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer shrink-0 ${
                  useSevenStep
                    ? 'bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white'
                    : 'border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                }`}
              >
                {useSevenStep ? 'On' : 'Off'}
              </button>
            </div>
          </div>
        </section>

        {/* Notifications */}
        <section className={cardClass}>
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#2563EB] dark:text-[#4F9DFF]" />
            <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
              Notifications
            </h2>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-sm">
            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">
                  Timer &amp; reminder alerts
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Shows browser alerts when a timer ends. Background push when closed requires a native app.
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleBrowserNotifications()}
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer shrink-0 ${
                  privacy.notificationsEnabled
                    ? 'bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white'
                    : 'border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                }`}
              >
                {privacy.notificationsEnabled ? 'On' : 'Off'}
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">
                  Gentle reminder chime
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Plays a soft sound when your active countdown timer finishes.
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdatePrivacy({
                    reminderChimeEnabled: privacy.reminderChimeEnabled === false,
                  })
                }
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer shrink-0 ${
                  privacy.reminderChimeEnabled !== false
                    ? 'bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white'
                    : 'border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                }`}
              >
                {privacy.reminderChimeEnabled !== false ? 'On' : 'Off'}
              </button>
            </div>
          </div>
          {notifNotice && (
            <p className="text-xs text-amber-600 dark:text-amber-400">{notifNotice}</p>
          )}
        </section>

        {/* Mobile Device Permissions */}
        <section className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#7C3AED] dark:text-[#A78BFA]" />
              <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
                Mobile Device Permissions
              </h2>
            </div>
            <PWAInstallButton compact />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            {(
              [
                ['Microphone', permStates.microphone],
                ['Camera', permStates.camera],
                ['Location', permStates.geolocation],
                ['Notifications', permStates.notifications],
              ] as Array<[string, PermState]>
            ).map(([label, state]) => (
              <div
                key={label}
                className="p-3 rounded-xl bg-slate-50 dark:bg-[#091022] border border-slate-200 dark:border-white/[0.06]"
              >
                <div className="text-slate-500 dark:text-slate-400">{label}</div>
                <div className={`mt-0.5 font-semibold capitalize ${permBadgeClass(state)}`}>
                  {state}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => void refreshPermissions()}
              className="text-xs font-medium text-[#2563EB] dark:text-[#4F9DFF] hover:underline cursor-pointer"
            >
              Refresh permission status
            </button>
            {onOpenPhoneActions && (
              <button
                type="button"
                onClick={onOpenPhoneActions}
                className="min-h-[38px] px-3.5 rounded-xl bg-slate-100 dark:bg-[#131E38] hover:bg-[#3B82F6] text-[#2563EB] dark:text-[#7EB5FF] hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>Open Phone Actions</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Install RAM to your home screen, then long-press its icon and tap <strong>Talk to RAM</strong> to open live voice immediately.
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={launchVoiceUrl}
                aria-label="Direct live voice launch URL"
                className="flex-1 min-h-[38px] px-3 py-2 text-xs font-mono rounded-xl bg-slate-50 dark:bg-[#091022] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300"
              />
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(launchVoiceUrl);
                  setCopiedLaunchUrl(true);
                  setTimeout(() => setCopiedLaunchUrl(false), 1800);
                }}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {copiedLaunchUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLaunchUrl ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Privacy & Backup */}
        <section className={cardClass}>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#2563EB] dark:text-[#4F9DFF]" />
            <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
              Privacy &amp; Local Backup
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
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer shrink-0 ${
                  wakeWordListening
                    ? 'bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white'
                    : 'border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                }`}
              >
                {wakeWordListening ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">
                  Remember previous conversations in new chats
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Shares key details from past chat and voice history when you start a new conversation.
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdatePrivacy({
                    rememberPreviousChats: privacy.rememberPreviousChats === false,
                  })
                }
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer shrink-0 ${
                  privacy.rememberPreviousChats !== false
                    ? 'bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white'
                    : 'border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                }`}
              >
                {privacy.rememberPreviousChats !== false ? 'On' : 'Off'}
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">
                  Use saved memory during live voice
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Shares only enabled memories for context.
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdatePrivacy({ injectMemoryInVoice: !privacy.injectMemoryInVoice })
                }
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer shrink-0 ${
                  privacy.injectMemoryInVoice
                    ? 'bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white'
                    : 'border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                }`}
              >
                {privacy.injectMemoryInVoice ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onExportBackup}
                className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-[#3B82F6]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Backup</span>
              </button>
              <label className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-[#3B82F6]">
                <Upload className="w-3.5 h-3.5" />
                <span>Import Backup</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportBackup(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <button
              type="button"
              onClick={() => setResetOpen(true)}
              className="text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
            >
              Reset privacy preferences
            </button>
          </div>
        </section>

        {/* Account Profile (identity only) */}
        <section className={cardClass}>
          <div className="flex items-center gap-2">
            <UserCircle2 className="w-4 h-4 text-[#2563EB] dark:text-[#4F9DFF]" />
            <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
              Account Profile
            </h2>
          </div>

          {authUser ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <div>
                <div className="font-medium text-[#0F172A] dark:text-[#EEF2FF]">
                  {authUser.displayName || authUser.email || 'Signed in with Google'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {authUser.email} · Identity sign-in only (no Gmail inbox access).
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-red-400"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm">
                Sign in with your Google / Gmail ID. RAM does not access your Gmail inbox.
              </p>
              <GoogleSignInButton onClick={onSignIn} disabled={isSigningIn} />
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        open={resetOpen}
        title="Reset privacy preferences?"
        description="This turns off wake-word listening and resets voice/device privacy toggles to safe defaults. Your memories and tasks remain intact."
        confirmLabel="Reset"
        destructive
        onCancel={() => setResetOpen(false)}
        onConfirm={() => {
          onResetPrivacy();
          setResetOpen(false);
        }}
      />
    </div>
  );
}
