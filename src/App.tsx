import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  History,
  Menu,
  MessageSquare,
  Mic,
  Settings,
  Timer,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AIProviderId,
  AIProviderStatus,
  AttachmentPayload,
  CalcHistoryItem,
  ChatMessage,
  ChatResponseBody,
  Conversation,
  CustomModelConfig,
  LanguageStyle,
  LiveTranscriptItem,
  MemoryCategory,
  MemoryItem,
  PrivacySettings,
  ProjectItem,
  ProposedAction,
  RamMode,
  ReasoningDepth,
  TaskCategory,
  TaskItem,
  TaskPriority,
  ToolMode,
  VendorStatusMap,
} from './types.ts';
import {
  DEFAULT_PRIVACY_SETTINGS,
  exportRamBackup,
  loadCalcHistory,
  loadConversations,
  loadCustomModels,
  loadMemories,
  loadPrivacySettings,
  loadProjects,
  loadTasks,
  loadTheme,
  saveCalcHistory,
  saveConversations,
  saveCustomModels,
  saveMemories,
  savePrivacySettings,
  saveProjects,
  saveTasks,
  saveTheme,
  type RamBackupBundle,
} from './lib/storage.ts';
import { playGentleChime } from './lib/deviceActions.ts';
import { buildPreviousConversationsContext } from './lib/conversationContext.ts';
import { mergeImportedConversations } from './lib/historyImporter.ts';
import {
  signInWithGoogle,
  signOutAccount,
  subscribeToAuth,
} from './lib/firebaseAuth.ts';
import { Sidebar, type WorkspaceTab } from './components/Sidebar.tsx';
import { ChatView } from './components/ChatView.tsx';
import { VoiceView } from './components/VoiceView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { DevicePrivacyView } from './components/DevicePrivacyView.tsx';
import { MemoryView } from './components/MemoryView.tsx';
import { TasksView } from './components/TasksView.tsx';
import { ProjectsView } from './components/ProjectsView.tsx';
import { DataLabView } from './components/DataLabView.tsx';
import { ToolsView } from './components/ToolsView.tsx';
import { ConfirmModal } from './components/ConfirmModal.tsx';
import { OfflineIndicator } from './components/PWAInstallButton.tsx';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

