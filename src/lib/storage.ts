import type {
  CalcHistoryItem,
  Conversation,
  CustomModelConfig,
  MemoryItem,
  PrivacySettings,
  ProjectItem,
  TaskItem,
} from '../types.ts';
import { INITIAL_MEMORIES, INITIAL_PROJECTS, INITIAL_TASKS } from './defaults.ts';

const KEYS = {
  conversations: 'ram_conversations_v1',
  memories: 'ram_memories_v1',
  tasks: 'ram_tasks_v1',
  projects: 'ram_projects_v1',
  calcHistory: 'ram_calc_history_v1',
  theme: 'ram_theme_v1',
  privacy: 'ram_privacy_v1',
  customModels: 'ram_custom_models_v1',
} as const;

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  wakeWordEnabled: false,
  injectMemoryInVoice: true,
  requireActionConfirmation: true,
  allowCameraAccess: false,
  allowLocationAccess: false,
  preferredVoice: 'Charon',
  preferredLanguage: 'english',
  rememberPreviousChats: true,
  notificationsEnabled: false,
  reminderChimeEnabled: true,
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadConversations(): Conversation[] {
  return readJson<Conversation[]>(KEYS.conversations, []);
}

export function saveConversations(items: Conversation[]): void {
  writeJson(KEYS.conversations, items);
}

export function loadMemories(): MemoryItem[] {
  return readJson<MemoryItem[]>(KEYS.memories, INITIAL_MEMORIES);
}

export function saveMemories(items: MemoryItem[]): void {
  writeJson(KEYS.memories, items);
}

export function loadTasks(): TaskItem[] {
  return readJson<TaskItem[]>(KEYS.tasks, INITIAL_TASKS);
}

export function saveTasks(items: TaskItem[]): void {
  writeJson(KEYS.tasks, items);
}

export function loadProjects(): ProjectItem[] {
  return readJson<ProjectItem[]>(KEYS.projects, INITIAL_PROJECTS);
}

export function saveProjects(items: ProjectItem[]): void {
  writeJson(KEYS.projects, items);
}

export function loadCalcHistory(): CalcHistoryItem[] {
  return readJson<CalcHistoryItem[]>(KEYS.calcHistory, []);
}

export function saveCalcHistory(items: CalcHistoryItem[]): void {
  writeJson(KEYS.calcHistory, items.slice(0, 50));
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const stored = window.localStorage.getItem(KEYS.theme);
    if (stored === 'dark' || stored === 'light') return stored;
    return 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    window.localStorage.setItem(KEYS.theme, theme);
  } catch {
    // ignore
  }
}

export function loadPrivacySettings(): PrivacySettings {
  return {
    ...DEFAULT_PRIVACY_SETTINGS,
    ...readJson<Partial<PrivacySettings>>(KEYS.privacy, DEFAULT_PRIVACY_SETTINGS),
  };
}

export function savePrivacySettings(settings: PrivacySettings): void {
  writeJson(KEYS.privacy, settings);
}

export function loadCustomModels(): CustomModelConfig[] {
  const items = readJson<CustomModelConfig[]>(KEYS.customModels, []);
  return Array.isArray(items) ? items : [];
}

export function saveCustomModels(items: CustomModelConfig[]): void {
  writeJson(KEYS.customModels, items);
}

export interface RamBackupBundle {
  version: 1;
  exportedAt: string;
  memories: MemoryItem[];
  tasks: TaskItem[];
  projects: ProjectItem[];
  conversations: Conversation[];
  customModels?: CustomModelConfig[];
}

export function exportRamBackup(data: Omit<RamBackupBundle, 'version' | 'exportedAt'>): void {
  const bundle: RamBackupBundle = {
    version: 1,
    exportedAt: new Date().toISOString(),
    ...data,
  };
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ram-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