interface WakeRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('voice');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  // Always start a brand-new conversation on open/login; previous ones live safely in History.
  const [activeConvId, setActiveConvId] = useState<string | null>(null);

  const [memories, setMemories] = useState<MemoryItem[]>(() => loadMemories());
  const [tasks, setTasks] = useState<TaskItem[]>(() => loadTasks());
  const [projects, setProjects] = useState<ProjectItem[]>(() => loadProjects());
  const [calcHistory, setCalcHistory] = useState<CalcHistoryItem[]>(() => loadCalcHistory());
  const [privacy, setPrivacy] = useState<PrivacySettings>(() => loadPrivacySettings());

  const [mode, setMode] = useState<RamMode>('idea');
  const [language, setLanguage] = useState<LanguageStyle>(() => loadPrivacySettings().preferredLanguage);
  const [depth, setDepth] = useState<ReasoningDepth>('low');
  const [toolMode, setToolMode] = useState<ToolMode>('none');
  const [provider, setProvider] = useState<AIProviderId>('gemini_fast');
  const [customModels, setCustomModels] = useState<CustomModelConfig[]>(() => loadCustomModels());
  const [vendorStatus, setVendorStatus] = useState<VendorStatusMap>({
    gemini: { configured: true, label: 'Google Gemini', envHint: 'GEMINI_API_KEY' },
    openai: { configured: false, label: 'OpenAI (ChatGPT)', envHint: 'OPENAI_API_KEY' },
    anthropic: { configured: false, label: 'Anthropic (Claude)', envHint: 'ANTHROPIC_API_KEY' },
    custom_openai_compatible: {
      configured: false,
      label: 'Custom OpenAI-Compatible',
      envHint: 'CUSTOM_AI_BASE_URL & CUSTOM_AI_API_KEY',
    },
  });
  const [providers, setProviders] = useState<AIProviderStatus[]>([
    { id: 'gemini_fast', label: 'Gemini Fast', vendor: 'Google', vendorKey: 'gemini', configured: true, note: 'Fast everyday chat' },
    { id: 'gemini_helium', label: 'Gemini Helium', vendor: 'Google', vendorKey: 'gemini', configured: true, note: 'Balanced & tools' },
    { id: 'gemini_hydrogen', label: 'Gemini Hydrogen', vendor: 'Google Cloud', vendorKey: 'gemini', configured: true, note: 'Deep reasoning' },
    { id: 'openai_chatgpt', label: 'ChatGPT (OpenAI)', vendor: 'OpenAI', vendorKey: 'openai', configured: false, note: 'Add OPENAI_API_KEY in Settings > Secrets' },
    { id: 'anthropic_claude', label: 'Claude (Anthropic)', vendor: 'Anthropic', vendorKey: 'anthropic', configured: false, note: 'Add ANTHROPIC_API_KEY in Settings > Secrets' },
  ]);
  const [useSevenStep, setUseSevenStep] = useState(false);
  const [projectContext, setProjectContext] = useState<string | undefined>(undefined);
  const [draftPrompt, setDraftPrompt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [deleteConvTarget, setDeleteConvTarget] = useState<Conversation | null>(null);

  const [wakeWordListening, setWakeWordListening] = useState(false);
  const [voiceAutoStartSignal, setVoiceAutoStartSignal] = useState(0);
  const wakeRecRef = useRef<WakeRecognition | null>(null);
  const wakeActiveRef = useRef(false);

  const [activeTimer, setActiveTimer] = useState<{ label: string; remainingSec: number } | null>(
    null
  );

  // Identity-only Google / Gmail ID sign-in state (no Gmail inbox access)
  const [authChecking, setAuthChecking] = useState(true);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3400);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    saveMemories(memories);
  }, [memories]);

  useEffect(() => {
    saveTasks(tasks);
  }, [tasks]);

  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  useEffect(() => {
    saveCalcHistory(calcHistory);
  }, [calcHistory]);

  const privacyRef = useRef(privacy);
  useEffect(() => {
    privacyRef.current = privacy;
    savePrivacySettings(privacy);
    setLanguage(privacy.preferredLanguage);
  }, [privacy]);

  useEffect(() => {
    saveCustomModels(customModels);
  }, [customModels]);

  // Fetch real server-configured AI provider statuses
  useEffect(() => {
    let active = true;
    fetch('/api/providers')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { providers?: AIProviderStatus[]; vendorStatus?: VendorStatusMap } | null) => {
        if (active && data?.providers && Array.isArray(data.providers)) {
          setProviders(data.providers);
        }
        if (active && data?.vendorStatus) {
          setVendorStatus(data.vendorStatus);
        }
      })
      .catch(() => {
        // Keep defaults if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const allProviders = useMemo<AIProviderStatus[]>(() => {
    const customEntries: AIProviderStatus[] = customModels.map((m) => {
      const status = vendorStatus[m.vendor];
      return {
        id: m.id,
        label: m.label,
        vendor: status?.label || m.vendor,
        vendorKey: m.vendor,
        modelId: m.modelId,
        configured: Boolean(status?.configured),
        note:
          m.note ||
          (status?.configured
            ? `Connected via ${status.envHint}`
            : `Add ${status?.envHint || 'API key'} in Settings > Secrets`),
        isCustom: true,
      };
    });
    return [...providers, ...customEntries];
  }, [customModels, providers, vendorStatus]);

  const handleAddCustomModel = useCallback(
    (entry: Omit<CustomModelConfig, 'id' | 'createdAt'>) => {
      const id = makeId('model');
      const created: CustomModelConfig = {
        ...entry,
        id,
        createdAt: new Date().toISOString(),
      };
      setCustomModels((prev) => [created, ...prev]);
      setProvider(id);
      showToast(`Added ${entry.label} to your AI models.`);
    },
    [showToast]
  );

  const handleDeleteCustomModel = useCallback(
    (id: string) => {
      setCustomModels((prev) => prev.filter((m) => m.id !== id));
      setProvider((prev) => (prev === id ? 'gemini_fast' : prev));
      showToast('Custom model removed.');
    },
    [showToast]
  );

  // Initialize identity-only Firebase Auth listener
  useEffect(() => {
    const unsubscribe = subscribeToAuth((user) => {
      setAuthUser(user);
      setAuthChecking(false);
      // Every fresh login opens a clean new session while keeping prior conversations in History
      if (user) {
        setActiveConvId(null);
        setProjectContext(undefined);
      }
    });
    return unsubscribe;
  }, []);

  const handleSignIn = useCallback(async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const user = await signInWithGoogle();
      setAuthUser(user);
      setActiveConvId(null);
      setProjectContext(undefined);
      setActiveTab('voice');
      showToast(`Signed in as ${user.email || 'Google account'} — starting a new session.`);
    } catch {
      setAuthError('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
    } finally {
      setIsSigningIn(false);
    }
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    stopWakeWord();
    await signOutAccount();
    setAuthUser(null);
    setActiveConvId(null);
    setProjectContext(undefined);
    showToast('Signed out.');
  }, [showToast]);

  // Support Android home-screen shortcut / Assistant deep-link: /?tab=voice&autostart=1
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const reqTab = params.get('tab');
    const auto = params.get('autostart') === '1' || params.get('start') === 'voice';
    if (
      reqTab === 'chat' ||
      reqTab === 'history' ||
      reqTab === 'memory' ||
      reqTab === 'tasks' ||
      reqTab === 'device' ||
      reqTab === 'settings' ||
      reqTab === 'voice'
    ) {
      setActiveTab(reqTab);
    }
    if (auto) {
      setActiveTab('voice');
      setVoiceAutoStartSignal((n) => n + 1);
    }
  }, []);

  // Global countdown timer tick
  useEffect(() => {
    if (!activeTimer) return;
    const id = window.setInterval(() => {
      setActiveTimer((prev) => {
        if (!prev) return null;
        if (prev.remainingSec <= 1) {
          const prefs = privacyRef.current;
          if (prefs.reminderChimeEnabled !== false) {
            playGentleChime();
          }
          if (
            prefs.notificationsEnabled &&
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            try {
              new Notification('RAM Reminder', {
                body: `Finished: ${prev.label}`,
              });
            } catch {
              // ignore browser notification errors
            }
          }
          showToast(`Timer finished: ${prev.label}`);
          return null;
        }
        return { ...prev, remainingSec: prev.remainingSec - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeTimer, showToast]);

  const stopWakeWord = useCallback(() => {
    wakeActiveRef.current = false;
    setWakeWordListening(false);
    try {
      wakeRecRef.current?.stop();
    } catch {
      // ignore
    }
    wakeRecRef.current = null;
  }, []);

  const toggleWakeWord = useCallback(() => {
    if (wakeWordListening) {
      stopWakeWord();
      setPrivacy((p) => ({ ...p, wakeWordEnabled: false }));
      showToast('“Hey RAM” wake phrase disabled.');
      return;
    }

    const Ctor = (
      window as unknown as {
        SpeechRecognition?: new () => WakeRecognition;
        webkitSpeechRecognition?: new () => WakeRecognition;
      }
    ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => WakeRecognition;
        }
      ).webkitSpeechRecognition;

    if (!Ctor) {
      showToast('Wake phrase listening is not supported in this browser.');
      return;
    }

    const rec = new Ctor();
    rec.lang = 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (event) => {
      const results = event.results;
      const last = results[results.length - 1];
      const text = (last?.[0]?.transcript || '').toLowerCase();
      if (/\bhey\s+ram\b|\bok\s+ram\b|\bhello\s+ram\b/.test(text)) {
        stopWakeWord();
        setActiveTab('voice');
        setVoiceAutoStartSignal((n) => n + 1);
        showToast('Wake phrase detected — starting live voice.');
      }
    };

    rec.onerror = () => {
      if (wakeActiveRef.current) stopWakeWord();
    };

    rec.onend = () => {
      if (wakeActiveRef.current) {
        try {
          rec.start();
        } catch {
          stopWakeWord();
        }
      }
    };

    wakeRecRef.current = rec;
    wakeActiveRef.current = true;
    try {
      rec.start();
      setWakeWordListening(true);
      setPrivacy((p) => ({ ...p, wakeWordEnabled: true }));
      showToast('Listening for “Hey RAM” while this tab stays open.');
    } catch {
      stopWakeWord();
      showToast('Could not start microphone for wake phrase.');
    }
  }, [showToast, stopWakeWord, wakeWordListening]);

  useEffect(() => {
    return () => {
      stopWakeWord();
    };
  }, [stopWakeWord]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) ?? null,
    [conversations, activeConvId]
  );

  const activeMessages = activeConversation?.messages ?? [];

  const openTasksCount = useMemo(() => tasks.filter((t) => !t.completed).length, [tasks]);

  const enabledMemoriesPayload = useMemo(
    () =>
      memories
        .filter((m) => m.enabled)
        .map((m) => ({ category: m.category, title: m.title, content: m.content })),
    [memories]
  );

  const openTasksSummary = useMemo(() => {
    const open = tasks.filter((t) => !t.completed).slice(0, 10);
    if (open.length === 0) return '';
    return open
      .map((t) => `- [${t.category}/${t.priority}] ${t.title}${t.dueDate ? ` (due ${t.dueDate})` : ''}`)
      .join('\n');
  }, [tasks]);

  const addMemoryFromPayload = useCallback(
    (payload: Record<string, string>) => {
      const validCategories: MemoryCategory[] = [
        'learning',
        'goals',
        'projects',
        'preferences',
        'decisions',
        'interests',
      ];
      const cat = validCategories.includes(payload.category as MemoryCategory)
        ? (payload.category as MemoryCategory)
        : 'interests';
      setMemories((prev) => [
        {
          id: makeId('mem'),
          category: cat,
          title: payload.title || 'Saved note',
          content: payload.content || '',
          enabled: true,
          updatedAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      showToast('Saved to your local memory.');
    },
    [showToast]
  );

  const addTaskFromPayload = useCallback(
    (payload: Record<string, string>) => {
      const validCats: TaskCategory[] = ['Learning', 'Startup', 'Research', 'Personal'];
      const validPrios: TaskPriority[] = ['Low', 'Medium', 'High'];
      const cat = validCats.includes(payload.category as TaskCategory)
        ? (payload.category as TaskCategory)
        : 'Research';
      const prio = validPrios.includes(payload.priority as TaskPriority)
        ? (payload.priority as TaskPriority)
        : 'Medium';
      setTasks((prev) => [
        {
          id: makeId('task'),
          title: payload.title || 'New task',
          notes: payload.notes || '',
          category: cat,
          priority: prio,
          dueDate: payload.dueDate || '',
          completed: false,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      showToast('Added to Tasks & Schedule.');
    },
    [showToast]
  );

  const handleNewChat = () => {
    setActiveConvId(null);
    setProjectContext(undefined);
    setActiveTab('chat');
  };

  const handleSelectConversation = (id: string) => {
    const found = conversations.find((c) => c.id === id);
    if (found) {
      setActiveConvId(id);
      setMode(found.mode);
      setProjectContext(found.projectContext);
    }
  };

  const getCoordsIfMaps = async (): Promise<{ latitude: number; longitude: number } | undefined> => {
    if (toolMode !== 'maps' || !navigator.geolocation) return undefined;
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          }),
        () => resolve(undefined),
        { timeout: 4000 }
      );
    });
  };

  const handleSendMessage = async (text: string, attachments: AttachmentPayload[]) => {
    if ((!text.trim() && attachments.length === 0) || loading) return;

    const userMsg: ChatMessage = {
      id: makeId('msg'),
      role: 'user',
      content: text || 'Please analyze the attached file(s).',
      createdAt: new Date().toISOString(),
      mode,
      attachments:
        attachments.length > 0
          ? attachments.map((a) => ({ name: a.name, kind: a.kind, mimeType: a.mimeType }))
          : undefined,
    };

    let targetConvId = activeConvId;
    let priorMessages: ChatMessage[] = [];

    if (!targetConvId) {
      targetConvId = makeId('conv');
      const titleSource = text.trim() || attachments[0]?.name || 'New conversation';
      const activeProviderLabel =
        allProviders.find((p) => p.id === provider)?.label || 'RAM Chat';
      const newConv: Conversation = {
        id: targetConvId,
        title: titleSource.slice(0, 56),
        mode,
        aiModelLabel: activeProviderLabel,
        messages: [userMsg],
        updatedAt: new Date().toISOString(),
        projectContext,
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveConvId(targetConvId);
    } else {
      const existing = conversations.find((c) => c.id === targetConvId);
      priorMessages = existing?.messages ?? [];
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetConvId
            ? {
                ...c,
                mode,
                messages: [...c.messages, userMsg],
                updatedAt: new Date().toISOString(),
              }
            : c
        )
      );
    }

    setLoading(true);
    const activeCustomModel = customModels.find((m) => m.id === provider) ?? null;
    const customModelPayload = activeCustomModel
      ? {
          vendor: activeCustomModel.vendor,
          modelId: activeCustomModel.modelId,
          label: activeCustomModel.label,
        }
      : undefined;
    const useStreaming =
      toolMode === 'none' ||
      provider === 'openai_chatgpt' ||
      provider === 'anthropic_claude' ||
      Boolean(activeCustomModel && activeCustomModel.vendor !== 'gemini');

    try {
      const apiMessages = [...priorMessages, userMsg]
        .filter((m) => !m.error)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const previousConversationsSummary =
        privacy.rememberPreviousChats !== false
          ? buildPreviousConversationsContext(conversations, targetConvId, text)
          : '';

      if (useStreaming) {
        const streamMsgId = makeId('msg');
        let streamedText = '';
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConvId
              ? {
                  ...c,
                  messages: [
                    ...c.messages,
                    {
                      id: streamMsgId,
                      role: 'assistant',
                      content: '',
                      createdAt: new Date().toISOString(),
                      mode,
                    },
                  ],
                  updatedAt: new Date().toISOString(),
                }
              : c
          )
        );

        const resp = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: apiMessages,
            attachments,
            mode,
            language,
            depth,
            toolMode: 'none',
            provider,
            customModel: customModelPayload,
            useSevenStep,
            memories: enabledMemoriesPayload,
            tasksSummary: openTasksSummary,
            projectContext,
            previousConversationsSummary,
          }),
        });

        if (!resp.ok || !resp.body) {
          throw new Error('Could not start fast streaming reply.');
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let currentEvent = 'message';
        let hadError = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              const raw = line.slice(5).trim();
              if (!raw) continue;
              try {
                const payload = JSON.parse(raw) as { text?: string; message?: string };
                if (currentEvent === 'delta' && payload.text) {
                  streamedText += payload.text;
                  const snapshot = streamedText;
                  setConversations((prev) =>
                    prev.map((c) =>
                      c.id === targetConvId
                        ? {
                            ...c,
                            messages: c.messages.map((m) =>
                              m.id === streamMsgId ? { ...m, content: snapshot } : m
                            ),
                          }
                        : c
                    )
                  );
                } else if (currentEvent === 'error' && payload.message) {
                  hadError = true;
                  const errText = payload.message;
                  setConversations((prev) =>
                    prev.map((c) =>
                      c.id === targetConvId
                        ? {
                            ...c,
                            messages: c.messages.map((m) =>
                              m.id === streamMsgId ? { ...m, content: errText, error: true } : m
                            ),
                          }
                        : c
                    )
                  );
                }
              } catch {
                // ignore malformed SSE chunk
              }
            }
          }
        }

        if (!hadError && !streamedText.trim()) {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === targetConvId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === streamMsgId
                        ? { ...m, content: 'Done — let me know what you would like to explore next.' }
                        : m
                    ),
                  }
                : c
            )
          );
        }
      } else {
        const userCoords = await getCoordsIfMaps();
        const resp = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: apiMessages,
            attachments,
            mode,
            language,
            depth,
            toolMode,
            provider,
            customModel: customModelPayload,
            useSevenStep,
            userCoords,
            memories: enabledMemoriesPayload,
            tasksSummary: openTasksSummary,
            projectContext,
            previousConversationsSummary,
          }),
        });

        const data = (await resp.json()) as Partial<ChatResponseBody> & { error?: string };
        if (!resp.ok) {
          throw new Error(data.error || 'Could not reach RAM server.');
        }

        const assistantMsg: ChatMessage = {
          id: makeId('msg'),
          role: 'assistant',
          content: data.text ?? '',
          createdAt: new Date().toISOString(),
          mode,
          sources: data.sources ?? [],
          places: data.places ?? [],
          calculations: data.calculations ?? [],
          proposedActions: data.proposedActions ?? [],
        };

        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConvId
              ? {
                  ...c,
                  messages: [...c.messages, assistantMsg],
                  updatedAt: new Date().toISOString(),
                }
              : c
          )
        );
      }
    } catch (err) {
      const errMsg: ChatMessage = {
        id: makeId('msg'),
        role: 'assistant',
        content:
          err instanceof Error
            ? err.message
            : 'Something went wrong while contacting the Gemini API. Please try again.',
        createdAt: new Date().toISOString(),
        mode,
        error: true,
      };
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetConvId
            ? {
                ...c,
                messages: [...c.messages, errMsg],
                updatedAt: new Date().toISOString(),
              }
            : c
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResolveProposal = (
    messageId: string,
    action: ProposedAction,
    decision: 'accept' | 'dismiss'
  ) => {
    if (decision === 'accept') {
      if (action.type === 'save_memory') addMemoryFromPayload(action.payload);
      else if (action.type === 'create_task') addTaskFromPayload(action.payload);
    }

    setConversations((prev) =>
      prev.map((c) =>
        c.id !== activeConvId
          ? c
          : {
              ...c,
              messages: c.messages.map((m) =>
                m.id !== messageId
                  ? m
                  : {
                      ...m,
                      proposedActions: m.proposedActions?.map((a) =>
                        a.id === action.id
                          ? { ...a, status: decision === 'accept' ? 'accepted' : 'dismissed' }
                          : a
                      ),
                    }
              ),
            }
      )
    );
  };

  const handleExportBackup = () => {
    exportRamBackup({ memories, tasks, projects, conversations, customModels });
    showToast('Backup JSON downloaded.');
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<RamBackupBundle>;
      if (Array.isArray(parsed.memories)) setMemories(parsed.memories);
      if (Array.isArray(parsed.tasks)) setTasks(parsed.tasks);
      if (Array.isArray(parsed.projects)) setProjects(parsed.projects);
      if (Array.isArray(parsed.conversations)) setConversations(parsed.conversations);
      if (Array.isArray(parsed.customModels)) setCustomModels(parsed.customModels);
      showToast('Backup restored locally.');
    } catch {
      showToast('Invalid backup file.');
    }
  };

  const handleImportExternalConversations = useCallback(
    (incoming: Conversation[], sourceLabel: string) => {
      setConversations((prev) => {
        const { merged, addedCount, updatedCount } = mergeImportedConversations(prev, incoming);
        if (addedCount > 0 || updatedCount > 0) {
          showToast(
            `Imported from ${sourceLabel}: ${addedCount} new${updatedCount > 0 ? `, ${updatedCount} updated` : ''}. RAM can now use this history.`
          );
        } else {
          showToast(`All ${sourceLabel} conversations in that file are already saved in History.`);
        }
        return merged;
      });
    },
    [showToast]
  );

  const openChatWithPrompt = (prompt: string, targetMode: RamMode = mode, ctx?: string) => {
    setActiveConvId(null);
    setMode(targetMode);
    setProjectContext(ctx);
    setDraftPrompt(prompt);
    setActiveTab('chat');
  };

  const handleSyncVoiceConversation = useCallback(
    (sessionId: string, transcripts: LiveTranscriptItem[]) => {
      const spokenMessages: ChatMessage[] = transcripts
        .filter((t) => (t.role === 'user' || t.role === 'assistant') && t.text.trim())
        .map((t) => ({
          id: t.id,
          role: t.role === 'user' ? 'user' : 'assistant',
          content: t.text.trim(),
          createdAt: t.createdAt,
        }));

      if (spokenMessages.length === 0) return;

      const firstUser = spokenMessages.find((m) => m.role === 'user')?.content;
      const titleSource = firstUser || spokenMessages[0].content || 'Voice conversation';
      const title = titleSource.slice(0, 56);
      const updatedAt = new Date().toISOString();

      setConversations((prev) => {
        const exists = prev.some((c) => c.id === sessionId);
        const record: Conversation = {
          id: sessionId,
          title,
          kind: 'voice',
          mode: 'assistant',
          aiModelLabel: 'Gemini Live',
          messages: spokenMessages,
          updatedAt,
        };
        if (exists) {
          return prev.map((c) => (c.id === sessionId ? { ...c, ...record } : c));
        }
        return [record, ...prev];
      });
    },
    []
  );

  const handleRenameConversation = useCallback((id: string, title: string) => {
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
    showToast('Conversation renamed.');
  }, [showToast]);

  const handleStartTimer = useCallback(
    (label: string, seconds: number) => {
      setActiveTimer({ label, remainingSec: seconds });
      showToast(`Started timer: ${label}`);
    },
    [showToast]
  );

  const MOBILE_TABS: Array<{ id: WorkspaceTab; label: string; icon: typeof Mic }> = [
    { id: 'voice', label: 'Voice', icon: Mic },
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'history', label: 'History', icon: History },
    { id: 'memory', label: 'Memory', icon: Brain },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  if (authChecking) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#F6F8FC] dark:bg-[#060B18] text-sm text-slate-500 dark:text-slate-400">
        Loading RAM…
      </div>
    );
  }

  if (!authUser) {
    return (
      <LoginScreen
        onSignIn={() => void handleSignIn()}
        isSigningIn={isSigningIn}
        error={authError}
      />
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#F6F8FC] dark:bg-[#060B18] text-[#0F172A] dark:text-[#EEF2FF]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        conversations={conversations}
        activeConversationId={activeConvId}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onDeleteConversation={(id) => {
          const target = conversations.find((c) => c.id === id);
          if (target) setDeleteConvTarget(target);
        }}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onExportBackup={handleExportBackup}
        openTasksCount={openTasksCount}
        memoryCount={memories.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        userEmail={authUser.email}
        onSignOut={() => void handleSignOut()}
      />

      <main className="flex-1 min-w-0 flex flex-col h-full">
        {/* Visible microphone indicator when Wake Phrase is enabled */}
        {wakeWordListening && (
          <div className="px-4 py-1.5 bg-gradient-to-r from-[#2563EB] to-[#7C3AED] text-white text-xs flex items-center justify-between gap-2 shrink-0">
            <span className="inline-flex items-center gap-2 font-medium">
              <Mic className="w-3.5 h-3.5" />
              <span>Listening for “Hey RAM” (this tab only)</span>
            </span>
            <button
              type="button"
              onClick={toggleWakeWord}
              className="underline cursor-pointer whitespace-nowrap"
            >
              Turn off
            </button>
          </div>
        )}

        {/* Compact mobile top bar */}
        <div className="lg:hidden flex items-center justify-between px-4 h-12 border-b border-slate-200 dark:border-white/[0.06] bg-[#F6F8FC]/95 dark:bg-[#091022]/95 backdrop-blur-md shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="min-w-[40px] min-h-[40px] -ml-2 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 cursor-pointer"
            aria-label="Open navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display font-bold text-sm tracking-tight bg-gradient-to-r from-[#2563EB] to-[#7C3AED] dark:from-[#60A5FA] dark:to-[#A78BFA] bg-clip-text text-transparent">
            RAM
          </span>
          {activeTimer ? (
            <button
              type="button"
              onClick={() => setActiveTab('voice')}
              className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-[#2563EB] dark:text-[#4F9DFF] cursor-pointer"
            >
              <Timer className="w-3.5 h-3.5" />
              <span>
                {Math.floor(activeTimer.remainingSec / 60)}:
                {String(activeTimer.remainingSec % 60).padStart(2, '0')}
              </span>
            </button>
          ) : (
            <div className="w-8" />
          )}
        </div>

        <div className="flex-1 min-h-0">
          {activeTab === 'voice' && (
            <VoiceView
              privacy={privacy}
              onUpdatePrivacy={(patch) => setPrivacy((p) => ({ ...p, ...patch }))}
              memoriesPayload={enabledMemoriesPayload}
              tasksSummary={openTasksSummary}
              autoStartSignal={voiceAutoStartSignal}
              onAcceptMemory={addMemoryFromPayload}
              onAcceptTask={addTaskFromPayload}
              onStartTimer={handleStartTimer}
              onOpenCameraTab={() => setActiveTab('device')}
              activeTimer={activeTimer}
              onCancelTimer={() => setActiveTimer(null)}
              wakeWordListening={wakeWordListening}
              onToggleWakeWord={toggleWakeWord}
              onSyncVoiceConversation={handleSyncVoiceConversation}
              onOpenVoiceInChat={(sessionId) => {
                setActiveConvId(sessionId);
                setActiveTab('chat');
              }}
              previousConversationsSummary={
                privacy.rememberPreviousChats !== false
                  ? buildPreviousConversationsContext(conversations, null, '')
                  : ''
              }
            />
          )}

          {activeTab === 'chat' && (
            <ChatView
              messages={activeMessages}
              mode={mode}
              onModeChange={setMode}
              language={language}
              onLanguageChange={(lang) => {
                setLanguage(lang);
                setPrivacy((p) => ({ ...p, preferredLanguage: lang }));
              }}
              preferredVoice={privacy.preferredVoice}
              depth={depth}
              onDepthChange={setDepth}
              toolMode={toolMode}
              onToolModeChange={setToolMode}
              provider={provider}
              onProviderChange={setProvider}
              providers={allProviders}
              onOpenModelsSettings={() => setActiveTab('settings')}
              onOpenVoice={() => setActiveTab('voice')}
              useSevenStep={useSevenStep}
              onToggleSevenStep={() => setUseSevenStep((v) => !v)}
              loading={loading}
              projectContext={projectContext}
              onClearProjectContext={() => setProjectContext(undefined)}
              onSendMessage={(txt, atts) => void handleSendMessage(txt, atts)}
              onResolveProposal={handleResolveProposal}
              externalDraftPrompt={draftPrompt}
              onConsumeDraftPrompt={() => setDraftPrompt(null)}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView
              conversations={conversations}
              activeConversationId={activeConvId}
              onOpenConversation={(conv) => {
                setActiveConvId(conv.id);
                setMode(conv.mode);
                setProjectContext(conv.projectContext);
                setActiveTab('chat');
              }}
              onNewConversation={handleNewChat}
              onRenameConversation={handleRenameConversation}
              onRequestDeleteConversation={(conv) => setDeleteConvTarget(conv)}
              onImportConversations={handleImportExternalConversations}
            />
          )}

          {activeTab === 'memory' && (
            <MemoryView
              memories={memories}
              onAdd={(item) => {
                setMemories((prev) => [
                  { ...item, id: makeId('mem'), updatedAt: new Date().toISOString() },
                  ...prev,
                ]);
                showToast('Memory added.');
              }}
              onUpdate={(id, patch) =>
                setMemories((prev) =>
                  prev.map((m) =>
                    m.id === id ? { ...m, ...patch, updatedAt: new Date().toISOString() } : m
                  )
                )
              }
              onDelete={(id) => {
                setMemories((prev) => prev.filter((m) => m.id !== id));
                showToast('Memory deleted.');
              }}
              onExport={handleExportBackup}
              onImport={(file) => void handleImportBackup(file)}
            />
          )}

          {activeTab === 'tasks' && (
            <TasksView
              tasks={tasks}
              onAdd={(item) => {
                setTasks((prev) => [
                  {
                    ...item,
                    id: makeId('task'),
                    completed: false,
                    createdAt: new Date().toISOString(),
                  },
                  ...prev,
                ]);
                showToast('Task added.');
              }}
              onUpdate={(id, patch) =>
                setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)))
              }
              onDelete={(id) => {
                setTasks((prev) => prev.filter((t) => t.id !== id));
                showToast('Task deleted.');
              }}
            />
          )}

          {activeTab === 'projects' && (
            <ProjectsView
              projects={projects}
              onAdd={(item) => {
                setProjects((prev) => [
                  { ...item, id: makeId('proj'), updatedAt: new Date().toISOString() },
                  ...prev,
                ]);
                showToast('Project added.');
              }}
              onUpdate={(id, patch) =>
                setProjects((prev) =>
                  prev.map((p) =>
                    p.id === id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p
                  )
                )
              }
              onDelete={(id) => {
                setProjects((prev) => prev.filter((p) => p.id !== id));
                showToast('Project deleted.');
              }}
              onContinueWithRam={(proj, targetMode) =>
                openChatWithPrompt(
                  `Let's continue working on "${proj.name}". Next step on my list: ${proj.nextStep}`,
                  targetMode,
                  `${proj.name}\nSummary: ${proj.summary}\nStatus: ${proj.status}\nNotes: ${proj.notes}`
                )
              }
            />
          )}

          {activeTab === 'data' && (
            <DataLabView onAnalyzeWithRam={(prompt) => openChatWithPrompt(prompt, 'idea')} />
          )}

          {activeTab === 'tools' && (
            <ToolsView
              history={calcHistory}
              onAddCalc={(expression, result) =>
                setCalcHistory((prev) => [
                  { id: makeId('calc'), expression, result, createdAt: new Date().toISOString() },
                  ...prev.slice(0, 49),
                ])
              }
              onClearHistory={() => setCalcHistory([])}
              onExplainWithRam={(prompt) => openChatWithPrompt(prompt, 'science')}
            />
          )}

          {activeTab === 'device' && (
            <DevicePrivacyView
              privacy={privacy}
              providers={allProviders}
              onUpdatePrivacy={(patch) => setPrivacy((p) => ({ ...p, ...patch }))}
              wakeWordListening={wakeWordListening}
              onToggleWakeWord={toggleWakeWord}
              onStartTimer={handleStartTimer}
              onAskRamWithImage={(prompt, base64, mimeType) => {
                setActiveTab('chat');
                setActiveConvId(null);
                void handleSendMessage(prompt, [
                  {
                    id: makeId('img'),
                    name: 'camera-snapshot.jpg',
                    mimeType,
                    kind: 'image',
                    data: base64,
                    sizeBytes: Math.round((base64.length * 3) / 4),
                  },
                ]);
              }}
              onResetPrivacy={() => {
                stopWakeWord();
                setPrivacy(DEFAULT_PRIVACY_SETTINGS);
                showToast('Privacy preferences reset.');
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              theme={theme}
              onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              provider={provider}
              onProviderChange={setProvider}
              providers={allProviders}
              vendorStatus={vendorStatus}
              onAddCustomModel={handleAddCustomModel}
              onDeleteCustomModel={handleDeleteCustomModel}
              onOpenHistory={() => setActiveTab('history')}
              onOpenPhoneActions={() => setActiveTab('device')}
              language={language}
              onLanguageChange={(lang) => {
                setLanguage(lang);
                setPrivacy((p) => ({ ...p, preferredLanguage: lang }));
              }}
              depth={depth}
              onDepthChange={setDepth}
              useSevenStep={useSevenStep}
              onToggleSevenStep={() => setUseSevenStep((v) => !v)}
              privacy={privacy}
              onUpdatePrivacy={(patch) => setPrivacy((p) => ({ ...p, ...patch }))}
              wakeWordListening={wakeWordListening}
              onToggleWakeWord={toggleWakeWord}
              authUser={authUser}
              isSigningIn={isSigningIn}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              onExportBackup={handleExportBackup}
              onImportBackup={(file) => void handleImportBackup(file)}
              onResetPrivacy={() => {
                stopWakeWord();
                setPrivacy(DEFAULT_PRIVACY_SETTINGS);
                showToast('Privacy preferences reset.');
              }}
            />
          )}
        </div>

        {/* Mobile bottom navigation bar (<= 56px height) */}
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden grid grid-cols-5 h-14 border-t border-slate-200 dark:border-white/[0.06] bg-white/95 dark:bg-[#091022]/95 backdrop-blur-md shrink-0"
        >
          {MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium cursor-pointer transition-colors ${
                  active
                    ? 'text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-4 h-[2px] rounded-full bg-gradient-to-r from-[#3B82F6] to-[#7C3AED]"
                  />
                )}
                <Icon className="w-[18px] h-[18px]" />
                <span className="mt-0.5">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </main>

      <OfflineIndicator />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 lg:bottom-5 right-4 z-50 px-4 py-2.5 rounded-xl bg-[#0D1528] text-[#EEF2FF] border border-white/[0.1] text-xs font-medium shadow-xl"
        >
          {toast}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteConvTarget)}
        title="Delete conversation?"
        description={`Remove "${deleteConvTarget?.title ?? ''}" permanently from this browser?`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteConvTarget(null)}
        onConfirm={() => {
          if (deleteConvTarget) {
            setConversations((prev) => prev.filter((c) => c.id !== deleteConvTarget.id));
            if (activeConvId === deleteConvTarget.id) {
              setActiveConvId(null);
            }
            showToast('Conversation deleted.');
          }
          setDeleteConvTarget(null);
        }}
      />
    </div>
  );
}
